import { and, asc, eq, inArray, like, notInArray, or, sql } from 'drizzle-orm';
import type { Db } from '../db/index';
import { areas, branches, couriers, merchants, shipments } from '../db/schema';
import { isShipmentStatus, statusLabel, statusTone } from '#lib/domain/state-machine.ts';
import type { StatusTone, ShipmentStatus } from '#lib/domain/state-machine.ts';

/** Everything that is still work. A delivered, returned or cancelled parcel is history. */
export const CLOSED_STATUSES = ['delivered', 'returned', 'cancelled'] as const;

export type ShipmentListRow = {
	id: string;
	code: string;
	merchantName: string;
	recipientName: string;
	recipientPhone: string;
	areaName: string;
	branchName: string;
	courierName: string;
	status: ShipmentStatus;
	statusLabel: string;
	tone: StatusTone;
	codAmount: number;
	ageMs: number;
};

export type ShipmentListPage = {
	rows: ShipmentListRow[];
	total: number;
	openTotal: number;
	page: number;
	perPage: number;
	branchCounts: { id: string; name: string; city: string; count: number }[];
};

export type ShipmentListQuery = {
	branchId?: string | null;
	q?: string;
	page?: number;
	perPage?: number;
	includeClosed?: boolean;
};

export async function listShipments(db: Db, input: ShipmentListQuery): Promise<ShipmentListPage> {
	const now = Date.now();
	const perPage = Math.min(Math.max(input.perPage ?? 50, 10), 100);
	const page = Math.max(input.page ?? 1, 1);
	const q = (input.q ?? '').trim();

	const scope = [];
	if (!input.includeClosed) scope.push(notInArray(shipments.status, [...CLOSED_STATUSES]));
	if (input.branchId) scope.push(eq(shipments.branchId, input.branchId));
	if (q) {
		const needle = `%${q}%`;
		scope.push(
			or(
				like(shipments.code, needle),
				like(shipments.recipientName, needle),
				like(shipments.recipientPhone, needle),
				like(shipments.orderRef, needle)
			)
		);
	}
	const where = scope.length ? and(...scope) : undefined;

	// The header's «N شحنة مفتوحة» has to be the open count of what is on screen, not of the whole
	// network: same branch, same search, and open whether or not the closed ones are being shown.
	const openScope = [notInArray(shipments.status, [...CLOSED_STATUSES])];
	if (input.branchId) openScope.push(eq(shipments.branchId, input.branchId));
	if (q) {
		const needle = `%${q}%`;
		const match = or(
			like(shipments.code, needle),
			like(shipments.recipientName, needle),
			like(shipments.recipientPhone, needle),
			like(shipments.orderRef, needle)
		);
		if (match) openScope.push(match);
	}
	const openWhere = and(...openScope);

	const [rows, totalRow, openRow, branchRows] = await Promise.all([
		db
			.select({
				id: shipments.id,
				code: shipments.code,
				merchantName: merchants.name,
				recipientName: shipments.recipientName,
				recipientPhone: shipments.recipientPhone,
				areaName: areas.name,
				branchName: branches.name,
				courierName: couriers.name,
				status: shipments.status,
				codAmount: shipments.codAmount,
				createdAt: shipments.createdAt
			})
			.from(shipments)
			.leftJoin(merchants, eq(merchants.id, shipments.merchantId))
			.leftJoin(areas, eq(areas.id, shipments.areaId))
			.leftJoin(branches, eq(branches.id, shipments.branchId))
			.leftJoin(couriers, eq(couriers.id, shipments.assignedCourierId))
			.where(where)
			.orderBy(asc(shipments.createdAt))
			.limit(perPage)
			.offset((page - 1) * perPage),
		db
			.select({ n: sql<number>`count(*)` })
			.from(shipments)
			.where(where),
		db
			.select({ n: sql<number>`count(*)` })
			.from(shipments)
			.where(openWhere),
		db
			.select({
				id: branches.id,
				name: branches.name,
				city: branches.city,
				count: sql<number>`count(${shipments.id})`
			})
			.from(branches)
			.leftJoin(
				shipments,
				and(eq(shipments.branchId, branches.id), notInArray(shipments.status, [...CLOSED_STATUSES]))
			)
			.groupBy(branches.id)
			.orderBy(asc(branches.name))
	]);

	return {
		rows: rows.map((r) => {
			const status = isShipmentStatus(r.status) ? r.status : 'registered';
			return {
				id: r.id,
				code: r.code,
				merchantName: r.merchantName ?? '',
				recipientName: r.recipientName,
				recipientPhone: r.recipientPhone,
				areaName: r.areaName ?? '',
				branchName: r.branchName ?? '',
				courierName: r.courierName ?? '',
				status,
				statusLabel: statusLabel(status),
				tone: statusTone(status),
				codAmount: r.codAmount,
				ageMs: Math.max(0, now - r.createdAt)
			};
		}),
		total: Number(totalRow[0]?.n ?? 0),
		openTotal: Number(openRow[0]?.n ?? 0),
		page,
		perPage,
		branchCounts: branchRows.map((b) => ({
			id: b.id,
			name: b.name,
			city: b.city,
			count: Number(b.count ?? 0)
		}))
	};
}

/** Open shipments only, for the count in the page head. */
export async function countOpenShipments(db: Db): Promise<number> {
	const [row] = await db
		.select({ n: sql<number>`count(*)` })
		.from(shipments)
		.where(inArray(shipments.status, ['registered', 'picked_up', 'at_branch', 'in_transit']));
	return Number(row?.n ?? 0);
}
