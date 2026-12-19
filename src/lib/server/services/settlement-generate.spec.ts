import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { DDL_STATEMENTS } from '../db/ddl';
import { getDb, type Db } from '../db/index';
import { generateSettlement } from './settlements';
import type { Actor } from './types';

/**
 * Two settlement generations landing together.
 *
 * The code used to be max+1 read before the insert, so a pair picked the same STL number and the
 * loser died on `UNIQUE constraint failed: settlements.code` as a generic 400. Worse, that accident
 * was the only thing stopping the same shipments being settled twice: allocate the code inside the
 * statement without a guard and both generations succeed, and the merchant is payable twice for the
 * same COD. So the header carries both: the code is allocated by the INSERT, and the INSERT only
 * lands while the settleable set it was computed from is still the settleable set.
 *
 * The shim runs each statement against real SQLite and each batch as one transaction, the way D1
 * does. It does not model two batches overlapping inside the engine - it runs them in turn - so what
 * it proves is the SQL: the allocation, the guard, and that the loser's lines never land.
 */
function makeDb(): { sqlite: DatabaseSync; db: Db } {
	const sqlite = new DatabaseSync(':memory:');
	for (const statement of DDL_STATEMENTS) sqlite.exec(statement);
	const client = {
		prepare: (sql: string) => ({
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
			})
		}),
		// eslint-disable-next-line @typescript-eslint/require-await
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
	return { sqlite, db: getDb(client as unknown as D1Database) };
}

const actor: Actor = {
	id: 'u_1',
	name: 'موزع',
	role: 'dispatcher',
	device: 'test',
	ip: '127.0.0.1'
};

function seedMerchant(sqlite: DatabaseSync, merchantId: string, shipments: number, at: number) {
	sqlite
		.prepare(
			`INSERT INTO merchants (id, code, name, contact_name, phone, email, branch_id, created_at)
			 VALUES (?, ?, ?, '', '', '', 'br_1', ?)`
		)
		.run(merchantId, `M-${merchantId}`, `تاجر ${merchantId}`, at);
	for (let i = 0; i < shipments; i++) {
		sqlite
			.prepare(
				`INSERT INTO shipments
					(id, code, tracking_token, merchant_id, branch_id, dest_branch_id, area_id,
					 recipient_name, recipient_phone, recipient_address, cod_amount, delivery_fee,
					 cod_fee, total_fee, status, delivered_at, created_at, status_changed_at, updated_at)
				 VALUES (?, ?, ?, ?, 'br_1', 'br_1', 'ar_1', 'مستلم', '0100', 'عنوان', 1000, 45, 10, 55,
					 'delivered', ?, ?, ?, ?)`
			)
			.run(
				`sh_${merchantId}_${i}`,
				`EG-${merchantId}-${i}`,
				`tok_${merchantId}_${i}`,
				merchantId,
				at,
				at,
				at,
				at
			);
	}
}

const count = (sqlite: DatabaseSync, sql: string) =>
	Number((sqlite.prepare(sql).get() as { n: number } | undefined)?.n ?? -1);

describe('generating a settlement', () => {
	it('lets only one of two concurrent generations for a merchant land, as a clean 409', async () => {
		const { sqlite, db } = makeDb();
		const now = Date.now();
		seedMerchant(sqlite, 'm_1', 3, now - 1000);
		const input = { merchantId: 'm_1', periodStart: now - 86_400_000, periodEnd: now };

		const settled = await Promise.allSettled([
			generateSettlement(db, input, actor),
			generateSettlement(db, input, actor)
		]);

		const won = settled.filter(
			(r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof generateSettlement>>> =>
				r.status === 'fulfilled'
		);
		const lost = settled.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
		expect(won).toHaveLength(1);
		expect(lost).toHaveLength(1);
		// a conflict the operator can retry, not a UNIQUE-constraint 400 and not a 500
		expect(lost[0].reason).toMatchObject({ code: 'settlement_conflict', status: 409 });
		expect(won[0].value.code).toMatch(/^STL-000001$/);
		expect(won[0].value.netPayable).toBe(3 * (1000 - 55));
		// no double-create: one header, and each shipment on exactly one line
		expect(count(sqlite, 'SELECT count(*) AS n FROM settlements')).toBe(1);
		expect(count(sqlite, 'SELECT count(*) AS n FROM settlement_lines')).toBe(3);
		expect(count(sqlite, 'SELECT count(DISTINCT shipment_id) AS n FROM settlement_lines')).toBe(3);
	});

	it('gives two concurrent generations for different merchants two different codes', async () => {
		const { sqlite, db } = makeDb();
		const now = Date.now();
		seedMerchant(sqlite, 'm_1', 2, now - 1000);
		seedMerchant(sqlite, 'm_2', 2, now - 1000);
		const period = { periodStart: now - 86_400_000, periodEnd: now };

		const [first, second] = await Promise.all([
			generateSettlement(db, { merchantId: 'm_1', ...period }, actor),
			generateSettlement(db, { merchantId: 'm_2', ...period }, actor)
		]);

		expect(new Set([first.code, second.code])).toEqual(new Set(['STL-000001', 'STL-000002']));
		expect(count(sqlite, 'SELECT count(*) AS n FROM settlements')).toBe(2);
		expect(count(sqlite, 'SELECT count(*) AS n FROM settlement_lines')).toBe(4);
	});

	it('settles a large merchant in one derived insert, past every per-row cap', async () => {
		// 120 lines bound row by row would need 840 parameters (D1 caps a statement at 100),
		// and chunking them into UNION ALL selects hit D1's compound-SELECT term limit at as
		// few as 10 lines - a failure plain SQLite never reproduces, which is why the e2e
		// settlement-pay spec against real D1 is the other half of this guard. The lines are
		// derived in-statement now, so the count here is bounded by neither cap.
		const { sqlite, db } = makeDb();
		const now = Date.now();
		seedMerchant(sqlite, 'm_big', 120, now - 1000);

		const row = await generateSettlement(
			db,
			{ merchantId: 'm_big', periodStart: now - 86_400_000, periodEnd: now },
			actor
		);

		expect(row.shipmentCount).toBe(120);
		expect(row.netPayable).toBe(120 * (1000 - 55));
		expect(count(sqlite, 'SELECT count(*) AS n FROM settlement_lines')).toBe(120);
		expect(count(sqlite, 'SELECT count(DISTINCT shipment_id) AS n FROM settlement_lines')).toBe(120);
		expect(count(sqlite, 'SELECT count(DISTINCT id) AS n FROM settlement_lines')).toBe(120);
		expect(
			count(sqlite, 'SELECT COALESCE(SUM(net), 0) AS n FROM settlement_lines')
		).toBe(row.netPayable);
	});
});
