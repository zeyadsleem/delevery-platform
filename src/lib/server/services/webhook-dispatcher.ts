import { and, eq } from 'drizzle-orm';
import type { Db } from '../db/index';
import { webhookDeliveries, webhookEndpoints, webhookOutbox } from '../db/schema';
import { randomId } from '../domain/ids';
import { postWebhook, type WebhookSendResult } from './webhook-send';

/**
 * The outbox dispatcher.
 *
 * A transition writes its event into `webhook_outbox` inside the same batch as the money, and
 * nothing sends a webhook around the journal any more. This reads the outbox: it claims the due
 * rows with a token so two runs cannot take the same one, sends each to every subscribed endpoint
 * over a real request, and records what each server answered.
 *
 * A row that fails goes back to `pending` with `next_attempt_at` moved forward; a row that keeps
 * failing ends `dead` with the last error kept. Nothing disappears and nothing is invented.
 */

export const MAX_ATTEMPTS = 5;
/** How long a claim owns a row before a crashed dispatcher's rows may be reclaimed. */
export const LEASE_MS = 5 * 60_000;
const BACKOFF_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 60 * 60_000];

/** Backoff after `attempts` failed attempts: 1m, 5m, 30m, 2h, then the cap. */
export function backoffFor(attempts: number): number {
	return BACKOFF_MS[Math.min(Math.max(attempts, 1), BACKOFF_MS.length) - 1];
}

export type OutboxOutcome = {
	state: 'sent' | 'pending' | 'dead';
	attempts: number;
	nextAttemptAt: number;
	lastResponseCode: number | null;
	lastError: string;
};

/**
 * What a row becomes after an attempt. Pure, so the retry rules can be tested without a network:
 * a success is final, a failure below the cap is due again later, and the cap is `dead`.
 */
export function settleOutbox(
	current: { attempts: number },
	results: WebhookSendResult[],
	now: number,
	maxAttempts = MAX_ATTEMPTS
): OutboxOutcome {
	const attempts = current.attempts + 1;
	const failures = results.filter((r) => !r.ok);
	if (!failures.length) {
		return { state: 'sent', attempts, nextAttemptAt: now, lastResponseCode: 200, lastError: '' };
	}
	const last = failures[failures.length - 1];
	const dead = attempts >= maxAttempts;
	return {
		state: dead ? 'dead' : 'pending',
		attempts,
		nextAttemptAt: dead ? now : now + backoffFor(attempts),
		lastResponseCode: last.responseCode || null,
		lastError: last.note
	};
}

/**
 * A claimed row's stored payload. Rows are claimed (state `sending`) before this runs, so a
 * malformed payload must not throw here: that would abort the whole pass and strand every
 * claimed row in `sending`, where no later run picks it up again. A payload that does not
 * parse — or parses to something other than an object — sends as the bare event envelope.
 */
export function parseOutboxPayload(raw: string | null): Record<string, unknown> {
	if (!raw) return {};
	try {
		const parsed: unknown = JSON.parse(raw);
		return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: {};
	} catch {
		return {};
	}
}

function rawClient(db: Db): D1Database {
	const client = (db as unknown as { $client?: D1Database }).$client;
	if (!client) throw new Error('outbox dispatch needs the raw D1 client');
	return client;
}

/**
 * Take up to `limit` due rows. The claim is one guarded UPDATE with a token: the rows it returns
 * are exactly the ones this run took, so a second run cannot send them again.
 */
export async function claimDueRows(
	db: Db,
	options: { now: number; limit?: number }
): Promise<
	{
		id: string;
		eventType: string;
		shipmentCode: string;
		payload: Record<string, unknown>;
		attempts: number;
		claimToken: string;
	}[]
> {
	const d1 = rawClient(db);
	const token = `claim_${randomId('', 12)}`;
	const limit = options.limit ?? 25;
	// Lease claim: due pending rows, plus `sending` rows whose lease expired (the
	// dispatcher that claimed them crashed before settling — without this they were
	// stranded in `sending` forever). Legacy rows claimed before leases existed have
	// no lease; their updated_at is the claim time, so the same expiry applies.
	const claim = d1
		.prepare(
			`UPDATE webhook_outbox SET state = 'sending', claim_token = ?, lease_until = ?, updated_at = ?
			 WHERE id IN (
				SELECT id FROM webhook_outbox
				WHERE (state = 'pending' AND next_attempt_at <= ?)
				   OR (state = 'sending' AND COALESCE(lease_until, updated_at + ?) <= ?)
				ORDER BY next_attempt_at LIMIT ?
			 )`
		)
		.bind(token, options.now + LEASE_MS, options.now, options.now, LEASE_MS, options.now, limit);
	const read = d1
		.prepare(
			`SELECT id, event_type, shipment_code, payload, attempts FROM webhook_outbox
			 WHERE claim_token = ? AND state = 'sending'`
		)
		.bind(token);
	const [, rows] = await d1.batch([claim, read]);
	const list = ((rows as { results?: Record<string, unknown>[] })?.results ?? []) as {
		id: string;
		event_type: string;
		shipment_code: string;
		payload: string | null;
		attempts: number;
	}[];
	return list.map((row) => ({
		id: row.id,
		eventType: row.event_type,
		shipmentCode: row.shipment_code,
		payload: parseOutboxPayload(row.payload),
		attempts: Number(row.attempts ?? 0),
		claimToken: token
	}));
}

/** Send one claimed row to every endpoint subscribed to its event, and record each attempt. */
export async function dispatchClaimedRow(
	db: Db,
	row: {
		id: string;
		eventType: string;
		shipmentCode: string;
		payload: Record<string, unknown>;
		attempts: number;
		claimToken?: string;
	},
	now: number
): Promise<OutboxOutcome> {
	const endpoints = await db.select().from(webhookEndpoints);
	const subscribed = endpoints.filter(
		(ep) => ep.status !== 'disabled' && (ep.events ?? []).includes(row.eventType)
	);
	// Partial success must not resend to endpoints that already accepted this event:
	// their recorded success (unique per outbox+endpoint) excludes them from retries.
	const priorSuccess = await db
		.select({ endpointId: webhookDeliveries.endpointId })
		.from(webhookDeliveries)
		.where(
			and(eq(webhookDeliveries.outboxId, row.id), eq(webhookDeliveries.status, 'success'))
		);
	const alreadyDelivered = new Set(priorSuccess.map((r) => r.endpointId));
	const pendingEndpoints = subscribed.filter((ep) => !alreadyDelivered.has(ep.id));
	// The outbox row id is the stable event id: identical on every retry, in the body
	// and the x-wasl-event-id header, so a receiver can dedupe a redelivery.
	const payload = {
		eventId: row.id,
		event: row.eventType,
		shipmentCode: row.shipmentCode,
		...row.payload,
		at: new Date(now).toISOString()
	};
	const results: WebhookSendResult[] = [];
	for (const endpoint of pendingEndpoints) {
		const result = await postWebhook(endpoint.url, endpoint.secret, payload, {
			now,
			eventId: row.id
		});
		results.push(result);
		await db
			.insert(webhookDeliveries)
			.values({
				id: randomId('dlv', 10),
				deliveryId: `DLV-${randomId('', 6).toUpperCase()}`,
				outboxId: row.id,
				endpointId: endpoint.id,
				eventType: row.eventType,
				shipmentCode: row.shipmentCode,
				payload,
				status: result.ok ? 'success' : 'failed',
				responseCode: result.responseCode,
				durationMs: result.durationMs,
				note: result.note,
				attempt: row.attempts + 1,
				createdAt: now
			})
			.onConflictDoNothing();
		await db
			.update(webhookEndpoints)
			.set({ lastDeliveryAt: now })
			.where(eq(webhookEndpoints.id, endpoint.id));
	}
	// No (remaining) subscriber is not a failure: there was nobody left to tell.
	const outcome = results.length
		? settleOutbox(row, results, now)
		: { state: 'sent' as const, attempts: row.attempts + 1, nextAttemptAt: now, lastResponseCode: null, lastError: '' };
	// Settle only while this run still owns the lease: if it expired and another run
	// reclaimed the row, the stale worker must not overwrite the new owner's state.
	const settled = await db
		.update(webhookOutbox)
		.set({
			state: outcome.state,
			attempts: outcome.attempts,
			nextAttemptAt: outcome.nextAttemptAt,
			lastResponseCode: outcome.lastResponseCode,
			lastError: outcome.lastError,
			claimToken: null,
			leaseUntil: null,
			updatedAt: now
		})
		.where(
			row.claimToken
				? and(eq(webhookOutbox.id, row.id), eq(webhookOutbox.claimToken, row.claimToken))
				: eq(webhookOutbox.id, row.id)
		)
		.returning({ id: webhookOutbox.id });
	if (row.claimToken && settled.length === 0) {
		return { ...outcome, lastError: outcome.lastError || 'lease_lost' };
	}
	return outcome;
}

/** One pass: claim what is due, send it, settle it. Returns what happened per row. */
export async function dispatchOutbox(
	db: Db,
	options: { now?: number; limit?: number } = {}
): Promise<{ id: string; eventType: string; outcome: OutboxOutcome }[]> {
	const now = options.now ?? Date.now();
	const rows = await claimDueRows(db, { now, limit: options.limit });
	const done: { id: string; eventType: string; outcome: OutboxOutcome }[] = [];
	for (const row of rows) {
		done.push({ id: row.id, eventType: row.eventType, outcome: await dispatchClaimedRow(db, row, now) });
	}
	return done;
}

/** Put a row in the outbox. Callers write this inside the same batch as the money where they can. */
export function outboxRow(input: {
	id: string;
	eventType: string;
	shipmentCode?: string;
	payload: Record<string, unknown>;
	now: number;
}) {
	return {
		id: input.id,
		eventType: input.eventType,
		shipmentCode: input.shipmentCode ?? '',
		payload: input.payload,
		state: 'pending' as const,
		attempts: 0,
		nextAttemptAt: input.now,
		lastResponseCode: null,
		lastError: '',
		createdAt: input.now,
		updatedAt: input.now
	};
}
