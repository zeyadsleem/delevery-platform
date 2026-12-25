import { afterEach, describe, expect, it, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { DDL_STATEMENTS } from '../db/ddl';
import { ensureSchema } from '../db/bootstrap';
import { getDb, type Db } from '../db/index';
import { courierHandover, createShipment, transitionShipment } from './shipments';
import { claimLoginAttempt, rotateOtpChallenge } from './login-guard';
import { claimDueRows, dispatchClaimedRow, dispatchOutbox, LEASE_MS } from './webhook-dispatcher';
import { enqueueNotification, resendNotification } from './notifications';
import type { Actor } from './types';

/**
 * Retry-storm / lost-response release gate (2026-12-25 extended audit): a legitimate
 * retry must never create a second effect, a replay with a changed payload must be
 * a 409 (never silent old success), a stale expectation must lose, and a crashed
 * outbox claim must be reclaimable after its lease.
 */

const actor: Actor = {
	id: 'u_1',
	name: 'موزع',
	role: 'dispatcher',
	device: 'test',
	ip: '127.0.0.1'
};

async function makeDb(): Promise<{ sqlite: DatabaseSync; db: Db }> {
	const sqlite = new DatabaseSync(':memory:');
	for (const statement of DDL_STATEMENTS) sqlite.exec(statement);
	const stmt = (sql: string, params: unknown[]) => ({
		__sql: sql,
		__params: params,
		run: () =>
			Promise.resolve({
				results: [],
				meta: { changes: Number(sqlite.prepare(sql).run(...(params as never[])).changes) }
			}),
		first: () => Promise.resolve(sqlite.prepare(sql).get(...(params as never[]))),
		all: () => Promise.resolve({ results: sqlite.prepare(sql).all(...(params as never[])) }),
		raw: () =>
			Promise.resolve(
				(sqlite.prepare(sql).all(...(params as never[])) as Record<string, unknown>[]).map((row) =>
					Object.values(row)
				)
			)
	});
	const client = {
		prepare: (sql: string) => ({
			...stmt(sql, []),
			bind: (...params: unknown[]) => stmt(sql, params)
		}),
		// oxlint-disable-next-line typescript/require-await
		batch: async (statements: { __sql: string; __params: unknown[] }[]) => {
			sqlite.exec('BEGIN');
			try {
				const results = statements.map((s) =>
					/^\s*SELECT/i.test(s.__sql)
						? {
								results: sqlite.prepare(s.__sql).all(...(s.__params as never[])),
								meta: { changes: 0 }
							}
						: {
								results: [],
								meta: {
									changes: Number(sqlite.prepare(s.__sql).run(...(s.__params as never[])).changes)
								}
							}
				);
				sqlite.exec('COMMIT');
				return results;
			} catch (error) {
				sqlite.exec('ROLLBACK');
				throw error;
			}
		}
	};
	await ensureSchema(client as unknown as D1Database);
	return { sqlite, db: getDb(client as unknown as D1Database) };
}

const count = (sqlite: DatabaseSync, sql: string) =>
	Number((sqlite.prepare(sql).get() as { n: number } | undefined)?.n ?? -1);

function seedBase(sqlite: DatabaseSync) {
	sqlite.exec(`
		INSERT INTO branches (id, code, name, city, manager_name, phone, address, lat, lng, created_at)
		VALUES ('b_1', 'B1', 'فرع أول', 'القاهرة', 'مدير', '0100', 'عنوان', 0, 0, 1),
		       ('b_2', 'B2', 'فرع ثان', 'الجيزة', 'مدير', '0100', 'عنوان', 0, 0, 1);
		INSERT INTO merchants (id, code, name, contact_name, phone, email, branch_id, created_at)
		VALUES ('m_1', 'M1', 'تاجر', 'تاجر', '01000000000', 'm@example.com', 'b_1', 1);
		INSERT INTO areas (id, name, city, branch_id, lat, lng)
		VALUES ('a_1', 'منطقة', 'الجيزة', 'b_2', 0, 0);
		INSERT INTO rate_cards (id, area_id, base_fee, cod_fee_bps, return_fee, updated_at)
		VALUES ('r_1', 'a_1', 3000, 100, 0, 1);
		INSERT INTO couriers (id, code, name, phone, branch_id, vehicle, lat, lng, zone, last_ping_at, created_at)
		VALUES ('c_1', 'C1', 'مندوب', '01000000000', 'b_2', 'دراجة', 0, 0, 'منطقة', 1, 1);
	`);
}

function seedShipment(
	sqlite: DatabaseSync,
	id: string,
	status: string,
	courier: string | null = null
) {
	sqlite
		.prepare(
			`INSERT INTO shipments (id, code, tracking_token, merchant_id, branch_id, dest_branch_id,
			 area_id, recipient_name, recipient_phone, recipient_address, cod_amount, delivery_fee,
			 cod_fee, return_fee, total_fee, status, assigned_courier_id, created_at,
			 status_changed_at, updated_at)
			 VALUES (?, ?, ?, 'm_1', 'b_1', 'b_2', 'a_1', 'مستلم', '01000000000', 'شارع',
			 5000, 3000, 100, 0, 3100, ?, ?, 1, 1, 1)`
		)
		.run(id, `EG-${id}`, `tok_${id}`, status, courier);
}

afterEach(() => vi.unstubAllGlobals());

describe('scan retry safety', () => {
	it('20 retries of one scan (parallel + sequential) advance exactly one step', async () => {
		const { sqlite, db } = await makeDb();
		seedBase(sqlite);
		seedShipment(sqlite, 'sh_1', 'picked_up');
		const scan = () =>
			transitionShipment(db, {
				shipmentId: 'sh_1',
				to: 'at_branch',
				actor,
				expectedFrom: 'picked_up',
				idempotencyKey: 'scan-1'
			});
		const parallel = await Promise.allSettled(Array.from({ length: 10 }, scan));
		for (let i = 0; i < 10; i++) await scan(); // lost-response retries
		expect(parallel.filter((r) => r.status === 'fulfilled')).toHaveLength(10);
		const row = sqlite.prepare("SELECT status, version FROM shipments WHERE id='sh_1'").get() as {
			status: string;
			version: number;
		};
		expect(row).toEqual({ status: 'at_branch', version: 1 }); // never in_transit
		expect(count(sqlite, 'SELECT count(*) AS n FROM shipment_events')).toBe(1);
		expect(count(sqlite, 'SELECT count(*) AS n FROM webhook_outbox')).toBe(1);
	});

	it('expected-status alone replays; a stale expectation is 409; key reuse for another move is 409', async () => {
		const { sqlite, db } = await makeDb();
		seedBase(sqlite);
		seedShipment(sqlite, 'sh_1', 'out_for_delivery', 'c_1');
		const deliver = () =>
			transitionShipment(db, {
				shipmentId: 'sh_1',
				to: 'delivered',
				actor,
				expectedFrom: 'out_for_delivery',
				idempotencyKey: 'scan-deliver'
			});
		await deliver();
		await deliver(); // retry must not post COD twice
		await transitionShipment(db, {
			shipmentId: 'sh_1',
			to: 'delivered',
			actor,
			expectedFrom: 'out_for_delivery'
		});
		expect(
			count(sqlite, "SELECT count(*) AS n FROM journal_entries WHERE ref_type='shipment_delivery'")
		).toBe(1);
		await expect(
			transitionShipment(db, {
				shipmentId: 'sh_1',
				to: 'failed_delivery',
				actor,
				expectedFrom: 'out_for_delivery'
			})
		).rejects.toMatchObject({ code: 'stale_state', status: 409 });
		await expect(
			transitionShipment(db, {
				shipmentId: 'sh_1',
				to: 'failed_delivery',
				actor,
				idempotencyKey: 'scan-deliver'
			})
		).rejects.toMatchObject({ code: 'idempotency_conflict', status: 409 });
	});
});

describe('handover + create idempotency', () => {
	it('20 same-key handovers post one entry; changed amount with same key is 409', async () => {
		const { sqlite, db } = await makeDb();
		seedBase(sqlite);
		sqlite.exec(`
			INSERT INTO journal_entries (id, entry_no, description, ref_type, ref_id, branch_id, posted_at, posted_by, created_at)
			VALUES ('je_seed', 'JE-000001', 'عهدة', 'seed', 'c_1', 'b_2', 1, 'test', 1);
			INSERT INTO journal_lines (entry_id, account_code, debit, credit, branch_id, party_type, party_id)
			VALUES ('je_seed', '1020', 10000, 0, 'b_2', 'courier', 'c_1');
		`);
		const results = await Promise.all(
			Array.from({ length: 20 }, () =>
				courierHandover(db, { courierId: 'c_1', amount: 4000, idempotencyKey: 'ho-1' }, actor)
			)
		);
		expect(new Set(results.map((r) => r.entryNo)).size).toBe(1);
		expect(results.filter((r) => !r.replayed)).toHaveLength(1);
		expect(
			count(sqlite, "SELECT count(*) AS n FROM journal_entries WHERE ref_type='courier_handover'")
		).toBe(1);
		const custody = sqlite
			.prepare(
				"SELECT COALESCE(SUM(debit-credit),0) AS n FROM journal_lines WHERE account_code='1020' AND party_id='c_1'"
			)
			.get() as { n: number };
		expect(custody.n).toBe(6000);
		await expect(
			courierHandover(db, { courierId: 'c_1', amount: 5000, idempotencyKey: 'ho-1' }, actor)
		).rejects.toMatchObject({ code: 'idempotency_conflict', status: 409 });
	});
});

describe('create payload binding', () => {
	it('same key + different COD conflicts', async () => {
		const { sqlite, db } = await makeDb();
		seedBase(sqlite);
		const input = {
			merchantId: 'm_1',
			areaId: 'a_1',
			recipientName: 'مستلم',
			recipientPhone: '01000000000',
			recipientAddress: 'شارع رئيسي',
			codAmount: 5000,
			idempotencyKey: 'order-9'
		};
		await createShipment(db, input, actor);
		const replay = await createShipment(db, input, actor);
		expect(replay.created).toBe(false);
		await expect(createShipment(db, { ...input, codAmount: 9000 }, actor)).rejects.toMatchObject({
			code: 'idempotency_conflict',
			status: 409
		});
		expect(count(sqlite, 'SELECT count(*) AS n FROM shipments')).toBe(1);
	});
});

describe('login guessing storm', () => {
	it('100 parallel claims grant at most maxAttempts verifications', async () => {
		const { db } = await makeDb();
		const claims = await Promise.all(
			Array.from({ length: 100 }, () => claimLoginAttempt(db, 'a@ip', 3, 900_000, 1000))
		);
		expect(claims.filter((c) => c.allowed)).toHaveLength(3);
		expect(claims.filter((c) => !c.allowed && c.lockedUntil)).toHaveLength(97);
	});

	it('OTP resend is cooled down in SQL for 60s', async () => {
		const { sqlite, db } = await makeDb();
		sqlite.exec(
			`INSERT INTO login_challenges (session_id, auth_session_id, user_id, code, expires_at, created_at)
			 VALUES ('ch_1', 'sess_1', 'u_1', '123456', 9999999, 10000)`
		);
		expect(
			await rotateOtpChallenge(db, {
				challengeId: 'ch_1',
				authSessionId: 'sess_1',
				code: '654321',
				expiresAt: 9999999,
				now: 20_000
			})
		).toBe(false);
		expect(
			await rotateOtpChallenge(db, {
				challengeId: 'ch_1',
				authSessionId: 'sess_1',
				code: '654321',
				expiresAt: 9999999,
				now: 71_000
			})
		).toBe(true);
	});
});

describe('outbox lease + stable event id + partial success', () => {
	it('a crashed claim is reclaimable after the lease; the stale owner cannot settle', async () => {
		const { sqlite, db } = await makeDb();
		sqlite.exec(
			`INSERT INTO webhook_outbox (id, event_type, shipment_code, payload, state, attempts, next_attempt_at, last_error, created_at, updated_at)
			 VALUES ('obx_1', 'shipment.delivered', 'EG-1', '{}', 'pending', 0, 1000, '', 1000, 1000)`
		);
		const first = await claimDueRows(db, { now: 1000 });
		expect(first).toHaveLength(1);
		// dispatcher "crashes" here: no settle. Before the lease, nobody else takes it.
		expect(await claimDueRows(db, { now: 1000 + LEASE_MS - 1 })).toHaveLength(0);
		const reclaimed = await claimDueRows(db, { now: 1000 + LEASE_MS + 1 });
		expect(reclaimed).toHaveLength(1);
		expect(reclaimed[0].claimToken).not.toBe(first[0].claimToken);
		// stale owner settling late must not overwrite the new claim
		const stale = await dispatchClaimedRow(db, first[0], 1000 + LEASE_MS + 2);
		expect(stale.lastError).toBe('lease_lost');
		const row = sqlite
			.prepare("SELECT state, claim_token FROM webhook_outbox WHERE id='obx_1'")
			.get() as { state: string; claim_token: string };
		expect(row.state).toBe('sending');
		expect(row.claim_token).toBe(reclaimed[0].claimToken);
		const done = await dispatchClaimedRow(db, reclaimed[0], 1000 + LEASE_MS + 3);
		expect(done.state).toBe('sent');
	});

	it('partial success retries only the failed endpoint, with the same event id', async () => {
		const { sqlite, db } = await makeDb();
		sqlite.exec(`
			INSERT INTO webhook_endpoints (id, name, url, secret, events, status, created_at)
			VALUES ('ep_1', 'أ', 'https://a.example/hook', 's1', '["shipment.delivered"]', 'active', 1),
			       ('ep_2', 'ب', 'https://b.example/hook', 's2', '["shipment.delivered"]', 'active', 1);
			INSERT INTO webhook_outbox (id, event_type, shipment_code, payload, state, attempts, next_attempt_at, last_error, created_at, updated_at)
			VALUES ('obx_evt42', 'shipment.delivered', 'EG-1', '{"codAmount":5000}', 'pending', 0, 1000, '', 1000, 1000);
		`);
		const calls: { url: string; eventId: string | undefined; bodyEventId: string }[] = [];
		let bFails = true;
		vi.stubGlobal(
			'fetch',
			vi.fn((url: string, init: { headers: Record<string, string>; body: string }) => {
				calls.push({
					url,
					eventId: init.headers['x-wasl-event-id'],
					bodyEventId: (JSON.parse(init.body) as { eventId: string }).eventId
				});
				const fail = url.includes('b.example') && bFails;
				return Promise.resolve({
					ok: !fail,
					status: fail ? 500 : 200,
					text: () => Promise.resolve('')
				});
			})
		);
		const first = await dispatchOutbox(db, { now: 1000 });
		expect(first[0].outcome.state).toBe('pending');
		expect(calls).toHaveLength(2);
		bFails = false;
		const second = await dispatchOutbox(db, { now: 1000 + 61_000 });
		expect(second[0].outcome.state).toBe('sent');
		// endpoint A accepted already: never resent. B retried once, same stable event id.
		expect(calls.filter((c) => c.url.includes('a.example'))).toHaveLength(1);
		expect(calls.filter((c) => c.url.includes('b.example'))).toHaveLength(2);
		expect(calls.every((c) => c.eventId === 'obx_evt42' && c.bodyEventId === 'obx_evt42')).toBe(
			true
		);
		expect(
			count(sqlite, "SELECT count(*) AS n FROM webhook_deliveries WHERE status='success'")
		).toBe(2);
	});
});

describe('notification ids + claim', () => {
	it('parallel enqueues get unique random msg ids; parallel resends send once', async () => {
		const { sqlite, db } = await makeDb();
		const rows = await Promise.all(
			Array.from({ length: 20 }, () =>
				enqueueNotification(db, {
					templateKey: 'shipment_registered',
					recipient: '01000000000',
					vars: {
						code: 'EG-1',
						recipient: 'مستلم',
						merchant: 'وصل',
						amount: 0,
						fee: 0,
						token: 't',
						time: '',
						area: '',
						phone: ''
					}
				})
			)
		);
		const msgIds = rows.map((r) => r?.msgId);
		expect(new Set(msgIds).size).toBe(20);
		const target = rows[0]!;
		const before = count(
			sqlite,
			`SELECT count(*) AS n FROM notification_attempts WHERE notification_id='${target.id}'`
		);
		await Promise.all(Array.from({ length: 10 }, () => resendNotification(db, target.id)));
		const after = count(
			sqlite,
			`SELECT count(*) AS n FROM notification_attempts WHERE notification_id='${target.id}'`
		);
		expect(after - before).toBe(1);
	});
});
