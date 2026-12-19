import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { DDL_STATEMENTS } from '../db/ddl';
import { getDb, type Db } from '../db/index';
import { getBranchBoard, getCourierBoard, getMerchantBoard, getReportsPage } from './reports';

/**
 * Money screens must not state what the data does not support (HANDOVER §5.5):
 * no fake cash variance, wage from the journal not a branch-rate estimate,
 * no delta against an empty previous period, and no wallet total that silently
 * falls back from one collection definition to another.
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

function seedBase(sqlite: DatabaseSync, now: number) {
	sqlite.exec(
		`INSERT INTO branches (id, code, name, city, manager_name, phone, address, lat, lng, created_at)
		 VALUES ('br_1', 'BR-1', 'فرع', 'القاهرة', 'مدير', '', '', 0, 0, ${now});
		 INSERT INTO merchants (id, code, name, contact_name, phone, email, branch_id, created_at)
		 VALUES ('m_1', 'M-1', 'تاجر', '', '', '', 'br_1', ${now});
		 INSERT INTO couriers (id, code, name, phone, branch_id, vehicle, lat, lng, zone, last_ping_at, created_at)
		 VALUES ('cr_1', 'CR-1', 'مندوب', '0100', 'br_1', 'دراجة', 0, 0, '', ${now}, ${now})`
	);
}

function journal(
	sqlite: DatabaseSync,
	id: string,
	postedAt: number,
	lines: [string, number, number, string | null, string | null][]
) {
	sqlite
		.prepare(
			`INSERT INTO journal_entries (id, entry_no, description, ref_type, branch_id, posted_at, posted_by, created_at)
			 VALUES (?, ?, 'قيد', 'manual', 'br_1', ?, 'موزع', ?)`
		)
		.run(id, `JE-${id}`, postedAt, postedAt);
	for (const [account, debit, credit, partyType, partyId] of lines) {
		sqlite
			.prepare(
				`INSERT INTO journal_lines (entry_id, account_code, debit, credit, branch_id, party_type, party_id)
				 VALUES (?, ?, ?, ?, 'br_1', ?, ?)`
			)
			.run(id, account, debit, credit, partyType, partyId);
	}
}

describe('money-screen truth claims', () => {
	it('branch cash: ledger movement only, no invented variance', async () => {
		const { sqlite, db } = makeDb();
		const now = Date.now();
		seedBase(sqlite, now);
		journal(sqlite, 'je_old', now - 3 * 86_400_000, [['1010', 1000, 0, null, null]]);
		journal(sqlite, 'je_today', now, [
			['1010', 500, 0, null, null],
			['1010', 0, 200, null, null]
		]);
		const board = await getBranchBoard(db, 'br_1', 'today');
		expect(board?.reconcile).toMatchObject({ opening: 1000, inflow: 500, outflow: 200, ledgerAtDayEnd: 1300 });
		expect(board?.reconcile).not.toHaveProperty('difference');
		expect(board?.reconcile).not.toHaveProperty('expected');
		expect(board?.kpis.cash).toBe(1300);
	});

	it('courier wage today is the posted 5020 net, not delivered × own-branch rate', async () => {
		const { sqlite, db } = makeDb();
		const now = Date.now();
		seedBase(sqlite, now);
		// two long-haul deliveries posted at 1500 each, one reversed: net 1500,
		// where deliveredToday(2) × own-branch rate(1000) would claim 2000
		journal(sqlite, 'je_w1', now, [['5020', 1500, 0, 'courier', 'cr_1']]);
		journal(sqlite, 'je_w2', now, [['5020', 1500, 0, 'courier', 'cr_1']]);
		journal(sqlite, 'je_rev', now, [['5020', 0, 1500, 'courier', 'cr_1']]);
		journal(sqlite, 'je_yday', now - 86_400_000, [['5020', 1500, 0, 'courier', 'cr_1']]);
		const board = await getCourierBoard(db, 'cr_1');
		expect(board?.wageToday).toBe(1500);
	});

	it('reports: deltas are null against an empty previous period', async () => {
		const { sqlite, db } = makeDb();
		const now = Date.now();
		seedBase(sqlite, now);
		sqlite
			.prepare(
				`INSERT INTO shipments
					(id, code, tracking_token, merchant_id, branch_id, dest_branch_id, area_id,
					 recipient_name, recipient_phone, recipient_address, cod_amount, total_fee, status,
					 delivered_at, created_at, status_changed_at, updated_at)
				 VALUES ('sh_1', 'EG-000001', 'tok_1', 'm_1', 'br_1', 'br_1', 'ar_1',
					 'مستلم', '0100', 'عنوان', 1000, 55, 'delivered', ?, ?, ?, ?)`
			)
			.run(now, now - 3_600_000, now, now);
		const report = await getReportsPage(db, 14);
		expect(report.kpis.prevTotalShipments).toBe(0);
		expect(report.kpis.deliveryRateDeltaPts).toBeNull();
		expect(report.kpis.failureRateDeltaPts).toBeNull();
		expect(report.kpis.avgDeliveryDeltaHours).toBeNull();
	});

	it('merchant wallet: the two collections stay separate, no fallback', async () => {
		const { sqlite, db } = makeDb();
		const now = Date.now();
		seedBase(sqlite, now);
		sqlite
			.prepare(
				`INSERT INTO shipments
					(id, code, tracking_token, merchant_id, branch_id, dest_branch_id, area_id,
					 recipient_name, recipient_phone, recipient_address, cod_amount, total_fee, status,
					 delivered_at, created_at, status_changed_at, updated_at)
				 VALUES ('sh_1', 'EG-000001', 'tok_1', 'm_1', 'br_1', 'br_1', 'ar_1',
					 'مستلم', '0100', 'عنوان', 4000, 55, 'delivered', ?, ?, ?, ?)`
			)
			.run(now, now, now, now);
		// no paid settlement this month: that figure is honestly 0, not the delivered COD
		const board = await getMerchantBoard(db, 'm_1');
		expect(board?.wallet.collectedDeliveredThisMonth).toBe(4000);
		expect(board?.wallet.collectedInPaidSettlementsThisMonth).toBe(0);
		expect(board?.wallet).not.toHaveProperty('totalCollected');
	});
});
