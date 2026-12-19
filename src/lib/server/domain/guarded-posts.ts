import type { Db } from '../db/index';
import { LedgerError } from './ledger';

/**
 * The one place where a money write is guarded inside SQL.
 *
 * D1 has no interactive transactions, so a check-then-write is a race: two requests both read
 * the same balance and both post. Each function here builds a single batch whose first statement
 * carries the guard in its WHERE, and whose later statements only fire if that statement matched.
 * Everything is typed; no other module writes raw SQL for money.
 */

export type GuardedPostResult = { posted: boolean; entryId: string; entryNo: string };

function client(db: Db): D1Database {
	const c = (db as unknown as { $client?: D1Database }).$client;
	if (!c) throw new LedgerError('قاعدة البيانات لا تدعم الترحيل المحمي', 'no_raw_client', 500);
	return c;
}

/** Custody a courier is holding, as the ledger derives it: debits minus credits on 1020. */
function custodySql(): string {
	return `(SELECT COALESCE(SUM(debit - credit), 0) FROM journal_lines
		WHERE account_code = '1020' AND party_id = ?)`;
}

/**
 * A courier hands cash over to their branch.
 * The entry is inserted only if the courier is holding at least `amount` at the moment the
 * statement runs, so a pair of concurrent handovers cannot spend the same custody twice.
 */
export async function postCourierHandover(
	db: Db,
	input: {
		entryId: string;
		description: string;
		courierId: string;
		branchId: string | null;
		postedBy: string;
		postedAt: number;
		amount: number;
		/** debit side: where the cash lands (branch cash 1010) */
		toAccount: string;
		/** credit side: the courier's custody (1020) */
		fromAccount: string;
	}
): Promise<GuardedPostResult> {
	const d1 = client(db);
	const guard = custodySql();
	// The number is allocated by the statement, not by the caller: two requests that both read the
	// table before either wrote would otherwise pick the same number and the loser would fail on
	// the number instead of on the guard.
	const entrySql = `INSERT INTO journal_entries
		(id, entry_no, description, ref_type, ref_id, branch_id, memo, posted_at, posted_by, created_at)
		SELECT ?, 'JE-' || printf('%06d', (SELECT COALESCE(MAX(CAST(SUBSTR(entry_no, 4) AS INTEGER)), 0) + 1 FROM journal_entries)), ?, 'courier_handover', ?, ?, '', ?, ?, ?
		WHERE ${guard} >= ?`;
	const lineSql = `INSERT INTO journal_lines
		(entry_id, account_code, debit, credit, memo, branch_id, party_type, party_id)
		SELECT ?, ?, ?, ?, '', ?, ?, ?
		WHERE EXISTS (SELECT 1 FROM journal_entries WHERE id = ?)`;

	const batch = [
		d1
			.prepare(entrySql)
			.bind(
				input.entryId,
				input.description,
				input.courierId,
				input.branchId,
				input.postedAt,
				input.postedBy,
				input.postedAt,
				input.courierId,
				input.amount
			),
		d1
			.prepare(lineSql)
			.bind(
				input.entryId,
				input.toAccount,
				input.amount,
				0,
				input.branchId,
				'courier',
				input.courierId,
				input.entryId
			),
		d1
			.prepare(lineSql)
			.bind(
				input.entryId,
				input.fromAccount,
				0,
				input.amount,
				input.branchId,
				'courier',
				input.courierId,
				input.entryId
			)
	];

	const results = await d1.batch(batch);
	const posted = Number((results[0] as { meta?: { changes?: number } })?.meta?.changes ?? 0) > 0;
	const row = posted
		? await d1
				.prepare('SELECT entry_no FROM journal_entries WHERE id = ?')
				.bind(input.entryId)
				.first<{ entry_no: string }>()
		: null;
	return { posted, entryId: input.entryId, entryNo: row?.entry_no ?? '' };
}
