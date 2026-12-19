import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { DDL_STATEMENTS } from '../db/ddl';
import { getDb, type Db } from '../db/index';
import { reverseJournalEntry } from './reversals';
import { approveSettlement, generateSettlement, paySettlement } from './settlements';
import { courierHandover, transitionShipment } from './shipments';
import type { Actor } from './types';

/**
 * The audit row rides inside every money batch, so it lands with the movement or not at all.
 *
 * Before this, `recordAudit` ran after the batch: an audit insert that failed left a posted
 * movement with no row naming who did it. The decision taken here is that the audit failure
 * rolls the movement back - an unrecorded money movement is worse than a retryable failure -
 * and the failure-injection tests below prove both halves: nothing lands, and the same call
 * succeeds once the audit insert works again.
 *
 * The shim runs each statement against real SQLite and each batch as one transaction, the way
 * D1 does. It does not model two batches overlapping inside the engine - it runs them in turn -
 * so what it proves is the SQL: the guards, the chaining, and the rollback.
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

const count = (sqlite: DatabaseSync, sql: string) =>
	Number((sqlite.prepare(sql).get() as { n: number } | undefined)?.n ?? -1);
const audits = (sqlite: DatabaseSync) => count(sqlite, 'SELECT count(*) AS n FROM audit_events');
const auditRow = (sqlite: DatabaseSync) =>
	sqlite
		.prepare('SELECT title, note, meta, after_json, actor_name, event_code FROM audit_events')
		.get() as {
		title: string;
		note: string;
		meta: string | null;
		after_json: string | null;
		actor_name: string;
		event_code: string;
	};

/** Makes every audit insert fail, the way a broken audit write would in production. */
function breakAudit(sqlite: DatabaseSync) {
	sqlite.exec(
		`CREATE TRIGGER fail_audit BEFORE INSERT ON audit_events
		 BEGIN SELECT RAISE(ABORT, 'audit boom'); END`
	);
}

function seedMerchant(sqlite: DatabaseSync) {
	sqlite.exec(
		`INSERT INTO merchants (id, code, name, contact_name, phone, email, branch_id, created_at)
		 VALUES ('m_1', 'M-1', 'تاجر', '', '', '', 'br_1', 1000)`
	);
}

function seedCourierWithCustody(sqlite: DatabaseSync, custody = 5000) {
	sqlite.exec(
		`INSERT INTO couriers (id, code, name, phone, branch_id, vehicle, lat, lng, zone, last_ping_at, created_at)
		 VALUES ('cr_1', 'CR-1', 'مندوب', '0100', 'br_1', 'دراجة', 0, 0, '', 1000, 1000);
		 INSERT INTO journal_entries (id, entry_no, description, ref_type, ref_id, branch_id, memo, posted_at, posted_by, created_at)
		 VALUES ('je_seed', 'JE-000001', 'تسليم', 'shipment_delivery', 'sh_x', 'br_1', '', 1000, 'موزع', 1000);
		 INSERT INTO journal_lines (entry_id, account_code, debit, credit, memo, branch_id, party_type, party_id)
		 VALUES ('je_seed', '1020', ${custody}, 0, '', 'br_1', 'courier', 'cr_1'),
		        ('je_seed', '2050', 0, ${custody}, '', 'br_1', 'merchant', 'm_1')`
	);
}

function seedShipment(sqlite: DatabaseSync, status: string, deliveredAt: number | null = null) {
	sqlite
		.prepare(
			`INSERT INTO shipments
				(id, code, tracking_token, merchant_id, branch_id, dest_branch_id, area_id,
				 recipient_name, recipient_phone, recipient_address, cod_amount, delivery_fee,
				 cod_fee, return_fee, total_fee, status, assigned_courier_id, delivered_at,
				 created_at, status_changed_at, updated_at)
			 VALUES ('sh_1', 'EG-000001', 'tok_1', 'm_1', 'br_1', 'br_1', 'ar_1',
				 'مستلم', '01000000000', 'عنوان', 5000, 45, 10, 30, 55, ?, 'cr_1', ?, 1000, 1000, 1000)`
		)
		.run(status, deliveredAt);
}

function seedSettlement(sqlite: DatabaseSync, status: string) {
	sqlite.exec(
		`INSERT INTO settlements
			(id, code, merchant_id, period_start, period_end, shipment_count, cod_collected, fees,
			 prior_adjustments, net_payable, status, journal_entry_id, paid_at, created_at)
		 VALUES ('stl_1', 'STL-000001', 'm_1', 0, 2000, 1, 3000, 165, 0, 2835, '${status}', NULL, NULL, 1000)`
	);
}

describe('the audit row lands with the movement, on every money path', () => {
	it('delivery COD: journal and audit in one batch', async () => {
		const { sqlite, db } = makeDb();
		seedMerchant(sqlite);
		seedShipment(sqlite, 'out_for_delivery');
		await transitionShipment(db, { shipmentId: 'sh_1', to: 'delivered', actor });
		expect(
			count(
				sqlite,
				`SELECT count(*) AS n FROM journal_entries WHERE ref_type = 'shipment_delivery'`
			)
		).toBe(1);
		expect(audits(sqlite)).toBe(1);
		expect(auditRow(sqlite).title).toContain('EG-000001');
		expect(auditRow(sqlite).actor_name).toBe('موزع');
		expect(auditRow(sqlite).event_code).toMatch(/^EVT-\d{4}-0001$/);
	});

	it('return fee: journal and audit in one batch', async () => {
		const { sqlite, db } = makeDb();
		seedMerchant(sqlite);
		seedShipment(sqlite, 'out_for_return');
		await transitionShipment(db, { shipmentId: 'sh_1', to: 'returned', actor });
		expect(
			count(sqlite, `SELECT count(*) AS n FROM journal_entries WHERE ref_type = 'shipment_return'`)
		).toBe(1);
		expect(audits(sqlite)).toBe(1);
	});

	it('courier handover: audit names the entry number allocated in the batch', async () => {
		const { sqlite, db } = makeDb();
		seedCourierWithCustody(sqlite);
		const { entryNo } = await courierHandover(db, { courierId: 'cr_1', amount: 5000 }, actor);
		expect(audits(sqlite)).toBe(1);
		expect(auditRow(sqlite).note).toContain(entryNo);
		expect(JSON.parse(auditRow(sqlite).meta ?? '{}')).toMatchObject({
			courierId: 'cr_1',
			amount: 5000,
			entryNo
		});
	});

	it('reversal: audit names the reversal entry allocated in the batch', async () => {
		const { sqlite, db } = makeDb();
		seedCourierWithCustody(sqlite);
		const result = await reverseJournalEntry(db, { entryId: 'je_seed', reason: 'رحل خطأ' }, actor);
		expect(audits(sqlite)).toBe(1);
		expect(auditRow(sqlite).title).toContain('JE-000001');
		expect(auditRow(sqlite).title).toContain(result.entryNo);
		expect(JSON.parse(auditRow(sqlite).after_json ?? '{}')).toMatchObject({
			entryId: result.entryId,
			entryNo: result.entryNo
		});
	});

	it('settlement generate: audit title carries the code allocated in the batch', async () => {
		const { sqlite, db } = makeDb();
		seedMerchant(sqlite);
		const now = Date.now();
		seedShipment(sqlite, 'delivered', now - 1000);
		const row = await generateSettlement(
			db,
			{ merchantId: 'm_1', periodStart: now - 86_400_000, periodEnd: now },
			actor
		);
		expect(audits(sqlite)).toBe(1);
		expect(auditRow(sqlite).title).toContain(row.code);
	});

	it('settlement approve: status and audit in one batch', async () => {
		const { sqlite, db } = makeDb();
		seedMerchant(sqlite);
		seedSettlement(sqlite, 'draft');
		await approveSettlement(db, 'stl_1', actor);
		expect(
			(
				sqlite.prepare(`SELECT status FROM settlements WHERE id = 'stl_1'`).get() as {
					status: string;
				}
			).status
		).toBe('approved');
		expect(audits(sqlite)).toBe(1);
		expect(auditRow(sqlite).title).toContain('STL-000001');
	});

	it('settlement pay: claim, journal and audit in one batch', async () => {
		const { sqlite, db } = makeDb();
		seedMerchant(sqlite);
		seedSettlement(sqlite, 'approved');
		const row = await paySettlement(db, 'stl_1', actor);
		expect(row.status).toBe('paid');
		expect(
			count(sqlite, `SELECT count(*) AS n FROM journal_entries WHERE ref_type = 'settlement'`)
		).toBe(1);
		expect(count(sqlite, 'SELECT count(*) AS n FROM journal_lines')).toBeGreaterThan(1);
		expect(audits(sqlite)).toBe(1);
		expect(auditRow(sqlite).title).toContain('STL-000001');
	});
});

describe('the loser of a money race writes no audit row either', () => {
	it('two handovers of the full custody: one entry, one audit', async () => {
		const { sqlite, db } = makeDb();
		seedCourierWithCustody(sqlite);
		const settled = await Promise.allSettled([
			courierHandover(db, { courierId: 'cr_1', amount: 5000 }, actor),
			courierHandover(db, { courierId: 'cr_1', amount: 5000 }, actor)
		]);
		expect(settled.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		expect(
			count(sqlite, `SELECT count(*) AS n FROM journal_entries WHERE ref_type = 'courier_handover'`)
		).toBe(1);
		expect(audits(sqlite)).toBe(1);
	});

	it('two deliveries of one shipment: one journal, one audit', async () => {
		const { sqlite, db } = makeDb();
		seedMerchant(sqlite);
		seedShipment(sqlite, 'out_for_delivery');
		const settled = await Promise.allSettled([
			transitionShipment(db, { shipmentId: 'sh_1', to: 'delivered', actor }),
			transitionShipment(db, { shipmentId: 'sh_1', to: 'delivered', actor })
		]);
		expect(settled.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		expect(
			count(
				sqlite,
				`SELECT count(*) AS n FROM journal_entries WHERE ref_type = 'shipment_delivery'`
			)
		).toBe(1);
		expect(audits(sqlite)).toBe(1);
	});

	it('two pays of one settlement: one journal, one audit, clean 409 for the loser', async () => {
		const { sqlite, db } = makeDb();
		seedMerchant(sqlite);
		seedSettlement(sqlite, 'approved');
		const settled = await Promise.allSettled([
			paySettlement(db, 'stl_1', actor),
			paySettlement(db, 'stl_1', actor)
		]);
		expect(settled.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		const lost = settled.find((r) => r.status === 'rejected') as PromiseRejectedResult;
		expect(lost.reason).toMatchObject({ code: 'invalid_state', status: 409 });
		expect(
			count(sqlite, `SELECT count(*) AS n FROM journal_entries WHERE ref_type = 'settlement'`)
		).toBe(1);
		expect(audits(sqlite)).toBe(1);
	});

	it('paying a zero-COD settlement: audit chained on the claim, no journal', async () => {
		const { sqlite, db } = makeDb();
		seedMerchant(sqlite);
		seedSettlement(sqlite, 'approved');
		sqlite.exec(
			`UPDATE settlements SET cod_collected = 0, fees = 0, net_payable = 0 WHERE id = 'stl_1'`
		);
		const settled = await Promise.allSettled([
			paySettlement(db, 'stl_1', actor),
			paySettlement(db, 'stl_1', actor)
		]);
		expect(settled.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		expect(count(sqlite, 'SELECT count(*) AS n FROM journal_entries')).toBe(0);
		expect(audits(sqlite)).toBe(1);
	});

	it('two approvals of one settlement: one audit', async () => {
		const { sqlite, db } = makeDb();
		seedMerchant(sqlite);
		seedSettlement(sqlite, 'draft');
		const settled = await Promise.allSettled([
			approveSettlement(db, 'stl_1', actor),
			approveSettlement(db, 'stl_1', actor)
		]);
		expect(settled.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		expect(audits(sqlite)).toBe(1);
	});

	it('two generations for one merchant: one settlement, one audit', async () => {
		const { sqlite, db } = makeDb();
		seedMerchant(sqlite);
		const now = Date.now();
		seedShipment(sqlite, 'delivered', now - 1000);
		const input = { merchantId: 'm_1', periodStart: now - 86_400_000, periodEnd: now };
		const settled = await Promise.allSettled([
			generateSettlement(db, input, actor),
			generateSettlement(db, input, actor)
		]);
		expect(settled.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		expect(count(sqlite, 'SELECT count(*) AS n FROM settlements')).toBe(1);
		expect(audits(sqlite)).toBe(1);
	});
});

describe('an audit failure rolls the movement back, and the retry works', () => {
	it('handover: no entry lands, custody intact, retry after the fix succeeds', async () => {
		const { sqlite, db } = makeDb();
		seedCourierWithCustody(sqlite);
		breakAudit(sqlite);
		await expect(courierHandover(db, { courierId: 'cr_1', amount: 5000 }, actor)).rejects.toThrow(
			'audit boom'
		);
		expect(
			count(sqlite, `SELECT count(*) AS n FROM journal_entries WHERE ref_type = 'courier_handover'`)
		).toBe(0);
		expect(audits(sqlite)).toBe(0);
		sqlite.exec('DROP TRIGGER fail_audit');
		await courierHandover(db, { courierId: 'cr_1', amount: 5000 }, actor);
		expect(
			count(sqlite, `SELECT count(*) AS n FROM journal_entries WHERE ref_type = 'courier_handover'`)
		).toBe(1);
		expect(audits(sqlite)).toBe(1);
	});

	it('delivery: shipment does not move, no journal, no event, no outbox', async () => {
		const { sqlite, db } = makeDb();
		seedMerchant(sqlite);
		seedShipment(sqlite, 'out_for_delivery');
		breakAudit(sqlite);
		await expect(
			transitionShipment(db, { shipmentId: 'sh_1', to: 'delivered', actor })
		).rejects.toThrow('audit boom');
		expect(
			(sqlite.prepare(`SELECT status FROM shipments WHERE id = 'sh_1'`).get() as { status: string })
				.status
		).toBe('out_for_delivery');
		expect(count(sqlite, 'SELECT count(*) AS n FROM journal_entries')).toBe(0);
		expect(count(sqlite, 'SELECT count(*) AS n FROM shipment_events')).toBe(0);
		expect(count(sqlite, 'SELECT count(*) AS n FROM webhook_outbox')).toBe(0);
		expect(audits(sqlite)).toBe(0);
	});

	it('reversal: no offsetting entry lands', async () => {
		const { sqlite, db } = makeDb();
		seedCourierWithCustody(sqlite);
		breakAudit(sqlite);
		await expect(
			reverseJournalEntry(db, { entryId: 'je_seed', reason: 'رحل خطأ' }, actor)
		).rejects.toThrow('audit boom');
		expect(
			count(sqlite, `SELECT count(*) AS n FROM journal_entries WHERE ref_type = 'reversal'`)
		).toBe(0);
		expect(audits(sqlite)).toBe(0);
	});

	it('settlement generate: no header, no lines', async () => {
		const { sqlite, db } = makeDb();
		seedMerchant(sqlite);
		const now = Date.now();
		seedShipment(sqlite, 'delivered', now - 1000);
		breakAudit(sqlite);
		await expect(
			generateSettlement(
				db,
				{ merchantId: 'm_1', periodStart: now - 86_400_000, periodEnd: now },
				actor
			)
		).rejects.toThrow('audit boom');
		expect(count(sqlite, 'SELECT count(*) AS n FROM settlements')).toBe(0);
		expect(count(sqlite, 'SELECT count(*) AS n FROM settlement_lines')).toBe(0);
		expect(audits(sqlite)).toBe(0);
	});

	it('settlement approve: still a draft', async () => {
		const { sqlite, db } = makeDb();
		seedMerchant(sqlite);
		seedSettlement(sqlite, 'draft');
		breakAudit(sqlite);
		await expect(approveSettlement(db, 'stl_1', actor)).rejects.toThrow('audit boom');
		expect(
			(
				sqlite.prepare(`SELECT status FROM settlements WHERE id = 'stl_1'`).get() as {
					status: string;
				}
			).status
		).toBe('draft');
		expect(audits(sqlite)).toBe(0);
	});

	it('settlement pay: still approved, no journal', async () => {
		const { sqlite, db } = makeDb();
		seedMerchant(sqlite);
		seedSettlement(sqlite, 'approved');
		breakAudit(sqlite);
		await expect(paySettlement(db, 'stl_1', actor)).rejects.toThrow('audit boom');
		const row = sqlite
			.prepare(`SELECT status, journal_entry_id FROM settlements WHERE id = 'stl_1'`)
			.get() as { status: string; journal_entry_id: string | null };
		expect(row).toEqual({ status: 'approved', journal_entry_id: null });
		expect(count(sqlite, 'SELECT count(*) AS n FROM journal_entries')).toBe(0);
		expect(audits(sqlite)).toBe(0);
	});
});
