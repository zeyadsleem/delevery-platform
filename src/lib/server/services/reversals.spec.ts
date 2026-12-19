import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { DDL_STATEMENTS } from '../db/ddl';
import { getDb, type Db } from '../db/index';
import { reverseJournalEntry } from './reversals';
import type { Actor } from './types';

/**
 * The screen's reversal path, end to end at the service layer: role guard, a written reason, the
 * guarded posting, and the audit row. The guard inside the INSERT is proven in reversal.spec.ts;
 * what is proven here is that the action a button calls cannot skip the checks around it, and
 * that reversing a reversal is refused before anything is written.
 */
function makeDb(): { sqlite: DatabaseSync; db: Db } {
	const sqlite = new DatabaseSync(':memory:');
	for (const statement of DDL_STATEMENTS) sqlite.exec(statement);
	sqlite.exec(`
		INSERT INTO journal_entries (id, entry_no, description, ref_type, ref_id, branch_id, memo, posted_at, posted_by, created_at)
		VALUES ('je_original', 'JE-000001', 'تسليم شحنة', 'shipment_delivery', 'sh_1', 'br_1', '', 1000, 'موزع', 1000);
		INSERT INTO journal_lines (entry_id, account_code, debit, credit, memo, branch_id, party_type, party_id)
		VALUES ('je_original', '1020', 5000, 0, '', 'br_1', 'courier', 'cr_1'),
		       ('je_original', '4010', 0, 5000, '', 'br_1', null, null);
	`);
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

const staff: Actor = {
	id: 'u_1',
	name: 'مدير',
	role: 'dispatcher',
	device: 'test',
	ip: '127.0.0.1'
};
const merchant: Actor = {
	id: 'u_2',
	name: 'تاجر',
	role: 'merchant',
	device: 'test',
	ip: '127.0.0.1'
};

const count = (sqlite: DatabaseSync, sql: string) =>
	Number((sqlite.prepare(sql).get() as { n: number } | undefined)?.n ?? -1);

describe('reversing an entry from the money screen', () => {
	it('posts the offsetting entry, names it, and writes the audit row', async () => {
		const { sqlite, db } = makeDb();
		const result = await reverseJournalEntry(
			db,
			{ entryId: 'je_original', reason: 'رحل على مندوب خطأ' },
			staff
		);
		expect(result.originalEntryNo).toBe('JE-000001');
		expect(result.entryNo).toBe('JE-000002');

		const reversal = sqlite
			.prepare('SELECT description, reverses_entry_id, posted_by FROM journal_entries WHERE id = ?')
			.get(result.entryId) as { description: string; reverses_entry_id: string; posted_by: string };
		expect(reversal.reverses_entry_id).toBe('je_original');
		expect(reversal.description).toContain('JE-000001');
		expect(reversal.description).toContain('رحل على مندوب خطأ');
		expect(reversal.posted_by).toBe('مدير');

		const audit = sqlite
			.prepare("SELECT title, note, actor_name FROM audit_events WHERE category = 'money'")
			.get() as { title: string; note: string; actor_name: string };
		expect(audit.title).toContain('JE-000001');
		expect(audit.title).toContain('JE-000002');
		expect(audit.note).toBe('رحل على مندوب خطأ');
		expect(audit.actor_name).toBe('مدير');
	});

	it('refuses a non-staff actor and an empty reason before writing anything', async () => {
		const { sqlite, db } = makeDb();
		await expect(
			reverseJournalEntry(db, { entryId: 'je_original', reason: 'سبب واضح' }, merchant)
		).rejects.toMatchObject({ code: 'forbidden', status: 403 });
		await expect(
			reverseJournalEntry(db, { entryId: 'je_original', reason: '  ' }, staff)
		).rejects.toMatchObject({ code: 'validation_error', status: 422 });
		expect(count(sqlite, 'SELECT count(*) AS n FROM journal_entries')).toBe(1);
		expect(count(sqlite, 'SELECT count(*) AS n FROM audit_events')).toBe(0);
	});

	it('refuses to reverse a reversal, and refuses a second reversal of the original', async () => {
		const { sqlite, db } = makeDb();
		const first = await reverseJournalEntry(
			db,
			{ entryId: 'je_original', reason: 'تصحيح أول' },
			staff
		);
		await expect(
			reverseJournalEntry(db, { entryId: first.entryId, reason: 'عكس العكس' }, staff)
		).rejects.toMatchObject({ code: 'reversal_of_reversal', status: 422 });
		await expect(
			reverseJournalEntry(db, { entryId: 'je_original', reason: 'تصحيح ثان' }, staff)
		).rejects.toMatchObject({ code: 'already_reversed', status: 409 });
		expect(count(sqlite, 'SELECT count(*) AS n FROM journal_entries')).toBe(2);
		expect(
			count(sqlite, "SELECT count(*) AS n FROM journal_entries WHERE ref_type = 'reversal'")
		).toBe(1);
	});
});
