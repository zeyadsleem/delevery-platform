import { desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/index';
import { webhookDeliveries, webhookEndpoints } from '../db/schema';
import { generateSecret, randomId } from '../domain/ids';
import { recordAudit } from './audit';
import { postWebhook } from './webhook-send';
import { ServiceError, type Actor } from './types';

export type WebhookEndpoint = typeof webhookEndpoints.$inferSelect;
export type WebhookDelivery = typeof webhookDeliveries.$inferSelect;

export const WEBHOOK_EVENTS = [
	'order.created',
	'shipment.delivered',
	'shipment.failed',
	'shipment.returned',
	'settlement.paid'
] as const;

export const WEBHOOK_EVENT_LABELS: Record<string, string> = {
	'order.created': 'إنشاء طلب',
	'shipment.delivered': 'تم التسليم',
	'shipment.failed': 'تعذر التسليم',
	'shipment.returned': 'مرتجعة',
	'settlement.paid': 'دفع تسوية',
	'webhook.test': 'اختبار الاتصال'
};

async function nextDeliveryCode(db: Db): Promise<string> {
	const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(webhookDeliveries);
	return `DLV-${String(4100 + Number(n) + 1).padStart(5, '0')}`;
}

/** Send one test event to one endpoint and record what its server actually answered. */
export async function sendTestWebhook(
	db: Db,
	endpointId: string,
	actor: Actor
): Promise<WebhookDelivery> {
	const [ep] = await db
		.select()
		.from(webhookEndpoints)
		.where(eq(webhookEndpoints.id, endpointId))
		.limit(1);
	if (!ep) throw new ServiceError('الويبهوك غير موجود', 'not_found', 404);
	const now = Date.now();
	const payload = { event: 'webhook.test', at: new Date(now).toISOString() };
	const result = await postWebhook(ep.url, ep.secret, payload, { now });
	const row: WebhookDelivery = {
		id: randomId('dlv', 10),
		deliveryId: await nextDeliveryCode(db),
		endpointId: ep.id,
		eventType: 'webhook.test',
		shipmentCode: '',
		payload,
		status: result.ok ? 'success' : 'failed',
		responseCode: result.responseCode,
		durationMs: result.durationMs,
		note: result.note,
		attempt: 1,
		createdAt: now
	};
	await db.insert(webhookDeliveries).values(row);
	await db.update(webhookEndpoints).set({ lastDeliveryAt: now }).where(eq(webhookEndpoints.id, ep.id));
	await recordAudit(db, {
		category: 'system',
		title: `اختبار ويبهوك — ${ep.name}`,
		pill: result.ok ? 'success' : 'failed',
		actor,
		note: `استجابة ${result.responseCode || 'بلا استجابة'} من ${ep.url}`
	});
	return row;
}

export async function createWebhookEndpoint(
	db: Db,
	input: { name: string; url: string; events: string[] },
	actor: Actor
): Promise<WebhookEndpoint> {
	const name = input.name.trim();
	const url = input.url.trim();
	if (name.length < 2) throw new ServiceError('اسم الويبهوك مطلوب', 'validation_error', 422);
	if (!/^https:\/\/.+/i.test(url)) {
		throw new ServiceError('رابط الويبهوك يجب أن يبدأ بـ https://', 'validation_error', 422);
	}
	const events = [...new Set(input.events)].filter((e) =>
		(WEBHOOK_EVENTS as readonly string[]).includes(e)
	);
	if (!events.length) throw new ServiceError('اختر حدثا واحدا على الأقل', 'validation_error', 422);
	const row: WebhookEndpoint = {
		id: randomId('wh', 8),
		name,
		url,
		secret: `whsec_${generateSecret(12)}`,
		events,
		status: 'active',
		createdAt: Date.now(),
		lastDeliveryAt: null
	};
	await db.insert(webhookEndpoints).values(row);
	await recordAudit(db, {
		category: 'system',
		title: `إضافة ويبهوك — ${name}`,
		pill: 'sensitive',
		actor,
		note: `الأحداث: ${events.join(', ')}`
	});
	return row;
}

export async function setWebhookEndpointStatus(
	db: Db,
	id: string,
	status: 'active' | 'disabled',
	actor: Actor
): Promise<WebhookEndpoint> {
	const [ep] = await db.select().from(webhookEndpoints).where(eq(webhookEndpoints.id, id)).limit(1);
	if (!ep) throw new ServiceError('الويبهوك غير موجود', 'not_found', 404);
	await db.update(webhookEndpoints).set({ status }).where(eq(webhookEndpoints.id, id));
	await recordAudit(db, {
		category: 'system',
		title: `${status === 'active' ? 'تفعيل' : 'تعطيل'} ويبهوك — ${ep.name}`,
		pill: 'change',
		actor,
		note: ep.url
	});
	return { ...ep, status };
}

export async function retryWebhookDelivery(
	db: Db,
	deliveryRowId: string
): Promise<WebhookDelivery> {
	const [row] = await db
		.select()
		.from(webhookDeliveries)
		.where(eq(webhookDeliveries.id, deliveryRowId))
		.limit(1);
	if (!row) throw new ServiceError('سجل التسليم غير موجود', 'not_found', 404);
	const [ep] = await db
		.select()
		.from(webhookEndpoints)
		.where(eq(webhookEndpoints.id, row.endpointId))
		.limit(1);
	if (!ep) throw new ServiceError('الويبهوك غير موجود', 'not_found', 404);
	const now = Date.now();
	const payload = row.payload ?? {};
	const result = await postWebhook(ep.url, ep.secret, payload, { now });
	const updated: WebhookDelivery = {
		...row,
		id: randomId('dlv', 10),
		deliveryId: await nextDeliveryCode(db),
		status: result.ok ? 'success' : 'failed',
		responseCode: result.responseCode,
		durationMs: result.durationMs,
		note: result.note,
		attempt: row.attempt + 1,
		createdAt: now
	};
	await db.insert(webhookDeliveries).values(updated);
	await db.update(webhookEndpoints).set({ lastDeliveryAt: now }).where(eq(webhookEndpoints.id, ep.id));
	return updated;
}

export async function listWebhookDeliveries(
	db: Db,
	opts: { endpointId?: string; status?: string; limit?: number } = {}
): Promise<WebhookDelivery[]> {
	const rows = await db
		.select()
		.from(webhookDeliveries)
		.orderBy(desc(webhookDeliveries.createdAt))
		.limit(opts.limit ?? 200);
	return rows.filter((r) => {
		if (opts.endpointId && r.endpointId !== opts.endpointId) return false;
		if (opts.status && r.status !== opts.status) return false;
		return true;
	});
}
