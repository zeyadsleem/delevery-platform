import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { DDL_STATEMENTS } from '../db/ddl';
import { ensureSchema } from '../db/bootstrap';
import { getDb, type Db } from '../db/index';
import { createShipment, transitionShipment } from './shipments';
import { addShipmentsToLinehaul, departLinehaul, setLinehaulItemLoaded } from './linehaul';
import { cancelPickupRequest, completePickupRequest } from './pickups';
import {
	claimOtpVerification,
	registerLoginFailure,
	rotateOtpChallenge,
	sessionOtpVerified
} from './login-guard';
import type { Actor } from './types';

/**
 * Concurrency release gate (2026-12-24 rules): every critical flow is fired twice
 * at once against a real SQLite engine through a D1 shim (one transaction per
 * batch, meta.changes per statement). The shim serialises batches the way D1
 * does; what it proves is that the SQL guards/constraints — not application
 * pre-reads — make exactly one request win with no duplicate side effects.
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
	const client = {
		prepare: (sql: string) => ({
			__sql: sql,
			__params: [] as unknown[],
			bind: (...params: unknown[]) => ({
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
						(sqlite.prepare(sql).all(...(params as never[])) as Record<string, unknown>[]).map(
							(row) => Object.values(row)
						)
					)
			}),
			// unbound statements (PRAGMA / DDL in ensureSchema)
			run: () =>
				Promise.resolve({
					results: [],
					meta: { changes: Number(sqlite.prepare(sql).run().changes) }
				}),
			first: () => Promise.resolve(sqlite.prepare(sql).get()),
			all: () => Promise.resolve({ results: sqlite.prepare(sql).all() })
		}),
		// oxlint-disable-next-line typescript/require-await
		batch: async (statements: { __sql: string; __params: unknown[] }[]) => {
			sqlite.exec('BEGIN');
			try {
				const results = statements.map((s) => ({
					results: [],
					meta: {
						changes: Number(sqlite.prepare(s.__sql).run(...(s.__params as never[])).changes)
					}
				}));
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
	status = 'at_branch',
	assignedCourierId: string | null = null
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
		.run(id, `EG-${id}`, `tok_${id}`, status, assignedCourierId);
}

function seedLinehaul(sqlite: DatabaseSync, id: string, capacity = 90) {
	sqlite
		.prepare(
			`INSERT INTO linehauls (id, code, origin_branch_id, dest_branch_id, truck_plate,
			 truck_make, driver_name, seal_no, status, capacity, expected_arrival_at,
			 created_by_name, created_at)
			 VALUES (?, ?, 'b_1', 'b_2', 'ABC', 'شاحنة', 'سائق', 'SL-1', 'loading', ?, 999999, 'موزع', 1)`
		)
		.run(id, `LH-${id}`, capacity);
}

describe('shipment creation idempotency', () => {
	it('two concurrent same-key creates produce one shipment and replay the winner', async () => {
		const { sqlite, db } = await makeDb();
		seedBase(sqlite);
		const input = {
			merchantId: 'm_1',
			areaId: 'a_1',
			recipientName: 'مستلم',
			recipientPhone: '01000000000',
			recipientAddress: 'شارع رئيسي',
			codAmount: 5000,
			idempotencyKey: 'order-42'
		};
		const [a, b] = await Promise.all([
			createShipment(db, input, actor),
			createShipment(db, input, actor)
		]);
		expect([a.created, b.created].sort((x, y) => Number(x) - Number(y))).toEqual([false, true]);
		expect(a.shipment.id).toBe(b.shipment.id);
		expect(a.shipment.code).toMatch(/^EG-\d{6}$/);
		expect({
			shipments: count(sqlite, 'SELECT count(*) AS n FROM shipments'),
			events: count(sqlite, 'SELECT count(*) AS n FROM shipment_events'),
			audits: count(sqlite, 'SELECT count(*) AS n FROM audit_events'),
			outbox: count(sqlite, 'SELECT count(*) AS n FROM webhook_outbox')
		}).toEqual({ shipments: 1, events: 1, audits: 1, outbox: 1 });
	});
});

describe('failed-delivery attempts', () => {
	it('two concurrent failures increment attempts once, in SQL', async () => {
		const { sqlite, db } = await makeDb();
		seedBase(sqlite);
		seedShipment(sqlite, 'sh_1', 'out_for_delivery', 'c_1');
		const settled = await Promise.allSettled([
			transitionShipment(db, {
				shipmentId: 'sh_1',
				to: 'failed_delivery',
				actor,
				failureReason: 'لا يرد'
			}),
			transitionShipment(db, {
				shipmentId: 'sh_1',
				to: 'failed_delivery',
				actor,
				failureReason: 'لا يرد'
			})
		]);
		expect(settled.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		const row = sqlite
			.prepare("SELECT attempts, version, status FROM shipments WHERE id = 'sh_1'")
			.get() as { attempts: number; version: number; status: string };
		expect(row).toEqual({ attempts: 1, version: 1, status: 'failed_delivery' });
		expect(count(sqlite, 'SELECT count(*) AS n FROM shipment_events')).toBe(1);
	});
});

describe('OTP guard and challenge claims', () => {
	it('parallel failures each increment and lock at the threshold', async () => {
		const { sqlite, db } = await makeDb();
		const results = await Promise.all(
			Array.from({ length: 5 }, () => registerLoginFailure(db, 'user:u_1@ip|otp', 5, 900_000, 1000))
		);
		expect(results.map((r) => r.failedAttempts).sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5]);
		expect(results.filter((r) => r.lockedUntil)).toHaveLength(1);
		const row = sqlite.prepare('SELECT failed_attempts, locked_until FROM login_guards').get() as {
			failed_attempts: number;
			locked_until: number;
		};
		expect(row.failed_attempts).toBe(5);
		expect(row.locked_until).toBe(901_000);
	});

	it('verify claim is bound to the exact session; rotation kills the old code', async () => {
		const { sqlite, db } = await makeDb();
		sqlite.exec(
			`INSERT INTO login_challenges (session_id, auth_session_id, user_id, code, expires_at, created_at)
			 VALUES ('ch_1', 'sess_1', 'u_1', '123456', 999999, 1)`
		);
		expect(await sessionOtpVerified(db, 'sess_1')).toBe(false);
		// wrong session cannot claim, even with the right code
		expect(
			await claimOtpVerification(db, {
				challengeId: 'ch_1',
				authSessionId: 'sess_x',
				code: '123456',
				now: 1000
			})
		).toBe(false);
		// resend rotates: old code loses, new code wins exactly once
		expect(
			await rotateOtpChallenge(db, {
				challengeId: 'ch_1',
				authSessionId: 'sess_1',
				code: '654321',
				expiresAt: 999999,
				// past the 60s resend cooldown (challenge created_at = 1)
				now: 120_000
			})
		).toBe(true);
		expect(
			await claimOtpVerification(db, {
				challengeId: 'ch_1',
				authSessionId: 'sess_1',
				code: '123456',
				now: 121_000
			})
		).toBe(false);
		const claims = await Promise.all([
			claimOtpVerification(db, {
				challengeId: 'ch_1',
				authSessionId: 'sess_1',
				code: '654321',
				now: 121_000
			}),
			claimOtpVerification(db, {
				challengeId: 'ch_1',
				authSessionId: 'sess_1',
				code: '654321',
				now: 121_000
			})
		]);
		expect(claims.sort((x, y) => Number(x) - Number(y))).toEqual([false, true]);
		expect(await sessionOtpVerified(db, 'sess_1')).toBe(true);
		expect(await sessionOtpVerified(db, 'sess_other')).toBe(false);
		// a verified challenge cannot be reopened by a racing resend
		expect(
			await rotateOtpChallenge(db, {
				challengeId: 'ch_1',
				authSessionId: 'sess_1',
				code: '111111',
				expiresAt: 999999,
				now: 122_000
			})
		).toBe(false);
	});
});

describe('linehaul membership, capacity and departure claims', () => {
	it('same shipment added to two linehauls concurrently lands in exactly one', async () => {
		const { sqlite, db } = await makeDb();
		seedBase(sqlite);
		seedShipment(sqlite, 'sh_1');
		seedLinehaul(sqlite, 'lh_1');
		seedLinehaul(sqlite, 'lh_2');
		const settled = await Promise.allSettled([
			addShipmentsToLinehaul(db, 'lh_1', ['sh_1'], actor),
			addShipmentsToLinehaul(db, 'lh_2', ['sh_1'], actor)
		]);
		expect(settled.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		expect(
			count(
				sqlite,
				"SELECT count(*) AS n FROM linehaul_shipments WHERE shipment_id = 'sh_1' AND active = 1"
			)
		).toBe(1);
	});

	it('capacity is enforced inside the claim', async () => {
		const { sqlite, db } = await makeDb();
		seedBase(sqlite);
		seedShipment(sqlite, 'sh_1');
		seedShipment(sqlite, 'sh_2');
		seedLinehaul(sqlite, 'lh_1', 1);
		const settled = await Promise.allSettled([
			addShipmentsToLinehaul(db, 'lh_1', ['sh_1'], actor),
			addShipmentsToLinehaul(db, 'lh_1', ['sh_2'], actor)
		]);
		expect(settled.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		expect(
			count(
				sqlite,
				"SELECT count(*) AS n FROM linehaul_shipments WHERE linehaul_id = 'lh_1' AND active = 1"
			)
		).toBe(1);
	});

	it('add racing departure never leaves an unloaded member on a departed linehaul', async () => {
		const { sqlite, db } = await makeDb();
		seedBase(sqlite);
		seedShipment(sqlite, 'sh_1');
		seedShipment(sqlite, 'sh_2');
		seedLinehaul(sqlite, 'lh_1');
		await addShipmentsToLinehaul(db, 'lh_1', ['sh_1'], actor);
		await setLinehaulItemLoaded(db, 'lh_1', 'sh_1', true, actor);
		await Promise.allSettled([
			addShipmentsToLinehaul(db, 'lh_1', ['sh_2'], actor),
			departLinehaul(db, 'lh_1', actor)
		]);
		const lh = sqlite.prepare("SELECT status FROM linehauls WHERE id = 'lh_1'").get() as {
			status: string;
		};
		const unloadedActive = count(
			sqlite,
			"SELECT count(*) AS n FROM linehaul_shipments WHERE linehaul_id = 'lh_1' AND active = 1 AND loaded = 0"
		);
		// either departure won (no unloaded member aboard) or the add won and
		// departure was refused — never departed-with-unloaded
		expect(lh.status === 'in_transit' && unloadedActive > 0).toBe(false);
	});

	it('double departure writes one event and one audit', async () => {
		const { sqlite, db } = await makeDb();
		seedBase(sqlite);
		seedShipment(sqlite, 'sh_1');
		seedLinehaul(sqlite, 'lh_1');
		await addShipmentsToLinehaul(db, 'lh_1', ['sh_1'], actor);
		await setLinehaulItemLoaded(db, 'lh_1', 'sh_1', true, actor);
		const settled = await Promise.allSettled([
			departLinehaul(db, 'lh_1', actor),
			departLinehaul(db, 'lh_1', actor)
		]);
		expect(settled.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		expect({
			linehaulEvents: count(
				sqlite,
				"SELECT count(*) AS n FROM linehaul_events WHERE title LIKE 'مغادرة%'"
			),
			shipmentEvents: count(
				sqlite,
				"SELECT count(*) AS n FROM shipment_events WHERE type = 'in_transit'"
			),
			status: (
				sqlite.prepare("SELECT status FROM shipments WHERE id = 'sh_1'").get() as { status: string }
			).status
		}).toEqual({ linehaulEvents: 1, shipmentEvents: 1, status: 'in_transit' });
	});
});

describe('pickup state claims', () => {
	it('complete racing cancel has one winner and one audit', async () => {
		const { sqlite, db } = await makeDb();
		seedBase(sqlite);
		sqlite.exec(
			`INSERT INTO pickup_requests (id, merchant_id, branch_id, shipment_count, area,
			 window_start, window_end, status, created_at)
			 VALUES ('pk_1', 'm_1', 'b_1', 3, 'منطقة', 1000, 2000, 'pending', 1)`
		);
		const settled = await Promise.allSettled([
			completePickupRequest(db, 'pk_1', actor),
			cancelPickupRequest(db, 'pk_1', actor)
		]);
		expect(settled.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		const row = sqlite.prepare("SELECT status FROM pickup_requests WHERE id = 'pk_1'").get() as {
			status: string;
		};
		expect(['completed', 'cancelled']).toContain(row.status);
		expect(count(sqlite, 'SELECT count(*) AS n FROM audit_events')).toBe(1);
	});
});
