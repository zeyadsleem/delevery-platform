import { and, asc, desc, eq, inArray, notInArray, sql } from 'drizzle-orm';
import type { Db } from '../db/index';
import {
	areas,
	branches,
	linehaulEvents,
	linehaulShipments,
	linehauls,
	merchants,
	shipments
} from '../db/schema';
import { HOUR_MS } from '#lib/domain/clock.ts';
import { randomId } from '../domain/ids';
import { assertTransition, type ShipmentStatus } from '#lib/domain/state-machine.ts';
import { recordAudit } from './audit';
import { transitionShipment } from './shipments';
import { ServiceError, type Actor } from './types';

export type Linehaul = typeof linehauls.$inferSelect;
export type LinehaulEvent = typeof linehaulEvents.$inferSelect;

export type LinehaulListItem = Linehaul & {
	originName: string;
	destName: string;
	shipmentCount: number;
	loadedCount: number;
	totalCod: number;
	totalWeightG: number;
	totalFees: number;
};

export type LinehaulShipmentItem = {
	shipmentId: string;
	code: string;
	merchantName: string;
	destLabel: string;
	codAmount: number;
	weightGrams: number;
	loaded: boolean;
	status: string;
	areaName: string;
};

export type LinehaulDetail = {
	linehaul: LinehaulListItem;
	events: LinehaulEvent[];
	items: LinehaulShipmentItem[];
};

async function attachAggregates(db: Db, rows: Linehaul[]): Promise<LinehaulListItem[]> {
	if (!rows.length) return [];
	const branchRows = await db.select().from(branches);
	const branchName = new Map(branchRows.map((b) => [b.id, b.name]));
	const ids = rows.map((r) => r.id);
	const items = await db
		.select({
			linehaulId: linehaulShipments.linehaulId,
			loaded: linehaulShipments.loaded,
			cod: shipments.codAmount,
			weight: shipments.weightGrams,
			fee: shipments.totalFee
		})
		.from(linehaulShipments)
		.innerJoin(shipments, eq(shipments.id, linehaulShipments.shipmentId))
		.where(inArray(linehaulShipments.linehaulId, ids));
	const agg = new Map<
		string,
		{ count: number; loaded: number; cod: number; weight: number; fees: number }
	>();
	for (const it of items) {
		const cur = agg.get(it.linehaulId) ?? { count: 0, loaded: 0, cod: 0, weight: 0, fees: 0 };
		cur.count += 1;
		if (it.loaded) cur.loaded += 1;
		cur.cod += it.cod;
		cur.weight += it.weight;
		cur.fees += it.fee;
		agg.set(it.linehaulId, cur);
	}
	return rows.map((r) => {
		const a = agg.get(r.id) ?? { count: 0, loaded: 0, cod: 0, weight: 0, fees: 0 };
		return {
			...r,
			originName: branchName.get(r.originBranchId) ?? r.originBranchId,
			destName: branchName.get(r.destBranchId) ?? r.destBranchId,
			shipmentCount: a.count,
			loadedCount: a.loaded,
			totalCod: a.cod,
			totalWeightG: a.weight,
			totalFees: a.fees
		};
	});
}

export async function listLinehauls(db: Db): Promise<LinehaulListItem[]> {
	const rows = await db.select().from(linehauls).orderBy(desc(linehauls.createdAt));
	return attachAggregates(db, rows);
}

export async function getLinehaulByIdOrCode(db: Db, idOrCode: string): Promise<Linehaul | null> {
	const [byId] = await db.select().from(linehauls).where(eq(linehauls.id, idOrCode)).limit(1);
	if (byId) return byId;
	const [byCode] = await db
		.select()
		.from(linehauls)
		.where(eq(linehauls.code, idOrCode.trim().toUpperCase()))
		.limit(1);
	return byCode ?? null;
}

export async function getLinehaulDetail(db: Db, idOrCode: string): Promise<LinehaulDetail | null> {
	const row = await getLinehaulByIdOrCode(db, idOrCode);
	if (!row) return null;
	const [listed] = await attachAggregates(db, [row]);
	const events = await db
		.select()
		.from(linehaulEvents)
		.where(eq(linehaulEvents.linehaulId, row.id))
		.orderBy(asc(linehaulEvents.occurredAt));
	const itemRows = await db
		.select({
			shipmentId: shipments.id,
			code: shipments.code,
			merchantName: merchants.name,
			destName: branches.name,
			areaName: areas.name,
			codAmount: shipments.codAmount,
			weightGrams: shipments.weightGrams,
			status: shipments.status,
			loaded: linehaulShipments.loaded
		})
		.from(linehaulShipments)
		.innerJoin(shipments, eq(shipments.id, linehaulShipments.shipmentId))
		.innerJoin(merchants, eq(merchants.id, shipments.merchantId))
		.innerJoin(branches, eq(branches.id, shipments.destBranchId))
		.innerJoin(areas, eq(areas.id, shipments.areaId))
		.where(eq(linehaulShipments.linehaulId, row.id))
		.orderBy(asc(shipments.code));
	const items: LinehaulShipmentItem[] = itemRows.map((r) => ({
		shipmentId: r.shipmentId,
		code: r.code,
		merchantName: r.merchantName,
		destLabel: `${r.destName} · ${r.areaName}`,
		codAmount: r.codAmount,
		weightGrams: r.weightGrams,
		loaded: r.loaded,
		status: r.status,
		areaName: r.areaName
	}));
	return { linehaul: listed, events, items };
}

async function nextLinehaulCode(db: Db): Promise<string> {
	const rows = await db.select({ code: linehauls.code }).from(linehauls);
	let max = 0;
	for (const r of rows) {
		const m = /^LH-(\d+)$/.exec(r.code);
		if (m) max = Math.max(max, Number(m[1]));
	}
	return `LH-${String(max + 1).padStart(4, '0')}`;
}

export type CreateLinehaulInput = {
	originBranchId: string;
	destBranchId: string;
	truckPlate: string;
	truckMake: string;
	driverName: string;
	sealNo: string;
	capacity?: number;
	expectedArrivalAt?: number;
};

export async function createLinehaul(
	db: Db,
	input: CreateLinehaulInput,
	actor: Actor
): Promise<Linehaul> {
	const originBranchId = input.originBranchId.trim();
	const destBranchId = input.destBranchId.trim();
	if (!originBranchId || !destBranchId) {
		throw new ServiceError('فرع المغادرة والوصول مطلوبان', 'validation_error', 422);
	}
	if (originBranchId === destBranchId) {
		throw new ServiceError('فرع المغادرة والوصول يجب أن يختلفا', 'validation_error', 422);
	}
	const branchRows = await db
		.select()
		.from(branches)
		.where(inArray(branches.id, [originBranchId, destBranchId]));
	if (branchRows.length < 2) throw new ServiceError('الفرع غير موجود', 'not_found', 404);
	const truckPlate = input.truckPlate.trim();
	const driverName = input.driverName.trim();
	if (!truckPlate || !driverName) {
		throw new ServiceError('رقم الشاحنة واسم السائق مطلوبان', 'validation_error', 422);
	}
	const now = Date.now();
	const capacity = Math.max(1, Math.round(input.capacity ?? 90));
	const row: Linehaul = {
		id: randomId('lh', 8),
		code: await nextLinehaulCode(db),
		originBranchId,
		destBranchId,
		truckPlate,
		truckMake: input.truckMake.trim() || 'غير محدد',
		driverName,
		sealNo: input.sealNo.trim() || `SL-${String(now % 100000).padStart(5, '0')}`,
		status: 'loading',
		capacity,
		departedAt: null,
		expectedArrivalAt: input.expectedArrivalAt ?? now + 6 * HOUR_MS,
		arrivedAt: null,
		closedAt: null,
		createdByName: actor.name,
		createdAt: now
	};
	await db.insert(linehauls).values(row);
	await db.insert(linehaulEvents).values({
		id: randomId('lhe', 10),
		linehaulId: row.id,
		kind: 'done',
		title: 'إنشاء النقلة',
		note: `من ${branchRows.find((b) => b.id === originBranchId)?.name} إلى ${branchRows.find((b) => b.id === destBranchId)?.name}`,
		actorName: actor.name,
		occurredAt: now
	});
	await recordAudit(db, {
		category: 'shipment',
		title: `إنشاء نقلة ${row.code}`,
		pill: 'info',
		actor,
		note: `الشاحنة ${row.truckPlate} · السائق ${row.driverName}`
	});
	return row;
}

/** Shipments eligible to be added to a linehaul (at origin branch, heading to destination). */
export async function availableForLinehaul(
	db: Db,
	linehaulId: string
): Promise<LinehaulShipmentItem[]> {
	const lh = await getLinehaulByIdOrCode(db, linehaulId);
	if (!lh) throw new ServiceError('النقلة غير موجودة', 'not_found', 404);
	const activeLinehaulIds = (
		await db
			.select({ id: linehauls.id })
			.from(linehauls)
			.where(inArray(linehauls.status, ['loading', 'in_transit']))
	).map((r) => r.id);
	const activeMembers = activeLinehaulIds.length
		? await db
				.select({ shipmentId: linehaulShipments.shipmentId })
				.from(linehaulShipments)
				.where(inArray(linehaulShipments.linehaulId, activeLinehaulIds))
		: [];
	const excluded = activeMembers.map((r) => r.shipmentId);
	const conditions = [
		eq(shipments.branchId, lh.originBranchId),
		eq(shipments.destBranchId, lh.destBranchId),
		inArray(shipments.status, ['at_branch', 'picked_up'])
	];
	if (excluded.length) conditions.push(notInArray(shipments.id, excluded));
	const rows = await db
		.select({
			shipmentId: shipments.id,
			code: shipments.code,
			merchantName: merchants.name,
			destName: branches.name,
			areaName: areas.name,
			codAmount: shipments.codAmount,
			weightGrams: shipments.weightGrams,
			status: shipments.status
		})
		.from(shipments)
		.innerJoin(merchants, eq(merchants.id, shipments.merchantId))
		.innerJoin(branches, eq(branches.id, shipments.destBranchId))
		.innerJoin(areas, eq(areas.id, shipments.areaId))
		.where(and(...conditions))
		.orderBy(asc(shipments.code))
		.limit(200);
	return rows.map((r) => ({
		shipmentId: r.shipmentId,
		code: r.code,
		merchantName: r.merchantName,
		destLabel: `${r.destName} · ${r.areaName}`,
		codAmount: r.codAmount,
		weightGrams: r.weightGrams,
		loaded: false,
		status: r.status,
		areaName: r.areaName
	}));
}

export async function addShipmentsToLinehaul(
	db: Db,
	linehaulId: string,
	shipmentIds: string[],
	actor: Actor
): Promise<number> {
	const lh = await getLinehaulByIdOrCode(db, linehaulId);
	if (!lh) throw new ServiceError('النقلة غير موجودة', 'not_found', 404);
	if (lh.status !== 'loading') {
		throw new ServiceError('لا يمكن تعديل بيان نقلة انطلقت', 'invalid_state', 409);
	}
	const ids = [...new Set(shipmentIds.filter(Boolean))];
	if (!ids.length) throw new ServiceError('اختر شحنة واحدة على الأقل', 'validation_error', 422);
	const rows = await db.select().from(shipments).where(inArray(shipments.id, ids));
	let added = 0;
	for (const sh of rows) {
		if (sh.branchId !== lh.originBranchId || sh.destBranchId !== lh.destBranchId) {
			throw new ServiceError(
				`الشحنة ${sh.code} لا تنتمي إلى مسار هذه النقلة`,
				'route_mismatch',
				422
			);
		}
		if (!['at_branch', 'picked_up'].includes(sh.status)) {
			throw new ServiceError(`الشحنة ${sh.code} ليست جاهزة للتحميل`, 'invalid_state', 409);
		}
		const [exists] = await db
			.select()
			.from(linehaulShipments)
			.where(and(eq(linehaulShipments.linehaulId, lh.id), eq(linehaulShipments.shipmentId, sh.id)))
			.limit(1);
		if (exists) continue;
		await db.insert(linehaulShipments).values({
			linehaulId: lh.id,
			shipmentId: sh.id,
			loaded: false,
			loadedAt: null,
			loadedBy: null
		});
		await db
			.update(shipments)
			.set({ linehaulId: lh.id, updatedAt: Date.now() })
			.where(eq(shipments.id, sh.id));
		added += 1;
	}
	if (added) {
		await recordAudit(db, {
			category: 'shipment',
			title: `إضافة ${added} شحنة إلى النقلة ${lh.code}`,
			pill: 'change',
			actor,
			note: `الشاحنة ${lh.truckPlate}`
		});
	}
	return added;
}

export async function removeShipmentFromLinehaul(
	db: Db,
	linehaulId: string,
	shipmentId: string,
	actor: Actor
): Promise<void> {
	const lh = await getLinehaulByIdOrCode(db, linehaulId);
	if (!lh) throw new ServiceError('النقلة غير موجودة', 'not_found', 404);
	if (lh.status !== 'loading') {
		throw new ServiceError('لا يمكن تعديل بيان نقلة انطلقت', 'invalid_state', 409);
	}
	await db
		.delete(linehaulShipments)
		.where(
			and(eq(linehaulShipments.linehaulId, lh.id), eq(linehaulShipments.shipmentId, shipmentId))
		);
	await db
		.update(shipments)
		.set({ linehaulId: null, updatedAt: Date.now() })
		.where(eq(shipments.id, shipmentId));
	await recordAudit(db, {
		category: 'shipment',
		title: `إزالة شحنة من النقلة ${lh.code}`,
		pill: 'change',
		actor
	});
}

export async function setLinehaulItemLoaded(
	db: Db,
	linehaulId: string,
	shipmentId: string,
	loaded: boolean,
	actor: Actor
): Promise<void> {
	const lh = await getLinehaulByIdOrCode(db, linehaulId);
	if (!lh) throw new ServiceError('النقلة غير موجودة', 'not_found', 404);
	if (lh.status !== 'loading') {
		throw new ServiceError('البيان مغلق للتحميل', 'invalid_state', 409);
	}
	await db
		.update(linehaulShipments)
		.set({
			loaded,
			loadedAt: loaded ? Date.now() : null,
			loadedBy: loaded ? actor.name : null
		})
		.where(
			and(eq(linehaulShipments.linehaulId, lh.id), eq(linehaulShipments.shipmentId, shipmentId))
		);
}

/** Scan: find a shipment by code and toggle/add it to a loading linehaul. */
export async function scanShipmentOntoLinehaul(
	db: Db,
	linehaulId: string,
	code: string,
	actor: Actor
): Promise<LinehaulShipmentItem> {
	const lh = await getLinehaulByIdOrCode(db, linehaulId);
	if (!lh) throw new ServiceError('النقلة غير موجودة', 'not_found', 404);
	if (lh.status !== 'loading') {
		throw new ServiceError('البيان مغلق للتحميل', 'invalid_state', 409);
	}
	const clean = code.trim().toUpperCase();
	const [sh] = await db.select().from(shipments).where(eq(shipments.code, clean)).limit(1);
	if (!sh) throw new ServiceError(`لا توجد شحنة بالكود ${clean}`, 'not_found', 404);
	const [existing] = await db
		.select()
		.from(linehaulShipments)
		.where(and(eq(linehaulShipments.linehaulId, lh.id), eq(linehaulShipments.shipmentId, sh.id)))
		.limit(1);
	if (!existing) {
		await addShipmentsToLinehaul(db, lh.id, [sh.id], actor);
	}
	await setLinehaulItemLoaded(db, lh.id, sh.id, true, actor);
	const detail = await getLinehaulDetail(db, lh.id);
	const item = detail?.items.find((i) => i.shipmentId === sh.id);
	if (!item) throw new ServiceError('تعذر تحميل بيانات الشحنة', 'internal_error', 500);
	return item;
}

async function assertAllLoaded(db: Db, linehaulId: string): Promise<void> {
	const [row] = await db
		.select({ n: sql<number>`count(*)` })
		.from(linehaulShipments)
		.where(and(eq(linehaulShipments.linehaulId, linehaulId), eq(linehaulShipments.loaded, false)));
	if (Number(row?.n ?? 0) > 0) {
		throw new ServiceError(
			'لا يمكن المغادرة قبل تحميل كل الشحنات في البيان',
			'unloaded_items',
			422
		);
	}
	const [count] = await db
		.select({ n: sql<number>`count(*)` })
		.from(linehaulShipments)
		.where(eq(linehaulShipments.linehaulId, linehaulId));
	if (Number(count?.n ?? 0) === 0) {
		throw new ServiceError('البيان فارغ — أضف شحنات قبل المغادرة', 'empty_manifest', 422);
	}
}

export async function departLinehaul(db: Db, linehaulId: string, actor: Actor): Promise<Linehaul> {
	const lh = await getLinehaulByIdOrCode(db, linehaulId);
	if (!lh) throw new ServiceError('النقلة غير موجودة', 'not_found', 404);
	if (lh.status !== 'loading') {
		throw new ServiceError('النقلة غادرت مسبقاً', 'invalid_state', 409);
	}
	await assertAllLoaded(db, lh.id);
	const members = await db
		.select({ shipmentId: linehaulShipments.shipmentId })
		.from(linehaulShipments)
		.where(eq(linehaulShipments.linehaulId, lh.id));
	const now = Date.now();
	for (const m of members) {
		const [sh] = await db.select().from(shipments).where(eq(shipments.id, m.shipmentId)).limit(1);
		if (!sh) continue;
		const from = sh.status as ShipmentStatus;
		if (from === 'at_branch') {
			assertTransition(sh.code, from, 'in_transit');
			await transitionShipment(db, {
				shipmentId: sh.id,
				to: 'in_transit',
				actor,
				note: `غادرت ضمن النقلة ${lh.code}`
			});
		}
	}
	await db
		.update(linehauls)
		.set({ status: 'in_transit', departedAt: now })
		.where(eq(linehauls.id, lh.id));
	await db.insert(linehaulEvents).values({
		id: randomId('lhe', 10),
		linehaulId: lh.id,
		kind: 'done',
		title: `مغادرة ${lh.truckPlate}`,
		note: `الشمع ${lh.sealNo} · ${members.length} شحنة`,
		actorName: actor.name,
		occurredAt: now
	});
	await recordAudit(db, {
		category: 'shipment',
		title: `مغادرة النقلة ${lh.code}`,
		pill: 'change',
		actor,
		note: `${members.length} شحنة · الشاحنة ${lh.truckPlate}`
	});
	return { ...lh, status: 'in_transit', departedAt: now };
}

export async function arriveLinehaul(db: Db, linehaulId: string, actor: Actor): Promise<Linehaul> {
	const lh = await getLinehaulByIdOrCode(db, linehaulId);
	if (!lh) throw new ServiceError('النقلة غير موجودة', 'not_found', 404);
	if (lh.status !== 'in_transit') {
		throw new ServiceError('النقلة ليست في الطريق', 'invalid_state', 409);
	}
	const members = await db
		.select({ shipmentId: linehaulShipments.shipmentId })
		.from(linehaulShipments)
		.where(eq(linehaulShipments.linehaulId, lh.id));
	const now = Date.now();
	for (const m of members) {
		const [sh] = await db.select().from(shipments).where(eq(shipments.id, m.shipmentId)).limit(1);
		if (!sh) continue;
		const from = sh.status as ShipmentStatus;
		if (from === 'in_transit') {
			assertTransition(sh.code, from, 'arrived_branch');
			await transitionShipment(db, {
				shipmentId: sh.id,
				to: 'arrived_branch',
				actor,
				note: `وصلت ضمن النقلة ${lh.code}`
			});
		}
	}
	await db
		.update(linehauls)
		.set({ status: 'arrived', arrivedAt: now })
		.where(eq(linehauls.id, lh.id));
	await db.insert(linehaulEvents).values({
		id: randomId('lhe', 10),
		linehaulId: lh.id,
		kind: 'done',
		title: 'وصول فرع الوجهة',
		note: `${members.length} شحنة بانتظار الاستلام`,
		actorName: actor.name,
		occurredAt: now
	});
	await recordAudit(db, {
		category: 'shipment',
		title: `وصول النقلة ${lh.code}`,
		pill: 'success',
		actor
	});
	return { ...lh, status: 'arrived', arrivedAt: now };
}

export async function closeLinehaul(db: Db, linehaulId: string, actor: Actor): Promise<Linehaul> {
	const lh = await getLinehaulByIdOrCode(db, linehaulId);
	if (!lh) throw new ServiceError('النقلة غير موجودة', 'not_found', 404);
	if (lh.status !== 'arrived') {
		throw new ServiceError('لا يمكن إغلاق نقلة قبل وصولها', 'invalid_state', 409);
	}
	const now = Date.now();
	await db
		.update(linehauls)
		.set({ status: 'closed', closedAt: now })
		.where(eq(linehauls.id, lh.id));
	await db.insert(linehaulEvents).values({
		id: randomId('lhe', 10),
		linehaulId: lh.id,
		kind: 'done',
		title: 'إغلاق الرحلة',
		note: 'تم استلام الشحنات وتوقيع البيان',
		actorName: actor.name,
		occurredAt: now
	});
	await recordAudit(db, {
		category: 'shipment',
		title: `إغلاق النقلة ${lh.code}`,
		pill: 'success',
		actor
	});
	return { ...lh, status: 'closed', closedAt: now };
}
