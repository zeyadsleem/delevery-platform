import type { Db } from '../db/index';
import { LedgerError, validateJournalLines, type DraftLine } from './ledger';

/**
 * The one place where a money write is guarded inside SQL.
 *
 * D1 has no interactive transactions, so a check-then-write is a race: two requests both read
 * the same balance and both post. Each function here builds a single batch whose first statement
 * carries the guard in its WHERE, and whose later statements only fire if that statement matched.
 * Everything is typed; no other module writes raw SQL for money.
 *
 * Each function also takes the caller's audit statement (`auditStatement` in services/audit.ts)
 * and appends it to the same batch, guarded so it lands only when the movement does. The audit
 * row is therefore atomic with the money: if the audit insert fails, the batch rolls back and
 * the movement does not post. That is deliberate - an unrecorded money movement is worse than
 * a retryable failure - so no money caller may record its audit after the batch instead.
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
		/** audit row for this handover, written in the same batch (see header) */
		audit?: D1PreparedStatement;
		/** retry key: the entry lands at most once per courier+key, guarded in the INSERT */
		idempotencyKey?: string | null;
	}
): Promise<GuardedPostResult> {
	const d1 = client(db);
	const guard = custodySql();
	// The number is allocated by the statement, not by the caller: two requests that both read the
	// table before either wrote would otherwise pick the same number and the loser would fail on
	// the number instead of on the guard.
	const entrySql = `INSERT INTO journal_entries
		(id, entry_no, description, ref_type, ref_id, branch_id, memo, posted_at, posted_by, created_at, idempotency_key)
		SELECT ?, 'JE-' || printf('%06d', (SELECT COALESCE(MAX(CAST(SUBSTR(entry_no, 4) AS INTEGER)), 0) + 1 FROM journal_entries)), ?, 'courier_handover', ?, ?, '', ?, ?, ?, ?
		WHERE ${guard} >= ?
		  AND (? IS NULL OR NOT EXISTS (
			SELECT 1 FROM journal_entries
			WHERE ref_type = 'courier_handover' AND ref_id = ? AND idempotency_key = ?
		  ))`;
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
				input.idempotencyKey ?? null,
				input.courierId,
				input.amount,
				input.idempotencyKey ?? null,
				input.courierId,
				input.idempotencyKey ?? null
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
	if (input.audit) batch.push(input.audit);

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

/* ------------------------------------------------------------------ */
/* Shipment status transitions                                          */
/* ------------------------------------------------------------------ */

export type GuardedTransitionResult = { moved: boolean; entryNo: string };

/**
 * One status move, written whole: the status claim, the shipment event, the journal entry and its
 * lines when the move carries money, and the webhook outbox row.
 *
 * The claim is the first statement and carries the guard in its WHERE, so two requests that race
 * the same move cannot both win. Every later statement is guarded by `changes() > 0`, which is the
 * row count of the statement immediately before it on the same connection: the loser's claim
 * matches nothing, so its event, its journal and its outbox row are never written either. The
 * webhook is not fired from here at all; a dispatcher reads the outbox.
 */
export async function postShipmentTransition(
	db: Db,
	input: {
		shipmentId: string;
		from: string;
		to: string;
		at: number;
		/**
		 * The exact snapshot the caller priced/validated. Status alone is ABA-unsafe: a
		 * shipment can leave out_for_delivery, be reassigned, and return to the same status,
		 * and a stale request would then post money to the old courier. Version increments
		 * on every claim, so the stale snapshot can never match again.
		 */
		expected: {
			version: number;
			statusChangedAt: number;
			assignedCourierId: string | null;
		};
		set: {
			assignedCourierId?: string | null;
			pickedUpAt?: number;
			deliveredAt?: number;
			failureReason?: string | null;
			/** attempts = attempts + 1 inside SQL, never an absolute stale value */
			incrementAttempts?: boolean;
		};
		event: {
			id: string;
			/** scan retry key, unique per shipment; replay is detected on this event row */
			idempotencyKey?: string | null;
			payload?: Record<string, unknown> | null;
			type: string;
			actorId: string | null;
			actorName: string;
			actorRole: string;
			branchId: string | null;
			courierId: string | null;
			note: string;
		};
		journal?: {
			entryId: string;
			description: string;
			refType: string;
			refId: string;
			branchId: string | null;
			postedBy: string;
			lines: DraftLine[];
		};
		outbox: {
			id: string;
			eventType: string;
			shipmentCode: string;
			payload: Record<string, unknown>;
		};
		/** audit row for this move, written in the same batch (see header) */
		audit?: D1PreparedStatement;
	}
): Promise<GuardedTransitionResult> {
	const d1 = client(db);
	if (input.journal) validateJournalLines(input.journal.lines);

	// The extra columns are a closed, typed set: no caller-supplied column name reaches the SQL.
	const extras: string[] = [];
	const extraValues: (string | number | null)[] = [];
	const set = input.set;
	if (set.assignedCourierId !== undefined) {
		extras.push('assigned_courier_id = ?');
		extraValues.push(set.assignedCourierId);
	}
	if (set.pickedUpAt !== undefined) {
		extras.push('picked_up_at = ?');
		extraValues.push(set.pickedUpAt);
	}
	if (set.deliveredAt !== undefined) {
		extras.push('delivered_at = ?');
		extraValues.push(set.deliveredAt);
	}
	if (set.failureReason !== undefined) {
		extras.push('failure_reason = ?');
		extraValues.push(set.failureReason);
	}
	if (set.incrementAttempts) {
		extras.push('attempts = attempts + 1');
	}

	const claimSql = `UPDATE shipments
		SET status = ?, status_changed_at = ?, updated_at = ?, version = version + 1${extras.length ? ', ' + extras.join(', ') : ''}
		WHERE id = ? AND status = ? AND version = ? AND status_changed_at = ?
		  AND assigned_courier_id IS ?`;

	const eventSql = `INSERT INTO shipment_events
		(id, shipment_id, type, from_status, to_status, actor_id, actor_name, actor_role,
		 branch_id, courier_id, note, payload, idempotency_key, created_at)
		SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
		WHERE changes() > 0`;

	const statements = [
		d1
			.prepare(claimSql)
			.bind(
				input.to,
				input.at,
				input.at,
				...extraValues,
				input.shipmentId,
				input.from,
				input.expected.version,
				input.expected.statusChangedAt,
				input.expected.assignedCourierId
			),
		d1
			.prepare(eventSql)
			.bind(
				input.event.id,
				input.shipmentId,
				input.event.type,
				input.from,
				input.to,
				input.event.actorId,
				input.event.actorName,
				input.event.actorRole,
				input.event.branchId,
				input.event.courierId,
				input.event.note,
				input.event.payload ? JSON.stringify(input.event.payload) : null,
				input.event.idempotencyKey ?? null,
				input.at
			)
	];

	if (input.journal) {
		const j = input.journal;
		statements.push(
			d1
				.prepare(
					`INSERT INTO journal_entries
					(id, entry_no, description, ref_type, ref_id, branch_id, memo, posted_at, posted_by, created_at)
					SELECT ?, 'JE-' || printf('%06d', (SELECT COALESCE(MAX(CAST(SUBSTR(entry_no, 4) AS INTEGER)), 0) + 1 FROM journal_entries)), ?, ?, ?, ?, '', ?, ?, ?
					WHERE changes() > 0`
				)
				.bind(
					j.entryId,
					j.description,
					j.refType,
					j.refId,
					j.branchId,
					input.at,
					j.postedBy,
					input.at
				)
		);
		for (const line of j.lines) {
			statements.push(
				d1
					.prepare(
						`INSERT INTO journal_lines
						(entry_id, account_code, debit, credit, memo, branch_id, party_type, party_id)
						SELECT ?, ?, ?, ?, ?, ?, ?, ?
						WHERE changes() > 0`
					)
					.bind(
						j.entryId,
						line.accountCode,
						line.debit,
						line.credit,
						line.memo ?? '',
						line.branchId ?? j.branchId,
						line.partyType ?? null,
						line.partyId ?? null
					)
			);
		}
	}

	statements.push(
		d1
			.prepare(
				`INSERT INTO webhook_outbox
				(id, event_type, shipment_code, payload, state, attempts, next_attempt_at, last_response_code, last_error, created_at, updated_at)
				SELECT ?, ?, ?, ?, 'pending', 0, ?, NULL, '', ?, ?
				WHERE changes() > 0`
			)
			.bind(
				input.outbox.id,
				input.outbox.eventType,
				input.outbox.shipmentCode,
				JSON.stringify(input.outbox.payload),
				input.at,
				input.at,
				input.at
			)
	);
	if (input.audit) statements.push(input.audit);

	const results = await d1.batch(statements);
	const moved = Number((results[0] as { meta?: { changes?: number } })?.meta?.changes ?? 0) > 0;
	const entryNo =
		moved && input.journal
			? ((
					await d1
						.prepare('SELECT entry_no FROM journal_entries WHERE id = ?')
						.bind(input.journal.entryId)
						.first<{ entry_no: string }>()
				)?.entry_no ?? '')
			: '';
	if (moved && input.journal && !entryNo) {
		throw new LedgerError('لم يُقرأ رقم القيد بعد كتابته', 'entry_no_unreadable', 500);
	}
	return { moved, entryNo };
}

/* ------------------------------------------------------------------ */
/* Reversals                                                            */
/* ------------------------------------------------------------------ */

export type GuardedReversalResult = { entryId: string; entryNo: string };

/**
 * A wrong posting is corrected by an offsetting entry that points at the original. Nothing is
 * edited and nothing is voided, so the original keeps saying what was posted and the reversal says
 * what was posted to fix it.
 *
 * The guard is inside the INSERT: the reversal lands only if the original exists, is not itself a
 * reversal, and has not already been reversed. That last clause is what stops a loop - a reversal
 * cannot be reversed into its own original, and an original cannot be reversed twice. A unique
 * index on the link is the second net if the guard is ever loosened.
 */
export async function postReversal(
	db: Db,
	input: {
		originalEntryId: string;
		entryId: string;
		description: string;
		postedBy: string;
		postedAt: number;
		/** audit row for this reversal, written in the same batch (see header) */
		audit?: D1PreparedStatement;
	}
): Promise<GuardedReversalResult> {
	const d1 = client(db);
	const original = await d1
		.prepare('SELECT id, entry_no, reverses_entry_id, branch_id FROM journal_entries WHERE id = ?')
		.bind(input.originalEntryId)
		.first<{
			id: string;
			entry_no: string;
			reverses_entry_id: string | null;
			branch_id: string | null;
		}>();
	if (!original) {
		throw new LedgerError('القيد الأصلي غير موجود', 'original_missing', 404);
	}
	if (original.reverses_entry_id) {
		// A reversal of a reversal would undo the correction and leave two entries disagreeing about
		// what is true. Correct a correction by posting the right entry, not by undoing the fix.
		throw new LedgerError('لا يمكن عكس قيد عكسي', 'reversal_of_reversal', 422);
	}
	const lineRows = await d1
		.prepare(
			`SELECT account_code, debit, credit, memo, branch_id, party_type, party_id
			 FROM journal_lines WHERE entry_id = ? ORDER BY id`
		)
		.bind(input.originalEntryId)
		.all<{
			account_code: string;
			debit: number;
			credit: number;
			memo: string;
			branch_id: string | null;
			party_type: string | null;
			party_id: string | null;
		}>();
	const lines = lineRows.results ?? [];
	if (!lines.length) {
		throw new LedgerError('القيد الأصلي بلا سطور', 'original_empty', 422);
	}

	const entrySql = `INSERT INTO journal_entries
		(id, entry_no, description, ref_type, ref_id, reverses_entry_id, branch_id, memo, posted_at, posted_by, created_at)
		SELECT ?, 'JE-' || printf('%06d', (SELECT COALESCE(MAX(CAST(SUBSTR(entry_no, 4) AS INTEGER)), 0) + 1 FROM journal_entries)),
			?, 'reversal', ?, ?, ?, '', ?, ?, ?
		WHERE EXISTS (
			SELECT 1 FROM journal_entries o
			WHERE o.id = ?
				AND o.reverses_entry_id IS NULL
				AND NOT EXISTS (SELECT 1 FROM journal_entries r WHERE r.reverses_entry_id = o.id)
		)`;
	const lineSql = `INSERT INTO journal_lines
		(entry_id, account_code, debit, credit, memo, branch_id, party_type, party_id)
		SELECT ?, ?, ?, ?, ?, ?, ?, ?
		WHERE changes() > 0`;

	const statements = [
		d1
			.prepare(entrySql)
			.bind(
				input.entryId,
				input.description,
				input.originalEntryId,
				input.originalEntryId,
				original.branch_id,
				input.postedAt,
				input.postedBy,
				input.postedAt,
				input.originalEntryId
			),
		...lines.map((line) =>
			d1.prepare(lineSql).bind(
				input.entryId,
				line.account_code,
				line.credit, // mirrored: what was debited is credited
				line.debit,
				line.memo,
				line.branch_id,
				line.party_type,
				line.party_id
			)
		)
	];
	if (input.audit) statements.push(input.audit);

	const results = await d1.batch(statements);
	const reversed = Number((results[0] as { meta?: { changes?: number } })?.meta?.changes ?? 0) > 0;
	if (!reversed) {
		// The guard refused: either another correction landed first, or this entry is a correction
		// itself. Both mean "this one does not go", and the caller has to hear that rather than get
		// a silent no-op it might report as success.
		throw new LedgerError('هذا القيد معكوس بالفعل أو أنه قيد عكسي', 'already_reversed', 409);
	}
	const written = await d1
		.prepare('SELECT entry_no FROM journal_entries WHERE id = ?')
		.bind(input.entryId)
		.first<{ entry_no: string }>();
	if (!written?.entry_no) {
		throw new LedgerError('لم يُقرأ رقم القيد العكسي بعد ترحيله', 'entry_no_unreadable', 500);
	}
	return { entryId: input.entryId, entryNo: written.entry_no };
}
