import { sql } from 'drizzle-orm';
import type { Db } from '../db/index';
import { auditEvents } from '../db/schema';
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
	const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(auditEvents);
	const year = baghdadParts(Date.now()).year;
	const seq = Number(n) + 1;
	const id = randomId('aud', 10);
	await db.insert(auditEvents).values({
		id,
		eventCode: `EVT-${year}-${String(seq).padStart(4, '0')}`,
		category: input.category,
		title: input.title,
		pill: input.pill,
		actorName: input.actor.name,
		actorRole: input.actor.role,
		actorId: input.actor.id ?? null,
		note: input.note ?? '',
		device: input.actor.device ?? '',
		ip: input.actor.ip ?? '',
		beforeJson: input.before === undefined ? null : JSON.stringify(input.before),
		afterJson: input.after === undefined ? null : JSON.stringify(input.after),
		meta: input.meta ?? null,
		createdAt: Date.now()
	});
	return id;
}
