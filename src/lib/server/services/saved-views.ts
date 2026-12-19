import { asc, eq } from 'drizzle-orm';
import type { Db } from '../db/index';
import { savedViews } from '../db/schema';
import { randomId } from '../domain/ids';
import { recordAudit } from './audit';
import { ServiceError, type Actor } from './types';

export type SavedView = { id: string; name: string; query: string; createdBy: string; createdAt: number };

/**
 * Saved views are named query strings, not stored result sets: what is saved is the filter, so a
 * view opened tomorrow shows tomorrow's shipments under the same filter rather than a stale page.
 */
export async function listSavedViews(db: Db): Promise<SavedView[]> {
	const rows = await db
		.select({
			id: savedViews.id,
			name: savedViews.name,
			query: savedViews.query,
			createdBy: savedViews.createdBy,
			createdAt: savedViews.createdAt
		})
		.from(savedViews)
		.orderBy(asc(savedViews.createdAt));
	return rows;
}

export async function saveView(
	db: Db,
	input: { name: string; query: string; actor: Actor }
): Promise<{ id: string }> {
	const name = input.name.trim();
	if (name.length < 2) throw new ServiceError('اسم العرض مطلوب', 'validation_error', 422);
	if (name.length > 40) throw new ServiceError('اسم العرض طويل', 'validation_error', 422);
	const [existing] = await db
		.select({ id: savedViews.id })
		.from(savedViews)
		.where(eq(savedViews.name, name))
		.limit(1);
	if (existing) throw new ServiceError('يوجد عرض بهذا الاسم', 'duplicate_name', 409);

	const id = randomId('sv', 10);
	await db.insert(savedViews).values({
		id,
		name,
		query: input.query.startsWith('?') ? input.query : input.query ? `?${input.query}` : '',
		createdBy: input.actor.name,
		createdAt: Date.now()
	});
	await recordAudit(db, {
		category: 'system',
		title: `حفظ عرض «${name}»`,
		pill: 'change',
		actor: input.actor,
		note: input.query || 'بلا تصفية',
		after: { view: name, query: input.query }
	});
	return { id };
}

export async function deleteView(db: Db, input: { id: string; actor: Actor }): Promise<void> {
	const [row] = await db
		.select({ name: savedViews.name })
		.from(savedViews)
		.where(eq(savedViews.id, input.id))
		.limit(1);
	if (!row) throw new ServiceError('العرض غير موجود', 'not_found', 404);
	await db.delete(savedViews).where(eq(savedViews.id, input.id));
	await recordAudit(db, {
		category: 'system',
		title: `حذف عرض «${row.name}»`,
		pill: 'change',
		actor: input.actor,
		note: row.name
	});
}
