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
import { auditStatement, recordAudit } from './audit';
import { notifyForStatus } from './shipments';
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

function rawClient(db: Db): D1Database {
	const client = (db as unknown as { $client?: D1Database }).$client;
	if (!client)
		throw new ServiceError('قاعدة البيانات لا تدعم المطالبة المحمية', 'no_raw_client', 500);
	return client;
}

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
	const client = rawClient(db);
	// Code allocated inside the INSERT; a collision retries instead of dying on the unique index.
	for (let attempt = 0; attempt < 8; attempt++) {
		const id = randomId('lh', 8);
		try {
			await client
				.prepare(
					`INSERT INTO linehauls
					 (id, code, origin_branch_id, dest_branch_id, truck_plate, truck_make, driver_name,
					  seal_no, status, capacity, departed_at, expected_arrival_at, arrived_at, closed_at,
					  created_by_name, created_at)
					 SELECT ?, 'LH-' || printf('%04d', (SELECT COALESCE(MAX(CAST(SUBSTR(code, 4) AS INTEGER)), 0) + 1 FROM linehauls WHERE code LIKE 'LH-%')),
					  ?, ?, ?, ?, ?, ?, 'loading', ?, NULL, ?, NULL, NULL, ?, ?`
				)
				.bind(
					id,
					originBranchId,
					destBranchId,
					truckPlate,
					input.truckMake.trim() || 'غير محدد',
					driverName,
					input.sealNo.trim() || `SL-${String(now % 100000).padStart(5, '0')}`,
					capacity,
					input.expectedArrivalAt ?? now + 6 * HOUR_MS,
					actor.name,
					now
				)
				.run();
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			if (/unique|constraint/i.test(message)) continue;
			throw error;
		}
		const row = await getLinehaulByIdOrCode(db, id);
		if (!row) throw new ServiceError('تعذر قراءة النقلة بعد إنشائها', 'internal_error', 500);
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
	throw new ServiceError('تعذر إنشاء النقلة بسبب تعارض متكرر، أعد المحاولة', 'conflict', 409);
}

/** Shipments eligible to be added to a linehaul (at origin branch, heading to destination). */
export async function availableForLinehaul(
	db: Db,
	linehaulId: string
): Promise<LinehaulShipmentItem[]> {
	const lh = await getLinehaulByIdOrCode(db, linehaulId);
	if (!lh) throw new ServiceError('النقلة غير موجودة', 'not_found', 404);
	const activeMembers = await db
		.select({ shipmentId: linehaulShipments.shipmentId })
		.from(linehaulShipments)
		.where(eq(linehaulShipments.active, true));
	const excluded = activeMembers.map((r) => r.shipmentId);
	const conditions = [
		eq(shipments.branchId, lh.originBranchId),
		eq(shipments.destBranchId, lh.destBranchId),
		inArray(shipments.status, ['at_branch', 'picked_up']),
		sql`${shipments.linehaulId} IS NULL`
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
	const ids = [...new Set(shipmentIds.filter(Boolean))];
	if (!ids.length) throw new ServiceError('اختر شحنة واحدة على الأقل', 'validation_error', 422);
	const rows = await db.select().from(shipments).where(inArray(shipments.id, ids));
	const client = rawClient(db);
	let added = 0;
	for (const sh of rows) {
		// The claim is the guard, not the pre-read above: one UPDATE proves — at the moment
		// it runs — the linehaul is still loading, the shipment is on this route and ready,
		// it holds no other active membership, and the manifest is under capacity. The
		// partial-unique active-membership index is the second net. A concurrent add to
		// another linehaul, a departure, or the last capacity slot therefore has one winner.
		const now = Date.now();
		const results = await client.batch([
			client
				.prepare(
					`UPDATE shipments
					 SET linehaul_id = ?, version = version + 1, updated_at = ?
					 WHERE id = ? AND branch_id = ? AND dest_branch_id = ?
					   AND status IN ('at_branch', 'picked_up') AND linehaul_id IS NULL
					   AND EXISTS (SELECT 1 FROM linehauls WHERE id = ? AND status = 'loading')
					   AND NOT EXISTS (
						SELECT 1 FROM linehaul_shipments
						WHERE shipment_id = shipments.id AND active = 1
					   )
					   AND (SELECT count(*) FROM linehaul_shipments WHERE linehaul_id = ? AND active = 1)
					       < (SELECT capacity FROM linehauls WHERE id = ?)`
				)
				.bind(lh.id, now, sh.id, lh.originBranchId, lh.destBranchId, lh.id, lh.id, lh.id),
			client
				.prepare(
					`INSERT INTO linehaul_shipments (linehaul_id, shipment_id, loaded, loaded_at, loaded_by, active)
					 SELECT ?, ?, 0, NULL, NULL, 1 WHERE changes() > 0
					 ON CONFLICT(linehaul_id, shipment_id) DO UPDATE
					 SET loaded = 0, loaded_at = NULL, loaded_by = NULL, active = 1`
				)
				.bind(lh.id, sh.id)
		]);
		if (Number(results[0]?.meta?.changes ?? 0) > 0) {
			added += 1;
			continue;
		}
		// Claim lost: diagnose from fresh state for an honest error (never as the guard).
		const [freshLh] = await db.select().from(linehauls).where(eq(linehauls.id, lh.id)).limit(1);
		const [freshSh] = await db.select().from(shipments).where(eq(shipments.id, sh.id)).limit(1);
		const [active] = await db
			.select()
			.from(linehaulShipments)
			.where(and(eq(linehaulShipments.shipmentId, sh.id), eq(linehaulShipments.active, true)))
			.limit(1);
		if (active?.linehaulId === lh.id) continue; // idempotent re-add / lost to ourselves
		if (freshLh?.status !== 'loading') {
			throw new ServiceError('لا يمكن تعديل بيان نقلة انطلقت', 'invalid_state', 409);
		}
		if (active) {
			throw new ServiceError(
				`الشحنة ${sh.code} موجودة في نقلة نشطة أخرى`,
				'already_in_linehaul',
				409
			);
		}
		if (
			freshSh &&
			(freshSh.branchId !== lh.originBranchId || freshSh.destBranchId !== lh.destBranchId)
		) {
			throw new ServiceError(
				`الشحنة ${sh.code} لا تنتمي إلى مسار هذه النقلة`,
				'route_mismatch',
				422
			);
		}
		if (freshSh && !['at_branch', 'picked_up'].includes(freshSh.status)) {
			throw new ServiceError(`الشحنة ${sh.code} ليست جاهزة للتحميل`, 'invalid_state', 409);
		}
		throw new ServiceError(`النقلة ${lh.code} وصلت إلى سعتها القصوى`, 'capacity_full', 409);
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
	const client = rawClient(db);
	const { statement: audit } = auditStatement(
		db,
		{ category: 'shipment', title: `إزالة شحنة من النقلة ${lh.code}`, pill: 'change', actor },
		{ guard: 'changes() > 0' }
	);
	// Delete claims only while loading; the shipment pointer and audit chain on changes(),
	// so a departure that wins first leaves membership, pointer and audit untouched.
	const results = await client.batch([
		client
			.prepare(
				`DELETE FROM linehaul_shipments
				 WHERE linehaul_id = ? AND shipment_id = ? AND active = 1
				   AND EXISTS (SELECT 1 FROM linehauls WHERE id = ? AND status = 'loading')`
			)
			.bind(lh.id, shipmentId, lh.id),
		client
			.prepare(
				`UPDATE shipments SET linehaul_id = NULL, version = version + 1, updated_at = ?
				 WHERE id = ? AND linehaul_id = ? AND changes() > 0`
			)
			.bind(Date.now(), shipmentId, lh.id),
		audit
	]);
	if (Number(results[0]?.meta?.changes ?? 0) === 0) {
		const [fresh] = await db.select().from(linehauls).where(eq(linehauls.id, lh.id)).limit(1);
		if (fresh?.status !== 'loading') {
			throw new ServiceError('لا يمكن تعديل بيان نقلة انطلقت', 'invalid_state', 409);
		}
		throw new ServiceError('الشحنة ليست في بيان هذه النقلة', 'not_found', 404);
	}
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
	const client = rawClient(db);
	const result = await client
		.prepare(
			`UPDATE linehaul_shipments
			 SET loaded = ?, loaded_at = ?, loaded_by = ?
			 WHERE linehaul_id = ? AND shipment_id = ? AND active = 1
			   AND EXISTS (SELECT 1 FROM linehauls WHERE id = ? AND status = 'loading')`
		)
		.bind(
			loaded ? 1 : 0,
			loaded ? Date.now() : null,
			loaded ? actor.name : null,
			lh.id,
			shipmentId,
			lh.id
		)
		.run();
	if (Number(result.meta?.changes ?? 0) === 0) {
		const [fresh] = await db.select().from(linehauls).where(eq(linehauls.id, lh.id)).limit(1);
		if (fresh?.status !== 'loading') {
			throw new ServiceError('البيان مغلق للتحميل', 'invalid_state', 409);
		}
		throw new ServiceError('الشحنة ليست في بيان هذه النقلة', 'not_found', 404);
	}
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

async function diagnoseDepartFailure(db: Db, lh: Linehaul): Promise<never> {
	const [fresh] = await db.select().from(linehauls).where(eq(linehauls.id, lh.id)).limit(1);
	if (fresh?.status !== 'loading') {
		throw new ServiceError('النقلة غادرت مسبقا', 'invalid_state', 409);
	}
	const members = await db
		.select()
		.from(linehaulShipments)
		.where(and(eq(linehaulShipments.linehaulId, lh.id), eq(linehaulShipments.active, true)));
	if (!members.length) {
		throw new ServiceError('البيان فارغ — أضف شحنات قبل المغادرة', 'empty_manifest', 422);
	}
	if (members.some((m) => !m.loaded)) {
		throw new ServiceError('لا يمكن المغادرة قبل تحميل كل الشحنات في البيان', 'unloaded_items', 422);
	}
	throw new ServiceError(`النقلة ${lh.code} تجاوزت سعتها القصوى`, 'capacity_full', 409);
}

/**
 * Departure is one batch: the linehaul claim (loading, non-empty, all loaded, within
 * capacity — all inside the UPDATE), the member status claims, their events/outbox, the
 * linehaul event and the audit. An add racing departure either lands before the claim
 * (and must be loaded for the claim to pass) or fails its own loading guard after it.
 * Only the claim winner writes anything.
 */
export async function departLinehaul(db: Db, linehaulId: string, actor: Actor): Promise<Linehaul> {
	const lh = await getLinehaulByIdOrCode(db, linehaulId);
	if (!lh) throw new ServiceError('النقلة غير موجودة', 'not_found', 404);
	const client = rawClient(db);
	const now = Date.now();
	const memberCount = `(SELECT count(*) FROM linehaul_shipments WHERE linehaul_id = ? AND active = 1)`;
	const { statement: audit } = auditStatement(
		db,
		{ category: 'shipment', title: `مغادرة النقلة ${lh.code}`, pill: 'change', actor, note: '' },
		{
			guard: 'EXISTS (SELECT 1 FROM linehauls WHERE id = ? AND status = ? AND departed_at = ?)',
			guardParams: [lh.id, 'in_transit', now],
			sqlFields: {
				note: { sql: `${memberCount} || ?`, params: [lh.id, ` شحنة · الشاحنة ${lh.truckPlate}`] }
			}
		}
	);
	const results = await client.batch([
		client
			.prepare(
				`UPDATE linehauls SET status = 'in_transit', departed_at = ?
				 WHERE id = ? AND status = 'loading'
				   AND EXISTS (SELECT 1 FROM linehaul_shipments WHERE linehaul_id = ? AND active = 1)
				   AND NOT EXISTS (
					SELECT 1 FROM linehaul_shipments
					WHERE linehaul_id = ? AND active = 1 AND loaded = 0
				   )
				   AND (SELECT count(*) FROM linehaul_shipments WHERE linehaul_id = ? AND active = 1) <= capacity`
			)
			.bind(now, lh.id, lh.id, lh.id, lh.id),
		client
			.prepare(
				`INSERT INTO shipment_events
				 (id, shipment_id, type, from_status, to_status, actor_id, actor_name, actor_role,
				  branch_id, courier_id, note, payload, created_at)
				 SELECT ? || shipments.id, shipments.id, 'in_transit', 'at_branch', 'in_transit',
				  ?, ?, ?, shipments.branch_id, shipments.assigned_courier_id, ?, NULL, ?
				 FROM shipments
				 JOIN linehaul_shipments ON linehaul_shipments.shipment_id = shipments.id
				  AND linehaul_shipments.linehaul_id = ? AND linehaul_shipments.active = 1
				 WHERE shipments.status = 'at_branch' AND changes() > 0`
			)
			.bind(
				`${randomId('evt', 10)}_`,
				actor.id ?? null,
				actor.name,
				actor.role,
				`غادرت ضمن النقلة ${lh.code}`,
				now,
				lh.id
			),
		client
			.prepare(
				`INSERT INTO webhook_outbox
				 (id, event_type, shipment_code, payload, state, attempts, next_attempt_at,
				  last_response_code, last_error, created_at, updated_at)
				 SELECT ? || shipments.id, 'shipment.in_transit', shipments.code,
				  json_object('shipmentCode', shipments.code, 'status', 'in_transit'),
				  'pending', 0, ?, NULL, '', ?, ?
				 FROM shipments
				 JOIN linehaul_shipments ON linehaul_shipments.shipment_id = shipments.id
				  AND linehaul_shipments.linehaul_id = ? AND linehaul_shipments.active = 1
				 WHERE shipments.status = 'at_branch'
				   AND EXISTS (SELECT 1 FROM linehauls WHERE id = ? AND status = 'in_transit' AND departed_at = ?)`
			)
			.bind(`${randomId('obx', 10)}_`, now, now, now, lh.id, lh.id, now),
		client
			.prepare(
				`UPDATE shipments
				 SET status = 'in_transit', status_changed_at = ?, updated_at = ?, version = version + 1
				 WHERE status = 'at_branch' AND linehaul_id = ?
				   AND EXISTS (SELECT 1 FROM linehauls WHERE id = ? AND status = 'in_transit' AND departed_at = ?)`
			)
			.bind(now, now, lh.id, lh.id, now),
		client
			.prepare(
				`INSERT INTO linehaul_events (id, linehaul_id, kind, title, note, actor_name, occurred_at)
				 SELECT ?, ?, 'done', ?, ? || ${memberCount} || ' شحنة', ?, ?
				 WHERE EXISTS (SELECT 1 FROM linehauls WHERE id = ? AND status = 'in_transit' AND departed_at = ?)`
			)
			.bind(
				randomId('lhe', 10),
				lh.id,
				`مغادرة ${lh.truckPlate}`,
				`الشمع ${lh.sealNo} · `,
				lh.id,
				actor.name,
				now,
				lh.id,
				now
			),
		audit
	]);
	if (Number(results[0]?.meta?.changes ?? 0) === 0) return diagnoseDepartFailure(db, lh);
	const members = await db
		.select({ shipment: shipments })
		.from(linehaulShipments)
		.innerJoin(shipments, eq(shipments.id, linehaulShipments.shipmentId))
		.where(and(eq(linehaulShipments.linehaulId, lh.id), eq(linehaulShipments.active, true)));
	for (const m of members) {
		if (m.shipment.status === 'in_transit' && m.shipment.statusChangedAt === now) {
			await notifyForStatus(db, m.shipment, 'in_transit');
		}
	}
	return { ...lh, status: 'in_transit', departedAt: now };
}

/** Arrival mirrors departure: one claim batch, memberships released, pointers cleared. */
export async function arriveLinehaul(db: Db, linehaulId: string, actor: Actor): Promise<Linehaul> {
	const lh = await getLinehaulByIdOrCode(db, linehaulId);
	if (!lh) throw new ServiceError('النقلة غير موجودة', 'not_found', 404);
	const client = rawClient(db);
	const now = Date.now();
	const memberCount = `(SELECT count(*) FROM linehaul_shipments WHERE linehaul_id = ?)`;
	const { statement: audit } = auditStatement(
		db,
		{ category: 'shipment', title: `وصول النقلة ${lh.code}`, pill: 'success', actor },
		{
			guard: 'EXISTS (SELECT 1 FROM linehauls WHERE id = ? AND status = ? AND arrived_at = ?)',
			guardParams: [lh.id, 'arrived', now]
		}
	);
	const arrivedGuard = `EXISTS (SELECT 1 FROM linehauls WHERE id = ? AND status = 'arrived' AND arrived_at = ?)`;
	const results = await client.batch([
		client
			.prepare(
				`UPDATE linehauls SET status = 'arrived', arrived_at = ?
				 WHERE id = ? AND status = 'in_transit'`
			)
			.bind(now, lh.id),
		client
			.prepare(
				`INSERT INTO shipment_events
				 (id, shipment_id, type, from_status, to_status, actor_id, actor_name, actor_role,
				  branch_id, courier_id, note, payload, created_at)
				 SELECT ? || shipments.id, shipments.id, 'arrived_branch', 'in_transit', 'arrived_branch',
				  ?, ?, ?, shipments.dest_branch_id, shipments.assigned_courier_id, ?, NULL, ?
				 FROM shipments
				 JOIN linehaul_shipments ON linehaul_shipments.shipment_id = shipments.id
				  AND linehaul_shipments.linehaul_id = ? AND linehaul_shipments.active = 1
				 WHERE shipments.status = 'in_transit' AND changes() > 0`
			)
			.bind(
				`${randomId('evt', 10)}_`,
				actor.id ?? null,
				actor.name,
				actor.role,
				`وصلت ضمن النقلة ${lh.code}`,
				now,
				lh.id
			),
		client
			.prepare(
				`INSERT INTO webhook_outbox
				 (id, event_type, shipment_code, payload, state, attempts, next_attempt_at,
				  last_response_code, last_error, created_at, updated_at)
				 SELECT ? || shipments.id, 'shipment.arrived_branch', shipments.code,
				  json_object('shipmentCode', shipments.code, 'status', 'arrived_branch'),
				  'pending', 0, ?, NULL, '', ?, ?
				 FROM shipments
				 JOIN linehaul_shipments ON linehaul_shipments.shipment_id = shipments.id
				  AND linehaul_shipments.linehaul_id = ? AND linehaul_shipments.active = 1
				 WHERE shipments.status = 'in_transit' AND ${arrivedGuard}`
			)
			.bind(`${randomId('obx', 10)}_`, now, now, now, lh.id, lh.id, now),
		client
			.prepare(
				`UPDATE shipments
				 SET status = CASE WHEN status = 'in_transit' THEN 'arrived_branch' ELSE status END,
				     status_changed_at = CASE WHEN status = 'in_transit' THEN ? ELSE status_changed_at END,
				     linehaul_id = NULL, version = version + 1, updated_at = ?
				 WHERE linehaul_id = ? AND ${arrivedGuard}`
			)
			.bind(now, now, lh.id, lh.id, now),
		client
			.prepare(
				`UPDATE linehaul_shipments SET active = 0
				 WHERE linehaul_id = ? AND active = 1 AND ${arrivedGuard}`
			)
			.bind(lh.id, lh.id, now),
		client
			.prepare(
				`INSERT INTO linehaul_events (id, linehaul_id, kind, title, note, actor_name, occurred_at)
				 SELECT ?, ?, 'done', 'وصول فرع الوجهة', ${memberCount} || ' شحنة بانتظار الاستلام', ?, ?
				 WHERE ${arrivedGuard}`
			)
			.bind(randomId('lhe', 10), lh.id, lh.id, actor.name, now, lh.id, now),
		audit
	]);
	if (Number(results[0]?.meta?.changes ?? 0) === 0) {
		throw new ServiceError('النقلة ليست في الطريق', 'invalid_state', 409);
	}
	const members = await db
		.select({ shipment: shipments })
		.from(linehaulShipments)
		.innerJoin(shipments, eq(shipments.id, linehaulShipments.shipmentId))
		.where(eq(linehaulShipments.linehaulId, lh.id));
	for (const m of members) {
		if (m.shipment.status === 'arrived_branch' && m.shipment.statusChangedAt === now) {
			await notifyForStatus(db, m.shipment, 'arrived_branch');
		}
	}
	return { ...lh, status: 'arrived', arrivedAt: now };
}

export async function closeLinehaul(db: Db, linehaulId: string, actor: Actor): Promise<Linehaul> {
	const lh = await getLinehaulByIdOrCode(db, linehaulId);
	if (!lh) throw new ServiceError('النقلة غير موجودة', 'not_found', 404);
	const client = rawClient(db);
	const now = Date.now();
	const { statement: audit } = auditStatement(
		db,
		{ category: 'shipment', title: `إغلاق النقلة ${lh.code}`, pill: 'success', actor },
		{
			guard: 'EXISTS (SELECT 1 FROM linehauls WHERE id = ? AND status = ? AND closed_at = ?)',
			guardParams: [lh.id, 'closed', now]
		}
	);
	const results = await client.batch([
		client
			.prepare(
				`UPDATE linehauls SET status = 'closed', closed_at = ?
				 WHERE id = ? AND status = 'arrived'`
			)
			.bind(now, lh.id),
		client
			.prepare(
				`UPDATE linehaul_shipments SET active = 0
				 WHERE linehaul_id = ? AND active = 1
				   AND EXISTS (SELECT 1 FROM linehauls WHERE id = ? AND status = 'closed' AND closed_at = ?)`
			)
			.bind(lh.id, lh.id, now),
		client
			.prepare(
				`INSERT INTO linehaul_events (id, linehaul_id, kind, title, note, actor_name, occurred_at)
				 SELECT ?, ?, 'done', 'إغلاق الرحلة', 'تم استلام الشحنات وتوقيع البيان', ?, ?
				 WHERE EXISTS (SELECT 1 FROM linehauls WHERE id = ? AND status = 'closed' AND closed_at = ?)`
			)
			.bind(randomId('lhe', 10), lh.id, actor.name, now, lh.id, now),
		audit
	]);
	if (Number(results[0]?.meta?.changes ?? 0) === 0) {
		throw new ServiceError('لا يمكن إغلاق نقلة قبل وصولها', 'invalid_state', 409);
	}
	return { ...lh, status: 'closed', closedAt: now };
}
