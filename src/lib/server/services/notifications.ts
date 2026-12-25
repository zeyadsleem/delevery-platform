import { and, eq, or, sql } from 'drizzle-orm';
import type { Db } from '../db/index';
import { notificationAttempts, notificationTemplates, notifications } from '../db/schema';
import { MINUTE_MS } from '#lib/domain/clock.ts';
import { randomId } from '../domain/ids';
import { TEMPLATE_BY_KEY, renderTemplate, type TemplateVars } from '../domain/templates';
import { outboxRow } from './webhook-dispatcher';
import { webhookOutbox } from '../db/schema';

export type NotificationRow = typeof notifications.$inferSelect;

/** Retry backoff after a failed attempt: 1, 5, 15, 60 minutes. */
const BACKOFF_MINUTES = [1, 5, 15, 60];

// Random ids, never count(*)+1: two concurrent enqueues read the same count and
// collided on the unique msg_id, losing one notification to a constraint error.
function nextMsgId(): string {
	return `MSG-${randomId('', 10).toUpperCase()}`;
}

function nextAttemptId(): string {
	return `nat_${randomId('', 10)}`;
}

function phoneLooksValid(phone: string): boolean {
	const digits = phone.replace(/\D/g, '');
	return digits.length >= 10 && digits.length <= 15;
}

/**
 * Local delivery gateway. SMS and WhatsApp are simulated on the local stack;
 * webhooks fan out to subscribed endpoints. Returns the updated notification.
 */
export async function attemptNotification(db: Db, id: string): Promise<NotificationRow | null> {
	const [row] = await db.select().from(notifications).where(eq(notifications.id, id)).limit(1);
	if (!row) return null;
	const now = Date.now();
	const attemptNo = row.attempts + 1;

	// Atomic claim before any send: status+attempts CAS into `sending` with a lease in
	// next_attempt_at. Parallel attempts/resends lose here and send nothing; a crashed
	// claim becomes reclaimable when its lease passes instead of stranding the row.
	const claimed = await db
		.update(notifications)
		.set({ status: 'sending', attempts: attemptNo, nextAttemptAt: now + 60_000 })
		.where(
			and(
				eq(notifications.id, id),
				eq(notifications.attempts, row.attempts),
				or(
					sql`${notifications.status} IN ('pending', 'failed', 'sent')`,
					and(
						eq(notifications.status, 'sending'),
						sql`${notifications.nextAttemptAt} IS NOT NULL AND ${notifications.nextAttemptAt} <= ${now}`
					)
				)
			)
		)
		.returning({ id: notifications.id });
	if (claimed.length === 0) {
		const [fresh] = await db.select().from(notifications).where(eq(notifications.id, id)).limit(1);
		return fresh ?? row;
	}

	let ok = false;
	let error: string | null = null;
	let response: string;
	let providerMessageId: string | null = row.providerMessageId;

	if (row.channel === 'webhook') {
		// Queued, not sent: the dispatcher makes the request and records what came back. Queued is
		// the honest outcome here - there is no answer yet, so this must not claim one.
		// Deterministic outbox id per attempt: a reclaim after a crash re-queues nothing.
		await db
			.insert(webhookOutbox)
			.values(
				outboxRow({
					id: `obx_ntf_${row.id}_${attemptNo}`,
					eventType: 'settlement.paid',
					payload: { messageId: row.msgId, recipient: row.recipient, body: row.body },
					now
				})
			)
			.onConflictDoNothing();
		ok = true;
		response = JSON.stringify({ channel: 'webhook', queued: true });
		providerMessageId = `queued_${row.msgId.toLowerCase()}`;
	} else if (!phoneLooksValid(row.recipient)) {
		error = 'رقم المستلم غير صالح';
		response = JSON.stringify({ error: { code: 'invalid_recipient' } });
	} else {
		ok = true;
		response = JSON.stringify({
			accepted: true,
			provider: 'local-simulator',
			channel: row.channel
		});
		providerMessageId = `local_${row.msgId.toLowerCase()}`;
	}

	await db
		.insert(notificationAttempts)
		.values({
			id: nextAttemptId(),
			notificationId: row.id,
			attemptNo,
			status: ok ? 'sent' : 'failed',
			error,
			response,
			createdAt: now
		})
		.onConflictDoNothing();

	const nextAttemptAt =
		!ok && attemptNo <= BACKOFF_MINUTES.length
			? now + BACKOFF_MINUTES[attemptNo - 1] * MINUTE_MS
			: null;

	// Settle only the claim this run owns (attempt number + sending state).
	await db
		.update(notifications)
		.set({
			status: ok ? 'sent' : 'failed',
			attempts: attemptNo,
			lastError: error,
			providerMessageId,
			nextAttemptAt,
			sentAt: ok ? now : null
		})
		.where(
			and(
				eq(notifications.id, row.id),
				eq(notifications.attempts, attemptNo),
				eq(notifications.status, 'sending')
			)
		);

	return {
		...row,
		status: ok ? 'sent' : 'failed',
		attempts: attemptNo,
		lastError: error,
		providerMessageId,
		nextAttemptAt,
		sentAt: ok ? now : null
	};
}

export type EnqueueInput = {
	templateKey: string;
	recipient: string;
	recipientName?: string;
	shipmentId?: string | null;
	vars?: TemplateVars;
};

export async function enqueueNotification(
	db: Db,
	input: EnqueueInput
): Promise<NotificationRow | null> {
	const [dbTemplate] = await db
		.select()
		.from(notificationTemplates)
		.where(eq(notificationTemplates.key, input.templateKey))
		.limit(1);
	const fallback = TEMPLATE_BY_KEY[input.templateKey];
	if (!dbTemplate && !fallback) return null;
	if (dbTemplate && !dbTemplate.active) return null;

	const channel = (dbTemplate?.channel ?? fallback.channel) as 'sms' | 'whatsapp' | 'webhook';
	const name = dbTemplate?.name ?? fallback.name;
	const bodyTpl = dbTemplate?.body ?? fallback.body;
	const vars = input.vars ?? {};
	const id = randomId('ntf', 10);
	const msgId = nextMsgId();
	const now = Date.now();

	const row: NotificationRow = {
		id,
		msgId,
		channel,
		recipient: input.recipient,
		recipientName: input.recipientName ?? '',
		templateKey: input.templateKey,
		templateName: name,
		shipmentId: input.shipmentId ?? null,
		payload: vars,
		body: renderTemplate(bodyTpl, vars),
		status: 'pending',
		attempts: 0,
		lastError: null,
		providerMessageId: null,
		nextAttemptAt: null,
		createdAt: now,
		sentAt: null,
		readAt: null
	};
	await db.insert(notifications).values(row);
	try {
		const updated = await attemptNotification(db, id);
		return updated ?? row;
	} catch (error) {
		console.error('[notifications] delivery failed', error);
		return row;
	}
}

export async function resendNotification(db: Db, id: string): Promise<NotificationRow> {
	const [row] = await db.select().from(notifications).where(eq(notifications.id, id)).limit(1);
	if (!row) {
		throw new Error('notification_not_found');
	}
	const updated = await attemptNotification(db, id);
	return updated ?? row;
}
