import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { DDL_STATEMENTS } from '../db/ddl';
import { postReversal } from './guarded-posts';
import type { Db } from '../db/index';

/**
 * A correction is an offsetting entry that points at the original. The original is never edited and
 * never voided, so what was posted stays posted and what fixed it sits beside it.
 *
 * The guard is inside the INSERT, so two corrections fired together cannot both land, and a
 * reversal cannot be reversed into a loop. The shim runs each batch to completion in turn, so what
 * this proves is the SQL - the guard, the mirroring and the link - not D1's overlap.
 */
function makeD1() {
	const db = new DatabaseSync(':memory:');
	for (const statement of DDL_STATEMENTS) db.exec(statement);
	db.exec(`
		INSERT INTO journal_entries (id, entry_no, description, ref_type, ref_id, branch_id, memo, posted_at, posted_by, created_at)
		VALUES ('je_original', 'JE-000001', 'تسليم شحنة', 'shipment_delivery', 'sh_1', 'br_krd', '', 1000, 'موزع', 1000);
		INSERT INTO journal_lines (entry_id, account_code, debit, credit, memo, branch_id, party_type, party_id)
		VALUES ('je_original', '1020', 5000, 0, '', 'br_krd', 'courier', 'cr_1'),
		       ('je_original', '4010', 0, 5000, '', 'br_krd', null, null);
	`);
	const client = {
		prepare: (sql: string) => ({
			// The shim copies D1's promise-returning shape; node:sqlite is synchronous underneath.
			bind: (...params: unknown[]) => ({
				// oxlint-disable-next-line typescript/require-await
				run: async () => db.prepare(sql).run(...(params as never[])),
				// oxlint-disable-next-line typescript/require-await
				first: async () => db.prepare(sql).get(...(params as never[])),
				// oxlint-disable-next-line typescript/require-await
				all: async () => ({ results: db.prepare(sql).all(...(params as never[])) })
			})
		}),
		// oxlint-disable-next-line typescript/require-await
		batch: async (statements: { sql: string; params: unknown[] }[]) => {
			db.exec('BEGIN');
			try {
				const results = statements.map((s) => {
					const info = db.prepare(s.sql).run(...(s.params as never[]));
					return { results: [], meta: { changes: Number(info.changes) } };
				});
				db.exec('COMMIT');
				return results;
			} catch (error) {
				db.exec('ROLLBACK');
				throw error;
			}
		}
	};
	// the batch needs the SQL and the bound parameters back out of each prepared statement
	const handle = {
		$client: {
			prepare: (sql: string) => ({
				bind: (...params: unknown[]) => ({
					__sql: sql,
					__params: params,
					...client.prepare(sql).bind(...params)
				})
			}),
			batch: async (statements: { __sql: string; __params: unknown[] }[]) =>
				client.batch(statements.map((s) => ({ sql: s.__sql, params: s.__params })))
		}
	} as unknown as Db;
	return { db, handle };
}

const reversal = (id: string) => ({
	originalEntryId: 'je_original',
	entryId: id,
	description: 'عكس قيد التسليم',
	postedBy: 'مدير',
	postedAt: 2000
});

const count = (db: DatabaseSync, sql: string) =>
	Number((db.prepare(sql).get() as { n: number } | undefined)?.n ?? -1);

describe('reversing a posted entry', () => {
	it('writes an offsetting entry that points at the original and mirrors its lines', async () => {
		const { db, handle } = makeD1();
		const result = await postReversal(handle, reversal('je_rev_1'));
		expect(result.entryNo).toMatch(/^JE-000002$/);

		const link = db
			.prepare(
				`SELECT ref_type, ref_id, reverses_entry_id FROM journal_entries WHERE id = 'je_rev_1'`
			)
			.get() as { ref_type: string; ref_id: string; reverses_entry_id: string };
		expect(link).toEqual({
			ref_type: 'reversal',
			ref_id: 'je_original',
			reverses_entry_id: 'je_original'
		});

		const lines = db
			.prepare(
				`SELECT account_code, debit, credit FROM journal_lines WHERE entry_id = 'je_rev_1' ORDER BY id`
			)
			.all() as { account_code: string; debit: number; credit: number }[];
		expect(lines).toEqual([
			{ account_code: '1020', debit: 0, credit: 5000 },
			{ account_code: '4010', debit: 5000, credit: 0 }
		]);
		// the original is untouched: nothing was edited or voided
		const original = db
			.prepare(`SELECT description FROM journal_entries WHERE id = 'je_original'`)
			.get() as { description: string };
		expect(original.description).toBe('تسليم شحنة');
	});

	it('lets only one of two concurrent reversals of the same entry land', async () => {
		const { db, handle } = makeD1();
		const settled = await Promise.allSettled([
			postReversal(handle, reversal('je_rev_a')),
			postReversal(handle, reversal('je_rev_b'))
		]);
		expect(settled.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		const lost = settled.find((r) => r.status === 'rejected') as PromiseRejectedResult;
		expect(lost.reason).toMatchObject({ code: 'already_reversed', status: 409 });
		expect(count(db, `SELECT count(*) AS n FROM journal_entries WHERE ref_type = 'reversal'`)).toBe(
			1
		);
		expect(
			count(db, `SELECT count(*) AS n FROM journal_lines WHERE entry_id LIKE 'je_rev_%'`)
		).toBe(2);
	});

	it('refuses to reverse a reversal, so a correction cannot become a loop', async () => {
		const { db, handle } = makeD1();
		await postReversal(handle, reversal('je_rev_1'));
		await expect(
			postReversal(handle, {
				originalEntryId: 'je_rev_1',
				entryId: 'je_rev_2',
				description: 'عكس العكس',
				postedBy: 'مدير',
				postedAt: 3000
			})
		).rejects.toMatchObject({ code: 'reversal_of_reversal' });
		expect(count(db, `SELECT count(*) AS n FROM journal_entries`)).toBe(2);
	});
});
