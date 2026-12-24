import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { DDL_STATEMENTS } from '../db/ddl';
import { postShipmentTransition } from './guarded-posts';
import type { Db } from '../db/index';

/**
 * The guard itself, with the endpoint's pre-read out of the way.
 *
 * `e2e/transition-pair.e2e.ts` tests the endpoint: it walks a real shipment and fires two HTTP
 * deliveries. When those two requests serialise, the loser is refused by the pre-read and the claim
 * is never reached, so that spec cannot prove the chained `changes()` guard works. This one calls
 * the guarded function directly, twice at once, against a real SQLite engine, and asserts the
 * counts on the loser - which is the only assertion a broken chain cannot survive.
 *
 * The D1 shim below implements the platform contract the function relies on: one connection, one
 * transaction per batch, `meta.changes` per statement. It does not model two batches overlapping
 * inside the engine - it runs each batch to completion in turn - so what it proves is the SQL
 * (the guard and the chain), not D1's concurrency. That part is what the live pair covered.
 */

function makeD1() {
	const db = new DatabaseSync(':memory:');
	for (const statement of DDL_STATEMENTS) db.exec(statement);
	db.exec(`
		INSERT INTO shipments (id, code, tracking_token, merchant_id, branch_id, dest_branch_id, area_id,
			recipient_name, recipient_phone, recipient_address, cod_amount, delivery_fee, cod_fee,
			return_fee, total_fee, status, assigned_courier_id, created_at, status_changed_at, updated_at)
		VALUES ('sh_guard', 'EG-999999', 'tok_guard', 'm_1', 'b_1', 'b_1', 'a_1',
			'مستلم', '01000000000', 'شارع', 5000, 3000, 100, 0, 3000, 'out_for_delivery', 'c_1', 1, 1, 1)
	`);

	const prepare = (sql: string) => ({
		bind: (...params: unknown[]) => ({
			first: () => Promise.resolve(db.prepare(sql).get(...(params as never[]))),
			run: () => Promise.resolve(db.prepare(sql).run(...(params as never[])))
		})
	});

	const batch = (statements: { __sql: string; __params: unknown[] }[]) => {
		db.exec('BEGIN');
		try {
			const results = statements.map((s) => {
				const info = db.prepare(s.__sql).run(...(s.__params as never[]));
				return { results: [], meta: { changes: Number(info.changes) } };
			});
			db.exec('COMMIT');
			return Promise.resolve(results);
		} catch (error) {
			db.exec('ROLLBACK');
			throw error;
		}
	};

	const client = {
		prepare: (sql: string) => {
			const stmt = prepare(sql);
			return {
				bind: (...params: unknown[]) => {
					const bound = stmt.bind(...params);
					return { ...bound, __sql: sql, __params: params };
				}
			};
		},
		batch
	};

	return { db, handle: { $client: client } as unknown as Db };
}

const count = (db: DatabaseSync, sql: string) =>
	Number((db.prepare(sql).get() as { n: number } | undefined)?.n ?? -1);

/** A move that carries no money: only the chain stands between the loser and a second row. */
function assignment(suffix: string) {
	return {
		shipmentId: 'sh_guard',
		from: 'at_branch',
		to: 'out_for_delivery',
		at: 2000,
		expected: { version: 0, statusChangedAt: 1, assignedCourierId: 'c_1' },
		set: { assignedCourierId: 'c_1' },
		event: {
			id: `evt_${suffix}`,
			type: 'out_for_delivery',
			actorId: 'u_1',
			actorName: 'موزع',
			actorRole: 'dispatcher',
			branchId: 'b_1',
			courierId: 'c_1',
			note: ''
		},
		outbox: {
			id: `obx_${suffix}`,
			eventType: 'shipment.out_for_delivery',
			shipmentCode: 'EG-999999',
			payload: {}
		}
	};
}

function delivery(suffix: string) {
	return {
		shipmentId: 'sh_guard',
		from: 'out_for_delivery',
		to: 'delivered',
		at: 1000 + Number(suffix.length),
		expected: { version: 0, statusChangedAt: 1, assignedCourierId: 'c_1' },
		set: { deliveredAt: 1000, failureReason: null },
		event: {
			id: `evt_${suffix}`,
			type: 'delivered',
			actorId: 'u_1',
			actorName: 'موزع',
			actorRole: 'dispatcher',
			branchId: 'b_1',
			courierId: 'c_1',
			note: ''
		},
		journal: {
			entryId: `je_${suffix}`,
			description: 'تسليم',
			refType: 'shipment_delivery',
			refId: 'sh_guard',
			branchId: 'b_1',
			postedBy: 'موزع',
			lines: [
				{ accountCode: '1020', debit: 5000, credit: 0, partyType: 'courier', partyId: 'c_1' },
				{ accountCode: '4010', debit: 0, credit: 5000 }
			]
		},
		outbox: {
			id: `obx_${suffix}`,
			eventType: 'shipment.delivered',
			shipmentCode: 'EG-999999',
			payload: { shipmentCode: 'EG-999999' }
		}
	};
}

describe('the transition guard', () => {
	it('writes one event and one outbox row when two money-free moves race', async () => {
		const { db, handle } = makeD1();
		db.exec(`UPDATE shipments SET status = 'at_branch' WHERE id = 'sh_guard'`);
		const [a, b] = await Promise.all([
			postShipmentTransition(handle, assignment('first')),
			postShipmentTransition(handle, assignment('second'))
		]);
		expect([a.moved, b.moved].sort((x, y) => Number(x) - Number(y))).toEqual([false, true]);
		expect({
			events: count(db, `SELECT count(*) AS n FROM shipment_events`),
			outbox: count(db, `SELECT count(*) AS n FROM webhook_outbox`),
			status: (
				db.prepare(`SELECT status FROM shipments WHERE id = 'sh_guard'`).get() as {
					status: string;
				}
			).status
		}).toEqual({ events: 1, outbox: 1, status: 'out_for_delivery' });
	});

	it('rejects a stale ABA delivery after reassignment back to the same status', async () => {
		const { db, handle } = makeD1();
		// out_for_delivery(c_1,v0) -> failed -> at_branch -> out_for_delivery(c_2,v3):
		// status matches the stale request again, version/courier do not.
		db.exec(
			`UPDATE shipments SET status = 'out_for_delivery', assigned_courier_id = 'c_2',
			 version = 3, status_changed_at = 4000 WHERE id = 'sh_guard'`
		);
		const stale = await postShipmentTransition(handle, delivery('stale'));
		expect(stale.moved).toBe(false);
		expect({
			events: count(db, 'SELECT count(*) AS n FROM shipment_events'),
			entries: count(db, 'SELECT count(*) AS n FROM journal_entries'),
			outbox: count(db, 'SELECT count(*) AS n FROM webhook_outbox'),
			row: db
				.prepare("SELECT status, assigned_courier_id, version FROM shipments WHERE id = 'sh_guard'")
				.get()
		}).toEqual({
			events: 0,
			entries: 0,
			outbox: 0,
			row: { status: 'out_for_delivery', assigned_courier_id: 'c_2', version: 3 }
		});
	});

	it('lets one of two concurrent deliveries move the shipment and the loser write nothing', async () => {
		const { db, handle } = makeD1();
		const [a, b] = await Promise.all([
			postShipmentTransition(handle, delivery('first')),
			postShipmentTransition(handle, delivery('second'))
		]);

		const moved = [a.moved, b.moved].sort((x, y) => Number(x) - Number(y));
		expect(moved, 'exactly one may claim the move').toEqual([false, true]);
		expect(a.entryNo || b.entryNo, 'the winner gets a number and the loser none').toMatch(/^JE-/);
		expect({
			status: db.prepare(`SELECT status FROM shipments WHERE id = 'sh_guard'`).get(),
			events: count(db, `SELECT count(*) AS n FROM shipment_events WHERE shipment_id = 'sh_guard'`),
			entries: count(
				db,
				`SELECT count(*) AS n FROM journal_entries WHERE ref_type = 'shipment_delivery'`
			),
			lines: count(db, `SELECT count(*) AS n FROM journal_lines`),
			outbox: count(db, `SELECT count(*) AS n FROM webhook_outbox`)
		}).toEqual({
			status: { status: 'delivered' },
			events: 1,
			entries: 1,
			lines: 2,
			outbox: 1
		});
	});
});
