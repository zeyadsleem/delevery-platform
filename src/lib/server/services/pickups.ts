import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/index';
import { merchants, pickupRequests } from '../db/schema';
import { formatWindow } from '#lib/domain/clock.ts';
import { randomId } from '../domain/ids';
import { recordAudit } from './audit';
import { enqueueNotification } from './notifications';
import { ServiceError, type Actor } from './types';

export type PickupRequest = typeof pickupRequests.$inferSelect;
export type PickupRequestItem = PickupRequest & { merchantName: string };

export async function listPickupRequests(
	db: Db,
	merchantId?: string | null
): Promise<PickupRequestItem[]> {
	const rows = await db
		.select({
			request: pickupRequests,
			merchantName: merchants.name
		})
		.from(pickupRequests)
		.leftJoin(merchants, eq(merchants.id, pickupRequests.merchantId))
		.orderBy(desc(pickupRequests.createdAt));
	return rows
		.filter((r) => !merchantId || r.request.merchantId === merchantId)
		.map((r) => ({ ...r.request, merchantName: r.merchantName ?? '' }));
}

export type CreatePickupInput = {
	merchantId: string;
	area: string;
	address?: string;
	shipmentCount: number;
	windowStart: number;
	windowEnd: number;
	note?: string;
};

export async function createPickupRequest(
	db: Db,
	input: CreatePickupInput,
	actor: Actor
): Promise<PickupRequest> {
	const [merchant] = await db
		.select()
		.from(merchants)
		.where(eq(merchants.id, input.merchantId))
		.limit(1);
	if (!merchant) throw new ServiceError('التاجر غير موجود', 'not_found', 404);
	const area = input.area.trim();
	if (!area) throw new ServiceError('المنطقة مطلوبة', 'validation_error', 422);
	const shipmentCount = Math.round(Number(input.shipmentCount));
	if (!Number.isFinite(shipmentCount) || shipmentCount < 1 || shipmentCount > 5000) {
		throw new ServiceError('عدد الشحنات غير صالح', 'validation_error', 422);
	}
	const windowStart = Number(input.windowStart);
	const windowEnd = Number(input.windowEnd);
	if (!Number.isFinite(windowStart) || !Number.isFinite(windowEnd) || windowEnd <= windowStart) {
		throw new ServiceError('نافذة الاستلام غير صالحة', 'validation_error', 422);
	}
	const row: PickupRequest = {
		id: randomId('pkp', 10),
		merchantId: merchant.id,
		branchId: merchant.branchId,
		shipmentCount,
		area,
		address: (input.address ?? '').trim() || merchant.contactName,
		windowStart,
		windowEnd,
		status: 'pending',
		note: (input.note ?? '').trim(),
		createdAt: Date.now()
	};
	await db.insert(pickupRequests).values(row);
	await recordAudit(db, {
		category: 'shipment',
		title: `طلب استلام جديد — ${merchant.name}`,
		pill: 'info',
		actor,
		note: `${shipmentCount} شحنة · ${area}`
	});
	return row;
}

export async function confirmPickupRequest(
	db: Db,
	id: string,
	actor: Actor
): Promise<PickupRequest> {
	const [row] = await db.select().from(pickupRequests).where(eq(pickupRequests.id, id)).limit(1);
	if (!row) throw new ServiceError('طلب الاستلام غير موجود', 'not_found', 404);
	// Conditional claim: confirm-vs-cancel/complete has exactly one winner, and only the
	// winner notifies/audits below.
	const claimed = await db
		.update(pickupRequests)
		.set({ status: 'confirmed' })
		.where(and(eq(pickupRequests.id, id), eq(pickupRequests.status, 'pending')))
		.returning({ id: pickupRequests.id });
	if (!claimed.length) {
		throw new ServiceError('طلب الاستلام ليس بانتظار التأكيد', 'invalid_state', 409);
	}
	const [merchant] = await db
		.select()
		.from(merchants)
		.where(eq(merchants.id, row.merchantId))
		.limit(1);
	if (merchant) {
		try {
			await enqueueNotification(db, {
				templateKey: 'pickup_confirmed',
				recipient: merchant.phone,
				recipientName: merchant.name,
				vars: {
					area: row.area,
					time: formatWindow(row.windowStart, row.windowEnd)
				}
			});
		} catch (error) {
			console.error('[pickups] notification failed', error);
		}
	}
	await recordAudit(db, {
		category: 'shipment',
		title: 'تأكيد طلب استلام',
		pill: 'change',
		actor,
		note: `${row.area} · ${row.shipmentCount} شحنة`
	});
	return { ...row, status: 'confirmed' };
}

export async function completePickupRequest(
	db: Db,
	id: string,
	actor: Actor
): Promise<PickupRequest> {
	const [row] = await db.select().from(pickupRequests).where(eq(pickupRequests.id, id)).limit(1);
	if (!row) throw new ServiceError('طلب الاستلام غير موجود', 'not_found', 404);
	const claimed = await db
		.update(pickupRequests)
		.set({ status: 'completed' })
		.where(and(eq(pickupRequests.id, id), inArray(pickupRequests.status, ['pending', 'confirmed'])))
		.returning({ id: pickupRequests.id });
	if (!claimed.length) {
		throw new ServiceError('لا يمكن إكمال هذا الطلب', 'invalid_state', 409);
	}
	await recordAudit(db, {
		category: 'shipment',
		title: 'إكمال طلب استلام',
		pill: 'success',
		actor,
		note: `${row.area} · ${row.shipmentCount} شحنة`
	});
	return { ...row, status: 'completed' };
}

export async function cancelPickupRequest(
	db: Db,
	id: string,
	actor: Actor
): Promise<PickupRequest> {
	const [row] = await db.select().from(pickupRequests).where(eq(pickupRequests.id, id)).limit(1);
	if (!row) throw new ServiceError('طلب الاستلام غير موجود', 'not_found', 404);
	const claimed = await db
		.update(pickupRequests)
		.set({ status: 'cancelled' })
		.where(and(eq(pickupRequests.id, id), inArray(pickupRequests.status, ['pending', 'confirmed'])))
		.returning({ id: pickupRequests.id });
	if (!claimed.length) {
		throw new ServiceError(
			row.status === 'completed' ? 'لا يمكن إلغاء طلب مكتمل' : 'طلب الاستلام ملغي مسبقا',
			'invalid_state',
			409
		);
	}
	await recordAudit(db, {
		category: 'shipment',
		title: 'إلغاء طلب استلام',
		pill: 'failed',
		actor,
		note: `${row.area} · ${row.shipmentCount} شحنة`
	});
	return { ...row, status: 'cancelled' };
}
