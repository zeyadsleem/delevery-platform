import type { Db } from '../db/index';
import { baghdadParts } from '#lib/domain/clock.ts';
import { randomId } from '../domain/ids';
import type { Actor } from './types';

export type AuditCategory = 'shipment' | 'money' | 'system' | 'login';
export type AuditPill = 'success' | 'info' | 'change' | 'sensitive' | 'failed';

export type AuditInput = {
	category: AuditCategory;
	title: string;
	pill: AuditPill;
	actor: Actor;
	note?: string;
	before?: unknown;
	after?: unknown;
	meta?: Record<string, unknown>;
};

/**
 * A field whose value is only known inside the batch that writes it - an entry number or a
 * settlement code allocated by an earlier statement of the same batch. The expression is
 * evaluated by SQLite when the audit statement runs, so the audit row can name a number that
 * did not exist when the batch was built. `params` bind to the `?` placeholders in `sql`, in
 * order; keep the expression a fixed string with bound values, never interpolated input.
 */
export type AuditSqlField = { sql: string; params?: unknown[] };

export type AuditStatementOptions = {
	/**
	 * Boolean SQL deciding whether the audit row lands, evaluated when the statement runs -
	 * e.g. `EXISTS (SELECT 1 FROM journal_entries WHERE id = ?)` for the entry this batch
	 * writes, or `changes() > 0` directly after the claim it records. The loser of a guarded
	 * money race writes no movement, and this is what keeps it from writing an audit row for a
	 * movement that never happened either. `guardParams` bind to its `?` placeholders.
	 */
	guard?: string;
	guardParams?: unknown[];
	/** Fields computed in-statement instead of bound from `input` (see AuditSqlField). */
	sqlFields?: Partial<Record<'title' | 'note' | 'before' | 'after' | 'meta', AuditSqlField>>;
	now?: number;
};

/**
 * The audit INSERT as a statement a caller can put inside its own batch.
 *
 * Money paths must use this, not `recordAudit` after the fact: the audit statement rides in
 * the same D1 batch as the movement it records, so the two land together or not at all.
 * That is a deliberate product decision, not an accident of the batch: if the audit insert
 * fails, the whole batch rolls back and the movement does not post. An unrecorded money
 * movement - cash moved with no row saying who moved it - is worse than a retryable
 * failure the operator can simply repeat.
 *
 * The event code is allocated by the statement, not by a read before it. A count-then-insert
 * let two audits landing together pick the same EVT number, and the unique index on
 * event_code turned an ordinary action into a 500. The max is taken inside the year it
 * belongs to, so January starts at 0001 again instead of continuing the previous year's count.
 */
export function auditStatement(
	db: Db,
	input: AuditInput,
	options: AuditStatementOptions = {}
): { id: string; statement: D1PreparedStatement } {
	const now = options.now ?? Date.now();
	const year = baghdadParts(now).year;
	const id = randomId('aud', 10);
	const client = (db as unknown as { $client?: D1Database }).$client;
	if (!client) throw new Error('recordAudit needs the raw D1 client to allocate the event code');

	const field = (
		name: 'title' | 'note' | 'before' | 'after' | 'meta',
		value: unknown
	): AuditSqlField => options.sqlFields?.[name] ?? { sql: '?', params: [value] };
	const title = field('title', input.title);
	const note = field('note', input.note ?? '');
	const before = field('before', input.before === undefined ? null : JSON.stringify(input.before));
	const after = field('after', input.after === undefined ? null : JSON.stringify(input.after));
	const meta = field('meta', input.meta ? JSON.stringify(input.meta) : null);

	// 16 bound values plus whatever the sqlFields/guard carry - far under D1's 100-parameter
	// cap, and the fields are fixed-shape, so this statement never needs chunking.
	const statement = client
		.prepare(
			`INSERT INTO audit_events
				(id, event_code, category, title, pill, actor_name, actor_role, actor_id, note, device, ip,
				 before_json, after_json, meta, created_at)
			 SELECT ?,
				'EVT-' || ? || '-' || printf('%04d', (
					SELECT COALESCE(MAX(CAST(SUBSTR(event_code, 10) AS INTEGER)), 0) + 1
					FROM audit_events WHERE event_code LIKE 'EVT-' || ? || '-%'
				)),
				?, ${title.sql}, ?, ?, ?, ?, ${note.sql}, ?, ?, ${before.sql}, ${after.sql}, ${meta.sql}, ?${
					options.guard ? `\n			 WHERE ${options.guard}` : ''
				}`
		)
		.bind(
			id,
			String(year),
			String(year),
			input.category,
			...(title.params ?? []),
			input.pill,
			input.actor.name,
			input.actor.role,
			input.actor.id ?? null,
			...(note.params ?? []),
			input.actor.device ?? '',
			input.actor.ip ?? '',
			...(before.params ?? []),
			...(after.params ?? []),
			...(meta.params ?? []),
			now,
			...(options.guardParams ?? [])
		);
	return { id, statement };
}

/**
 * Audit on its own, after the fact. For non-money actions only: a money movement recorded
 * this way can land with no audit row if this insert fails, which is exactly the hole
 * `auditStatement` inside the money batch closes.
 */
export async function recordAudit(db: Db, input: AuditInput): Promise<string> {
	const { id, statement } = auditStatement(db, input);
	await statement.run();
	return id;
}
