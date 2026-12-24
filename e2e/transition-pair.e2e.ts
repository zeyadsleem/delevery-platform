import { expect, request as pwRequest, test } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createShipmentForTest } from './helpers';

/**
 * Two concurrent deliveries of one shipment: exactly one may move it, and the loser must leave no
 * trace. A 409 alone is not enough - a claim can fail and the event, the journal and the outbox row
 * can still land, which is the defect this spec exists to catch. So the counts are the assertion.
 */

function localDb(): DatabaseSync {
	const dir = '.cloudflare/state/v3/d1/miniflare-D1DatabaseObject';
	const file = readdirSync(dir).find((f) => f.endsWith('.sqlite'));
	if (!file) throw new Error(`no local D1 database under ${dir}`);
	return new DatabaseSync(join(dir, file), { readOnly: true });
}

function countsFor(db: DatabaseSync, shipmentId: string, code: string) {
	const one = (sql: string, ...params: string[]) =>
		Number((db.prepare(sql).get(...params) as { n?: number } | undefined)?.n ?? -1);
	return {
		events: one(
			`SELECT count(*) AS n FROM shipment_events WHERE shipment_id = ? AND type = 'delivered'`,
			shipmentId
		),
		journal: one(
			`SELECT count(*) AS n FROM journal_entries WHERE ref_type = 'shipment_delivery' AND ref_id = ?`,
			shipmentId
		),
		// every move enqueues its own event, so the delivery is counted by its type
		outbox: one(
			`SELECT count(*) AS n FROM webhook_outbox WHERE shipment_code = ? AND event_type = 'shipment.delivered'`,
			code
		)
	};
}

test('two concurrent deliveries move the shipment once and the loser writes nothing', async ({
	request
}) => {
	const code = await createShipmentForTest(request, `pair-${Date.now().toString(36)}`);

	const db = localDb();
	const id = (db.prepare('SELECT id FROM shipments WHERE code = ?').get(code) as { id: string }).id;
	const courier = (db.prepare('SELECT id FROM couriers ORDER BY id LIMIT 1').get() as { id: string })
		.id;

	// Walk it to the last state before delivery through the same action the UI posts to.
	for (const step of [
		{ to: 'picked_up' },
		{ to: 'at_branch' },
		{ to: 'out_for_delivery', courierId: courier }
	]) {
		const res = await request.post(`/shipment/${code}?/transition`, {
			form: step,
			headers: { 'x-sveltekit-action': 'true' }
		});
		expect(res.ok(), `${step.to} should be accepted: ${res.status()} ${await res.text()}`).toBe(true);
	}

	// Two separate request contexts, so the pair is not serialised by one keep-alive socket: that is
	// what makes the two requests overlap inside the server instead of queueing in front of it.
	const other = await pwRequest.newContext({
		baseURL: `http://localhost:${process.env.E2E_PORT ?? 5173}`,
		storageState: 'e2e/.auth/user.json'
	});
	const deliver = (ctx: typeof request) =>
		ctx.post(`/shipment/${code}?/transition`, {
			form: { to: 'delivered' },
			headers: { 'x-sveltekit-action': 'true' }
		});
	const [a, b] = await Promise.all([deliver(request), deliver(other)]);
	const statuses = [a.status(), b.status()].sort((x, y) => x - y);

	expect(statuses, 'one delivery has to win and the other has to be refused').toEqual([200, 409]);
	// The refusal can come from the pre-read (the two requests serialised and the loser saw
	// 'delivered' already) or from the claim itself (both read before either committed). Both are
	// correct refusals; only the counts below can tell a lost claim from a lost claim that wrote.
	const loserBody = await (a.status() === 409 ? a : b).text();
	await other.dispose();
	expect(loserBody).toMatch(/stale_state|invalid_transition/);

	expect(countsFor(db, id, code), 'the loser must leave no event, no entry and no outbox row').toEqual(
		{ events: 1, journal: 1, outbox: 1 }
	);
	const status = (db.prepare('SELECT status FROM shipments WHERE id = ?').get(id) as { status: string })
		.status;
	expect(status).toBe('delivered');
});
