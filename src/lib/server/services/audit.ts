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

export async function recordAudit(db: Db, input: AuditInput): Promise<string> {
	const now = Date.now();
	const year = baghdadParts(now).year;
	const id = randomId('aud', 10);
	const client = (db as unknown as { $client?: D1Database }).$client;
	if (!client) throw new Error('recordAudit needs the raw D1 client to allocate the event code');
	// The code is allocated by the statement, not by a read before it. A count-then-insert let two
	// audits landing together pick the same EVT number, and the unique index on event_code turned
	// an ordinary action into a 500. The max is taken inside the year it belongs to, so January
	// starts at 0001 again instead of continuing the previous year's count.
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
				?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?`
		)
		.bind(
			id,
			String(year),
			String(year),
			input.category,
			input.title,
			input.pill,
			input.actor.name,
			input.actor.role,
			input.actor.id ?? null,
			input.note ?? '',
			input.actor.device ?? '',
			input.actor.ip ?? '',
			input.before === undefined ? null : JSON.stringify(input.before),
			input.after === undefined ? null : JSON.stringify(input.after),
			input.meta ? JSON.stringify(input.meta) : null,
			now
		);
	await statement.run();
	return id;
}
