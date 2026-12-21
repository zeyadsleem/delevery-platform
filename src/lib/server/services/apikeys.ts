import { eq } from 'drizzle-orm';
import type { Db } from '../db/index';
import { apiKeys } from '../db/schema';
import { generateApiKey, randomId, sha256Hex } from '../domain/ids';
import { recordAudit } from './audit';
import { ServiceError, type Actor } from './types';

export type ApiKeyRow = typeof apiKeys.$inferSelect;

export const API_SCOPES = [
	'orders:write',
	'shipments:read',
	'shipments:write',
	'quotes:read',
	'notifications:write',
	'webhooks:read',
	'courier:position'
] as const;

export const SCOPE_LABELS: Record<string, string> = {
	'orders:write': 'إنشاء الطلبات',
	'shipments:read': 'قراءة الشحنات',
	'shipments:write': 'تحديث حالات الشحنات',
	'quotes:read': 'حساب الأسعار',
	'notifications:write': 'إعادة إرسال الإشعارات',
	'webhooks:read': 'قراءة سجل الويبهوك',
	'courier:position': 'تحديث موقع المندوب'
};

export async function createApiKey(
	db: Db,
	input: { name: string; scopes: string[] },
	actor: Actor
): Promise<{ row: ApiKeyRow; key: string }> {
	const name = input.name.trim();
	if (name.length < 2) throw new ServiceError('اسم المفتاح مطلوب', 'validation_error', 422);
	const scopes = [...new Set(input.scopes)].filter((s) =>
		(API_SCOPES as readonly string[]).includes(s)
	);
	if (!scopes.length) throw new ServiceError('اختر صلاحية واحدة على الأقل', 'validation_error', 422);
	const { key, prefix } = generateApiKey();
	const row: ApiKeyRow = {
		id: randomId('key', 8),
		name,
		prefix,
		keyHash: await sha256Hex(key),
		scopes,
		status: 'active',
		createdAt: Date.now(),
		lastUsedAt: null,
		revokedAt: null,
		createdBy: actor.name
	};
	await db.insert(apiKeys).values(row);
	await recordAudit(db, {
		category: 'system',
		title: `إضافة مفتاح API — ${name}`,
		pill: 'sensitive',
		actor,
		note: `الصلاحيات: ${scopes.join(', ')}`
	});
	return { row, key };
}

export async function revokeApiKey(db: Db, id: string, actor: Actor): Promise<ApiKeyRow> {
	const [row] = await db.select().from(apiKeys).where(eq(apiKeys.id, id)).limit(1);
	if (!row) throw new ServiceError('المفتاح غير موجود', 'not_found', 404);
	if (row.status === 'revoked') return row;
	const revokedAt = Date.now();
	await db.update(apiKeys).set({ status: 'revoked', revokedAt }).where(eq(apiKeys.id, id));
	await recordAudit(db, {
		category: 'system',
		title: `إبطال مفتاح API — ${row.name}`,
		pill: 'sensitive',
		actor,
		note: `إبطال المفتاح ${row.prefix}`
	});
	return { ...row, status: 'revoked', revokedAt };
}

export type VerifiedKey =
	| { key: ApiKeyRow; missingScope?: undefined }
	| { key: null; missingScope?: undefined };

/** Verifies a Bearer token and returns the key row when active. */
export async function verifyApiKey(db: Db, token: string): Promise<ApiKeyRow | null> {
	if (!token.startsWith('bgd_live_')) return null;
	const hash = await sha256Hex(token);
	const [row] = await db.select().from(apiKeys).where(eq(apiKeys.keyHash, hash)).limit(1);
	if (!row || row.status !== 'active') return null;
	await db.update(apiKeys).set({ lastUsedAt: Date.now() }).where(eq(apiKeys.id, row.id));
	return row;
}

export function keyHasScope(key: ApiKeyRow, scope: string): boolean {
	return (key.scopes ?? []).includes(scope);
}
