import { and, asc, desc, eq, gte, inArray, like, lt, or, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../db/index';
import {
	areas,
	auditEvents,
	branches,
	couriers,
	journalEntries,
	journalLines,
	merchants,
	notificationAttempts,
	notificationTemplates,
	notifications,
	pickupRequests,
	settlements,
	shipments,
	webhookDeliveries,
	webhookEndpoints,
	apiKeys
} from '../db/schema';
import {
	DAY_MS,
	addBaghdadDays,
	AR_MONTHS,
	baghdadDateKey,
	baghdadParts,
	formatDayMonth,
	startOfBaghdadDay,
	startOfBaghdadMonth,
	startOfBaghdadWeek
} from '#lib/domain/clock.ts';
import {
	ACCOUNT_BY_CODE,
	getCourierCustody,
	getMerchantCodPayable,
	getTrialBalance,
	summarizeTrial,
	type AccountBalance,
	type TrialTotals
} from './ledger';
import { openEscalations } from './escalations';
import {
	DISPATCH_COLUMNS,
	dispatchColumnFor,
	isShipmentStatus,
	nextStepLabel,
	statusLabel,
	statusTone,
	type DispatchColumnKey,
	type ShipmentStatus,
	type StatusTone
} from '#lib/domain/state-machine.ts';
import { WEBHOOK_EVENTS, WEBHOOK_EVENT_LABELS } from './webhooks';

export type BranchRow = typeof branches.$inferSelect;
export type CourierRow = typeof couriers.$inferSelect;
export type MerchantRow = typeof merchants.$inferSelect;
export type AreaRow = typeof areas.$inferSelect;

export type BranchOption = { id: string; name: string; city: string };

export async function listBranchOptions(db: Db): Promise<BranchOption[]> {
	const rows = await db
		.select({ id: branches.id, name: branches.name, city: branches.city })
		.from(branches)
		.where(eq(branches.isActive, true))
		.orderBy(asc(branches.id));
	return rows;
}

function pctDelta(current: number, previous: number): number {
	if (previous === 0) return current === 0 ? 0 : 100;
	return Math.round(((current - previous) / previous) * 1000) / 10;
}

/* ------------------------------------------------------------------ */
/* Dashboard & money                                                   */
/* ------------------------------------------------------------------ */

export type MoneyRange = 'today' | 'week' | 'month';

export type JournalLineView = {
	id: number;
	accountCode: string;
	accountName: string;
	debit: number;
	credit: number;
	memo: string;
	branchId: string | null;
};

export type JournalEntryView = {
	id: string;
	entryNo: string;
	description: string;
	refType: string;
	refId: string | null;
	/** set when this entry is itself a reversal: the entry it offsets, which cannot be reversed */
	reversesEntryId: string | null;
	reversesEntryNo: string | null;
	/** set when this entry has already been reversed, and by which entry */
	reversedByEntryId: string | null;
	reversedByEntryNo: string | null;
	branchId: string | null;
	branchName: string;
	memo: string;
	postedAt: number;
	postedBy: string;
	/** sum of debit lines; `total` kept as its alias for existing callers */
	total: number;
	debitTotal: number;
	creditTotal: number;
	lines: JournalLineView[];
};

export type CustodyView = {
	courierId: string;
	code: string;
	name: string;
	branchId: string;
	branchName: string;
	amount: number;
};

export type MoneyOverview = {
	range: MoneyRange;
	from: number;
	to: number;
	kpis: {
		revenueInRange: number;
		revenueDeltaPct: number;
		/** the previous window's revenue, so the screen can say what the delta is against */
		revenuePrev: number;
		totalDebit: number;
		totalCredit: number;
		custodyTotal: number;
		custodyDeltaPct: number;
		/** today's net movement on courier cash: the balance minus what it was before today */
		custodyMoveToday: number;
		merchantPayableTotal: number;
		/** how many entries are on the screen, and how many the period actually holds */
		entriesCount: number;
		entriesTotal: number;
	};
	entries: JournalEntryView[];
	trial: AccountBalance[];
	trialTotals: TrialTotals;
	selectedEntry: JournalEntryView | null;
	custodies: CustodyView[];
	lastPostedAt: number | null;
	todayShipments: number;
	branchesCount: number;
	couriersOnShift: number;
};

function rangeStart(range: MoneyRange, now: number): number {
	if (range === 'week') return startOfBaghdadWeek(now);
	if (range === 'month') return startOfBaghdadMonth(now);
	return startOfBaghdadDay(now);
}

async function loadEntryViews(db: Db, entryIds: string[]): Promise<Map<string, JournalEntryView>> {
	const out = new Map<string, JournalEntryView>();
	if (entryIds.length === 0) return out;
	const entries = await db
		.select({
			entry: journalEntries,
			branchName: branches.name
		})
		.from(journalEntries)
		.leftJoin(branches, eq(branches.id, journalEntries.branchId))
		.where(inArray(journalEntries.id, entryIds));
	const lines = await db
		.select()
		.from(journalLines)
		.where(inArray(journalLines.entryId, entryIds))
		.orderBy(asc(journalLines.id));
	// Reversal links both ways, so the screen can say which entries may still be reversed and
	// name the entry that already reversed one. entryIds is capped by the caller's page size
	// (60 + a selected entry), so each IN list stays under D1's 100-parameter cap.
	const reversalRows = await db
		.select({
			id: journalEntries.id,
			entryNo: journalEntries.entryNo,
			reversesEntryId: journalEntries.reversesEntryId
		})
		.from(journalEntries)
		.where(inArray(journalEntries.reversesEntryId, entryIds));
	const reversedBy = new Map(reversalRows.map((r) => [r.reversesEntryId, r]));
	const originalIds = entries
		.map((e) => e.entry.reversesEntryId)
		.filter((id): id is string => !!id);
	const originalRows = originalIds.length
		? await db
				.select({ id: journalEntries.id, entryNo: journalEntries.entryNo })
				.from(journalEntries)
				.where(inArray(journalEntries.id, originalIds))
		: [];
	const originalNo = new Map(originalRows.map((r) => [r.id, r.entryNo]));
	for (const { entry, branchName } of entries) {
		const own = lines
			.filter((l) => l.entryId === entry.id)
			.map((l) => ({
				id: l.id,
				accountCode: l.accountCode,
				accountName: ACCOUNT_BY_CODE[l.accountCode]?.name ?? l.accountCode,
				debit: l.debit,
				credit: l.credit,
				memo: l.memo,
				branchId: l.branchId
			}));
		out.set(entry.id, {
			id: entry.id,
			entryNo: entry.entryNo,
			description: entry.description,
			refType: entry.refType,
			refId: entry.refId,
			reversesEntryId: entry.reversesEntryId,
			reversesEntryNo: entry.reversesEntryId
				? (originalNo.get(entry.reversesEntryId) ?? null)
				: null,
			reversedByEntryId: reversedBy.get(entry.id)?.id ?? null,
			reversedByEntryNo: reversedBy.get(entry.id)?.entryNo ?? null,
			branchId: entry.branchId,
			branchName: branchName ?? '',
			memo: entry.memo,
			postedAt: entry.postedAt,
			postedBy: entry.postedBy,
			total: own.reduce((s, l) => s + l.debit, 0),
			debitTotal: own.reduce((s, l) => s + l.debit, 0),
			creditTotal: own.reduce((s, l) => s + l.credit, 0),
			lines: own
		});
	}
	return out;
}

async function revenueBetween(db: Db, from: number, to: number): Promise<number> {
	const [row] = await db
		.select({
			credit: sql<number>`coalesce(sum(${journalLines.credit}), 0)`,
			debit: sql<number>`coalesce(sum(${journalLines.debit}), 0)`
		})
		.from(journalLines)
		.innerJoin(journalEntries, eq(journalEntries.id, journalLines.entryId))
		.where(
			and(
				inArray(journalLines.accountCode, ['4010', '4020']),
				gte(journalEntries.postedAt, from),
				lt(journalEntries.postedAt, to)
			)
		);
	return Number(row?.credit ?? 0) - Number(row?.debit ?? 0);
}

export async function getMoneyOverview(
	db: Db,
	range: MoneyRange = 'today',
	selectedEntryId?: string | null
): Promise<MoneyOverview> {
	const now = Date.now();
	const from = rangeStart(range, now);
	const to = now + 1;
	const span = range === 'today' ? DAY_MS : range === 'week' ? 7 * DAY_MS : 30 * DAY_MS;
	const prevFrom = from - span;

	const [trial, custodiesMap, payableMap, todayShipmentsRow, branchesCountRow, shiftRow] =
		await Promise.all([
			getTrialBalance(db),
			getCourierCustody(db),
			getMerchantCodPayable(db),
			db
				.select({ n: sql<number>`count(*)` })
				.from(shipments)
				.where(gte(shipments.createdAt, startOfBaghdadDay(now))),
			db
				.select({ n: sql<number>`count(*)` })
				.from(branches)
				.where(eq(branches.isActive, true)),
			db
				.select({ n: sql<number>`count(*)` })
				.from(couriers)
				.where(inArray(couriers.status, ['available', 'busy']))
		]);

	const totals = summarizeTrial(trial);
	// the previous window must end at the same elapsed offset, or a partial day is compared to a whole one
	const [revenue, prevRevenue] = await Promise.all([
		revenueBetween(db, from, to),
		revenueBetween(db, prevFrom, to - span)
	]);

	const ENTRY_LIMIT = 60;
	const entriesWhere = and(gte(journalEntries.postedAt, from), lt(journalEntries.postedAt, to));
	const [entries, entriesTotalRow] = await Promise.all([
		db
			.select({ id: journalEntries.id })
			.from(journalEntries)
			.where(entriesWhere)
			.orderBy(desc(journalEntries.postedAt))
			.limit(ENTRY_LIMIT),
		db
			.select({ n: sql<number>`count(*)` })
			.from(journalEntries)
			.where(entriesWhere)
	]);
	const views = await loadEntryViews(
		db,
		entries.map((e) => e.id)
	);
	const entryList = entries.map((e) => views.get(e.id)).filter((e): e is JournalEntryView => !!e);

	let selected: JournalEntryView | null = null;
	if (selectedEntryId && views.has(selectedEntryId)) {
		selected = views.get(selectedEntryId) ?? null;
	} else if (selectedEntryId) {
		const [row] = await db
			.select({ id: journalEntries.id })
			.from(journalEntries)
			.where(eq(journalEntries.id, selectedEntryId))
			.limit(1);
		if (row) {
			const extra = await loadEntryViews(db, [row.id]);
			selected = extra.get(row.id) ?? null;
		}
	}
	if (!selected) selected = entryList[0] ?? null;

	const courierRows = await db
		.select({ courier: couriers, branchName: branches.name })
		.from(couriers)
		.leftJoin(branches, eq(branches.id, couriers.branchId))
		.orderBy(asc(couriers.code));
	const custodyList: CustodyView[] = courierRows
		.map(({ courier, branchName }) => ({
			courierId: courier.id,
			code: courier.code,
			name: courier.name,
			branchId: courier.branchId,
			branchName: branchName ?? '',
			amount: custodiesMap.get(courier.id) ?? 0
		}))
		.sort((a, b) => b.amount - a.amount);

	const custodyTotal = custodyList.reduce((s, c) => s + c.amount, 0);
	const merchantPayableTotal = [...payableMap.values()].reduce((s, v) => s + v, 0);
	const [lastEntry] = await db
		.select({ postedAt: journalEntries.postedAt })
		.from(journalEntries)
		.orderBy(desc(journalEntries.postedAt))
		.limit(1);

	// Previous-day custody approximation: current custody minus today's net movement.
	const [custodyMove] = await db
		.select({
			debit: sql<number>`coalesce(sum(${journalLines.debit}), 0)`,
			credit: sql<number>`coalesce(sum(${journalLines.credit}), 0)`
		})
		.from(journalLines)
		.innerJoin(journalEntries, eq(journalEntries.id, journalLines.entryId))
		.where(
			and(
				eq(journalLines.accountCode, '1020'),
				gte(journalEntries.postedAt, startOfBaghdadDay(now))
			)
		);
	const moveToday = Number(custodyMove?.debit ?? 0) - Number(custodyMove?.credit ?? 0);
	const prevCustody = custodyTotal - moveToday;

	return {
		range,
		from,
		to,
		kpis: {
			revenueInRange: revenue,
			revenueDeltaPct: pctDelta(revenue, prevRevenue),
			revenuePrev: prevRevenue,
			totalDebit: totals.debit,
			totalCredit: totals.credit,
			custodyTotal,
			custodyDeltaPct: pctDelta(custodyTotal, prevCustody),
			custodyMoveToday: moveToday,
			merchantPayableTotal,
			entriesCount: entryList.length,
			entriesTotal: Number(entriesTotalRow[0]?.n ?? entryList.length)
		},
		entries: entryList,
		trial,
		trialTotals: totals,
		selectedEntry: selected,
		custodies: custodyList,
		lastPostedAt: lastEntry?.postedAt ?? null,
		todayShipments: Number(todayShipmentsRow[0]?.n ?? 0),
		branchesCount: Number(branchesCountRow[0]?.n ?? 0),
		couriersOnShift: Number(shiftRow[0]?.n ?? 0)
	};
}

/* ------------------------------------------------------------------ */
/* Dispatch board                                                      */
/* ------------------------------------------------------------------ */

export type DispatchCard = {
	id: string;
	code: string;
	status: ShipmentStatus;
	statusLabel: string;
	codAmount: number;
	areaName: string;
	merchantName: string;
	recipientName: string;
	courierId: string | null;
	courierName: string;
	failureReason: string;
	ageMs: number;
	createdAt: number;
	escalated: boolean;
	escalationReason: string;
	escalationNote: string;
};

export type DispatchColumnView = {
	key: DispatchColumnKey;
	title: string;
	count: number;
	totalCod: number;
	cards: DispatchCard[];
};

export type DispatchCourierView = {
	id: string;
	code: string;
	name: string;
	status: string;
	load: number;
	capacity: number;
	custody: number;
	branchId: string;
	branchName: string;
};

export type DispatchBoard = {
	branchId: string | null;
	branchName: string;
	branches: BranchOption[];
	pendingCount: number;
	columns: DispatchColumnView[];
	couriers: DispatchCourierView[];
	now: number;
};

const DISPATCH_STATUSES: ShipmentStatus[] = DISPATCH_COLUMNS.flatMap((c) => [...c.statuses]);

export async function getDispatchBoard(db: Db, branchId?: string | null): Promise<DispatchBoard> {
	const now = Date.now();
	const branchOptions = await listBranchOptions(db);
	const scopeBranch = branchId || null;

	const where = scopeBranch
		? and(inArray(shipments.status, DISPATCH_STATUSES), eq(shipments.branchId, scopeBranch))
		: inArray(shipments.status, DISPATCH_STATUSES);

	const rows = await db
		.select({
			shipment: shipments,
			merchantName: merchants.name,
			areaName: areas.name,
			courierName: couriers.name
		})
		.from(shipments)
		.leftJoin(merchants, eq(merchants.id, shipments.merchantId))
		.leftJoin(areas, eq(areas.id, shipments.areaId))
		.leftJoin(couriers, eq(couriers.id, shipments.assignedCourierId))
		.where(where)
		.orderBy(desc(shipments.createdAt))
		.limit(500);

	const escalations = await openEscalations(db);
	const cards: DispatchCard[] = rows.map((r) => {
		const status = isShipmentStatus(r.shipment.status) ? r.shipment.status : 'registered';
		return {
			id: r.shipment.id,
			code: r.shipment.code,
			status,
			statusLabel: statusLabel(status),
			codAmount: r.shipment.codAmount,
			areaName: r.areaName ?? '',
			merchantName: r.merchantName ?? '',
			recipientName: r.shipment.recipientName,
			courierId: r.shipment.assignedCourierId,
			courierName: r.courierName ?? '',
			failureReason: r.shipment.failureReason ?? '',
			ageMs: Math.max(0, now - r.shipment.createdAt),
			createdAt: r.shipment.createdAt,
			escalated: escalations.has(r.shipment.id),
			escalationReason: escalations.get(r.shipment.id)?.label ?? '',
			escalationNote: escalations.get(r.shipment.id)?.note ?? ''
		};
	});

	const columns: DispatchColumnView[] = DISPATCH_COLUMNS.map((col) => {
		// An escalated row is a row the manager has been asked about, so it goes above the rest of
		// its column and stays there until the flag is cleared; the query already ordered by age.
		const own = cards
			.filter((c) => dispatchColumnFor(c.status) === col.key)
			.sort((a, b) => Number(b.escalated) - Number(a.escalated));
		return {
			key: col.key,
			title: col.title,
			count: own.length,
			totalCod: own.reduce((s, c) => s + c.codAmount, 0),
			cards: own
		};
	});

	const custody = await getCourierCustody(db);
	const courierRows = await db
		.select({ courier: couriers, branchName: branches.name })
		.from(couriers)
		.leftJoin(branches, eq(branches.id, couriers.branchId))
		.where(scopeBranch ? eq(couriers.branchId, scopeBranch) : sql`1 = 1`)
		.orderBy(asc(couriers.code));

	const loads = new Map<string, number>();
	for (const c of cards) {
		if (c.status === 'out_for_delivery' && c.courierId) {
			loads.set(c.courierId, (loads.get(c.courierId) ?? 0) + 1);
		}
	}

	const courierViews: DispatchCourierView[] = courierRows.map(({ courier, branchName }) => ({
		id: courier.id,
		code: courier.code,
		name: courier.name,
		status: courier.status,
		load: loads.get(courier.id) ?? 0,
		capacity: courier.capacity,
		custody: custody.get(courier.id) ?? 0,
		branchId: courier.branchId,
		branchName: branchName ?? ''
	}));

	const activeBranch = branchOptions.find((b) => b.id === scopeBranch);
	return {
		branchId: scopeBranch,
		branchName: activeBranch ? `${activeBranch.city} · ${activeBranch.name}` : 'كل الفروع',
		branches: branchOptions,
		pendingCount: columns.reduce((s, c) => s + c.count, 0),
		columns,
		couriers: courierViews,
		now
	};
}

/* ------------------------------------------------------------------ */
/* Live map                                                            */
/* ------------------------------------------------------------------ */

export type LiveShipmentCard = {
	id: string;
	code: string;
	areaName: string;
	codAmount: number;
	ageMs: number;
	status: ShipmentStatus;
	statusLabel: string;
	tone: StatusTone;
};

export type LiveCourier = {
	id: string;
	code: string;
	name: string;
	status: string;
	zone: string;
	lat: number;
	lng: number;
	lastPingAt: number;
	load: number;
	capacity: number;
	branchName: string;
	city: string;
	custody: number;
	shipments: LiveShipmentCard[];
};

export type LiveBoard = {
	couriers: LiveCourier[];
	onRouteCount: number;
	lastUpdatedAt: number;
	custodyTotal: number;
	areaLabels: { id: string; name: string; lat: number; lng: number; city: string }[];
};

export async function getLiveBoard(db: Db, branchId?: string | null): Promise<LiveBoard> {
	const now = Date.now();
	const scopeBranch = branchId || null;
	const [courierRows, custodyByCourier] = await Promise.all([
		db
			.select({ courier: couriers, branchName: branches.name, city: branches.city })
			.from(couriers)
			.leftJoin(branches, eq(branches.id, couriers.branchId))
			.where(scopeBranch ? eq(couriers.branchId, scopeBranch) : sql`1 = 1`)
			.orderBy(asc(couriers.code)),
		getCourierCustody(db)
	]);

	const activeRows = await db
		.select({
			shipment: shipments,
			areaName: areas.name
		})
		.from(shipments)
		.leftJoin(areas, eq(areas.id, shipments.areaId))
		.where(inArray(shipments.status, ['out_for_delivery', 'failed_delivery']))
		.orderBy(desc(shipments.createdAt));

	const byCourier = new Map<string, LiveShipmentCard[]>();
	for (const r of activeRows) {
		const cid = r.shipment.assignedCourierId;
		if (!cid) continue;
		const status = isShipmentStatus(r.shipment.status) ? r.shipment.status : 'out_for_delivery';
		const card: LiveShipmentCard = {
			id: r.shipment.id,
			code: r.shipment.code,
			areaName: r.areaName ?? '',
			codAmount: r.shipment.codAmount,
			ageMs: Math.max(0, now - r.shipment.createdAt),
			status,
			statusLabel: statusLabel(status),
			tone: statusTone(status)
		};
		const list = byCourier.get(cid) ?? [];
		list.push(card);
		byCourier.set(cid, list);
	}

	const list: LiveCourier[] = courierRows
		.filter(({ courier }) => {
			const own = byCourier.get(courier.id) ?? [];
			return courier.status !== 'offline' || own.length > 0;
		})
		.map(({ courier, branchName, city }) => {
			const own = (byCourier.get(courier.id) ?? []).filter((s) => s.status === 'out_for_delivery');
			return {
				id: courier.id,
				code: courier.code,
				name: courier.name,
				status: courier.status,
				zone: courier.zone,
				lat: courier.lat,
				lng: courier.lng,
				lastPingAt: courier.lastPingAt,
				load: own.length,
				capacity: courier.capacity,
				branchName: branchName ?? '',
				city: city ?? '',
				custody: custodyByCourier.get(courier.id) ?? 0,
				shipments: own
			};
		});

	const areaRows = await db
		.select({ id: areas.id, name: areas.name, lat: areas.lat, lng: areas.lng, city: areas.city })
		.from(areas)
		.orderBy(asc(areas.id));

	const lastUpdatedAt = list.reduce((max, c) => Math.max(max, c.lastPingAt), 0) || now;
	return {
		couriers: list,
		onRouteCount: list.filter((c) => c.shipments.length > 0).length,
		lastUpdatedAt,
		custodyTotal: list.reduce((sum, c) => sum + c.custody, 0),
		areaLabels: areaRows
	};
}

/* ------------------------------------------------------------------ */
/* Branch board                                                        */
/* ------------------------------------------------------------------ */

export type BranchTableRow = {
	id: string;
	code: string;
	merchantName: string;
	areaName: string;
	recipientName: string;
	codAmount: number;
	status: ShipmentStatus;
	statusLabel: string;
	tone: StatusTone;
	nextStep: string;
	createdAt: number;
};

export type BranchBoard = {
	branch: BranchRow;
	managerName: string;
	day: 'today' | 'yesterday';
	dayStart: number;
	dayEnd: number;
	couriers: {
		id: string;
		code: string;
		name: string;
		status: string;
		custody: number;
		shipmentsOut: number;
	}[];
	kpis: {
		cash: number;
		insideBranch: number;
		withCouriers: number;
		awaitingPickup: number;
	};
	table: BranchTableRow[];
	counts: { all: number; inside: number; returned: number };
	reconcile: {
		/** ledger balance of branch cash (1010) before the shown day */
		opening: number;
		/** all debits to 1010 on the shown day */
		inflow: number;
		/** all credits to 1010 on the shown day */
		outflow: number;
		/**
		 * opening + inflow - outflow: the ledger balance at the end of the shown day.
		 * There is no physical cash count in the system, so there is deliberately no
		 * "difference"/variance field: comparing this to kpis.cash (the same ledger,
		 * all-time) would be a tautology dressed as a reconciliation verdict.
		 */
		ledgerAtDayEnd: number;
		computedAt: number;
	};
	now: number;
};

export async function getBranchBoard(
	db: Db,
	branchId: string,
	day: 'today' | 'yesterday' = 'today'
): Promise<BranchBoard | null> {
	const now = Date.now();
	const [branch] = await db.select().from(branches).where(eq(branches.id, branchId)).limit(1);
	if (!branch) return null;

	const dayStart = startOfBaghdadDay(day === 'yesterday' ? now - DAY_MS : now);
	const dayEnd = dayStart + DAY_MS;

	const [custody, courierRows, rows] = await Promise.all([
		getCourierCustody(db),
		db.select().from(couriers).where(eq(couriers.branchId, branchId)).orderBy(asc(couriers.code)),
		db
			.select({
				shipment: shipments,
				merchantName: merchants.name,
				areaName: areas.name
			})
			.from(shipments)
			.leftJoin(merchants, eq(merchants.id, shipments.merchantId))
			.leftJoin(areas, eq(areas.id, shipments.areaId))
			.where(eq(shipments.branchId, branchId))
			.orderBy(desc(shipments.createdAt))
			.limit(300)
	]);

	const table: BranchTableRow[] = rows.map((r) => {
		const status = isShipmentStatus(r.shipment.status) ? r.shipment.status : 'registered';
		return {
			id: r.shipment.id,
			code: r.shipment.code,
			merchantName: r.merchantName ?? '',
			areaName: r.areaName ?? '',
			recipientName: r.shipment.recipientName,
			codAmount: r.shipment.codAmount,
			status,
			statusLabel: statusLabel(status),
			tone: statusTone(status),
			nextStep: nextStepLabel(status),
			createdAt: r.shipment.createdAt
		};
	});

	const inside = table.filter((t) =>
		['picked_up', 'at_branch', 'arrived_branch'].includes(t.status)
	).length;
	const returned = table.filter((t) =>
		['failed_delivery', 'returned_to_branch', 'out_for_return', 'returned'].includes(t.status)
	).length;
	const awaiting = table.filter((t) => t.status === 'registered').length;
	const outByCourier = new Map<string, number>();
	for (const r of rows) {
		if (r.shipment.status === 'out_for_delivery' && r.shipment.assignedCourierId) {
			outByCourier.set(
				r.shipment.assignedCourierId,
				(outByCourier.get(r.shipment.assignedCourierId) ?? 0) + 1
			);
		}
	}

	// Cash reconciliation from the ledger (account 1010) for this branch.
	const cashRows = await db
		.select({
			postedAt: journalEntries.postedAt,
			debit: journalLines.debit,
			credit: journalLines.credit
		})
		.from(journalLines)
		.innerJoin(journalEntries, eq(journalEntries.id, journalLines.entryId))
		.where(and(eq(journalLines.accountCode, '1010'), eq(journalLines.branchId, branchId)));

	let opening = 0;
	let inflow = 0;
	let outflow = 0;
	let cash = 0;
	for (const r of cashRows) {
		cash += r.debit - r.credit;
		if (r.postedAt < dayStart) {
			opening += r.debit - r.credit;
		} else if (r.postedAt < dayEnd) {
			inflow += r.debit;
			outflow += r.credit;
		}
	}

	return {
		branch,
		managerName: branch.managerName,
		day,
		dayStart,
		dayEnd,
		couriers: courierRows.map((c) => ({
			id: c.id,
			code: c.code,
			name: c.name,
			status: c.status,
			custody: custody.get(c.id) ?? 0,
			shipmentsOut: outByCourier.get(c.id) ?? 0
		})),
		kpis: {
			cash,
			insideBranch: inside,
			withCouriers: outByCourier.size ? [...outByCourier.values()].reduce((s, n) => s + n, 0) : 0,
			awaitingPickup: awaiting
		},
		table,
		counts: { all: table.length, inside, returned },
		reconcile: {
			opening,
			inflow,
			outflow,
			ledgerAtDayEnd: opening + inflow - outflow,
			computedAt: now
		},
		now
	};
}

/* ------------------------------------------------------------------ */
/* Reports                                                             */
/* ------------------------------------------------------------------ */

export type ReportsPage = {
	days: number;
	from: number;
	to: number;
	kpis: {
		deliveryRate: number;
		/** null when the previous period has no shipments: no baseline, no delta */
		deliveryRateDeltaPts: number | null;
		avgDeliveryHours: number;
		/** null when either period has no timed delivery to average */
		avgDeliveryDeltaHours: number | null;
		avgCod: number;
		failureRate: number;
		failureRateDeltaPts: number | null;
		totalShipments: number;
		deliveredCount: number;
		prevTotalShipments: number;
	};
	daily: { key: string; label: string; dateMs: number; registered: number; delivered: number }[];
	branches: {
		id: string;
		name: string;
		shipments: number;
		delivered: number;
		failed: number;
		rate: number;
		cod: number;
	}[];
	areas: { name: string; count: number; sharePct: number }[];
	merchants: {
		id: string;
		name: string;
		shipments: number;
		payable: number;
		deliveryRate: number;
	}[];
};

type PeriodStats = {
	total: number;
	delivered: number;
	failed: number;
	avgDeliveryHours: number;
	/** shipments the average is actually over (delivered_at not null) */
	avgSample: number;
	cod: number;
};

async function periodStats(
	db: Db,
	from: number,
	to: number,
	branchId?: string | null
): Promise<PeriodStats> {
	const where = branchId
		? and(
				gte(shipments.createdAt, from),
				lt(shipments.createdAt, to),
				eq(shipments.branchId, branchId)
			)
		: and(gte(shipments.createdAt, from), lt(shipments.createdAt, to));
	const [row] = await db
		.select({
			total: sql<number>`count(*)`,
			delivered: sql<number>`sum(case when ${shipments.status} = 'delivered' then 1 else 0 end)`,
			failed: sql<number>`sum(case when ${shipments.status} = 'failed_delivery' then 1 else 0 end)`,
			avgHours: sql<number>`coalesce(avg(case when ${shipments.deliveredAt} is not null then (${shipments.deliveredAt} - ${shipments.createdAt}) / 3600000.0 end), 0)`,
		avgSample: sql<number>`sum(case when ${shipments.deliveredAt} is not null then 1 else 0 end)`,
			cod: sql<number>`coalesce(sum(case when ${shipments.status} = 'delivered' then ${shipments.codAmount} else 0 end), 0)`
		})
		.from(shipments)
		.where(where);
	return {
		total: Number(row?.total ?? 0),
		delivered: Number(row?.delivered ?? 0),
		failed: Number(row?.failed ?? 0),
		avgDeliveryHours: Number(row?.avgHours ?? 0),
		avgSample: Number(row?.avgSample ?? 0),
		cod: Number(row?.cod ?? 0)
	};
}

export async function getReportsPage(
	db: Db,
	days: number = 14,
	branchId?: string | null
): Promise<ReportsPage> {
	const span = days === 7 || days === 30 ? days : 14;
	const now = Date.now();
	const from = startOfBaghdadDay(addBaghdadDays(now, -(span - 1)));
	const to = now + 1;
	const prevFrom = from - span * DAY_MS;
	const scopeBranch = branchId || null;

	const [cur, prev, payableMap, branchRows, merchantRows] = await Promise.all([
		periodStats(db, from, to, scopeBranch),
		periodStats(db, prevFrom, from, scopeBranch),
		getMerchantCodPayable(db),
		db.select().from(branches).orderBy(asc(branches.id)),
		db.select().from(merchants).orderBy(asc(merchants.id))
	]);

	const curRate = cur.total > 0 ? (cur.delivered / cur.total) * 100 : 0;
	const prevRate = prev.total > 0 ? (prev.delivered / prev.total) * 100 : 0;
	const curFail = cur.total > 0 ? (cur.failed / cur.total) * 100 : 0;
	const prevFail = prev.total > 0 ? (prev.failed / prev.total) * 100 : 0;

	const dailyRows = await db
		.select({
			createdAt: shipments.createdAt,
			status: shipments.status,
			deliveredAt: shipments.deliveredAt
		})
		.from(shipments)
		.where(
			scopeBranch
				? and(gte(shipments.createdAt, from), eq(shipments.branchId, scopeBranch))
				: gte(shipments.createdAt, from)
		);
	const dayMap = new Map<string, { registered: number; delivered: number }>();
	for (let i = 0; i < span; i++) {
		const d = from + i * DAY_MS;
		dayMap.set(baghdadDateKey(d), { registered: 0, delivered: 0 });
	}
	for (const r of dailyRows) {
		const key = baghdadDateKey(r.createdAt);
		const bucket = dayMap.get(key);
		if (bucket) {
			bucket.registered += 1;
			if (r.status === 'delivered') bucket.delivered += 1;
		}
	}
	const daily = Array.from({ length: span }, (_, i) => {
		const dateMs = from + i * DAY_MS;
		const key = baghdadDateKey(dateMs);
		const bucket = dayMap.get(key) ?? { registered: 0, delivered: 0 };
		return {
			key,
			label: formatDayMonth(dateMs),
			dateMs,
			registered: bucket.registered,
			delivered: bucket.delivered
		};
	});

	const branchStats = await Promise.all(
		branchRows
			.filter((b) => !scopeBranch || b.id === scopeBranch)
			.map(async (b) => {
				const s = await periodStats(db, from, to, b.id);
				return {
					id: b.id,
					name: b.name,
					shipments: s.total,
					delivered: s.delivered,
					failed: s.failed,
					rate: s.total > 0 ? Math.round((s.delivered / s.total) * 1000) / 10 : 0,
					cod: s.cod
				};
			})
	);
	branchStats.sort((a, b) => b.shipments - a.shipments);

	const areaRows = await db
		.select({
			name: areas.name,
			count: sql<number>`count(${shipments.id})`
		})
		.from(shipments)
		.innerJoin(areas, eq(areas.id, shipments.areaId))
		.where(
			scopeBranch
				? and(gte(shipments.createdAt, from), eq(shipments.branchId, scopeBranch))
				: gte(shipments.createdAt, from)
		)
		.groupBy(areas.id, areas.name)
		.orderBy(desc(sql`count(${shipments.id})`))
		.limit(8);
	const areaTotal = areaRows.reduce((s, a) => s + Number(a.count), 0);
	const areaList = areaRows.map((a) => ({
		name: a.name,
		count: Number(a.count),
		sharePct: areaTotal > 0 ? Math.round((Number(a.count) / areaTotal) * 1000) / 10 : 0
	}));

	const merchantStats = await Promise.all(
		merchantRows.map(async (m) => {
			const [row] = await db
				.select({
					total: sql<number>`count(*)`,
					delivered: sql<number>`sum(case when ${shipments.status} = 'delivered' then 1 else 0 end)`
				})
				.from(shipments)
				.where(
					scopeBranch
						? and(
								gte(shipments.createdAt, from),
								eq(shipments.merchantId, m.id),
								eq(shipments.branchId, scopeBranch)
							)
						: and(gte(shipments.createdAt, from), eq(shipments.merchantId, m.id))
				);
			const total = Number(row?.total ?? 0);
			const delivered = Number(row?.delivered ?? 0);
			return {
				id: m.id,
				name: m.name,
				shipments: total,
				payable: payableMap.get(m.id) ?? 0,
				deliveryRate: total > 0 ? Math.round((delivered / total) * 1000) / 10 : 0
			};
		})
	);
	merchantStats.sort((a, b) => b.shipments - a.shipments);

	return {
		days: span,
		from,
		to,
		kpis: {
			deliveryRate: Math.round(curRate * 10) / 10,
			deliveryRateDeltaPts:
				prev.total > 0 ? Math.round((curRate - prevRate) * 10) / 10 : null,
			avgDeliveryHours: Math.round(cur.avgDeliveryHours * 10) / 10,
			avgDeliveryDeltaHours:
				prev.avgSample > 0 && cur.avgSample > 0
					? Math.round((cur.avgDeliveryHours - prev.avgDeliveryHours) * 10) / 10
					: null,
			avgCod: cur.delivered > 0 ? Math.round(cur.cod / cur.delivered) : 0,
			failureRate: Math.round(curFail * 10) / 10,
			failureRateDeltaPts: prev.total > 0 ? Math.round((curFail - prevFail) * 10) / 10 : null,
			totalShipments: cur.total,
			deliveredCount: cur.delivered,
			prevTotalShipments: prev.total
		},
		daily,
		branches: branchStats,
		areas: areaList,
		merchants: merchantStats
	};
}

/* ------------------------------------------------------------------ */
/* Notifications inbox                                                 */
/* ------------------------------------------------------------------ */

export type NotificationFilter = 'all' | 'failed' | 'pending' | 'sent';

export type NotificationItem = {
	id: string;
	msgId: string;
	channel: string;
	recipient: string;
	recipientName: string;
	templateKey: string;
	templateName: string;
	body: string;
	status: 'sent' | 'failed' | 'pending' | 'sending';
	attempts: number;
	lastError: string | null;
	createdAt: number;
	sentAt: number | null;
	shipmentCode: string;
	/** null means the operator has not read it in the inbox yet */
	readAt: number | null;
};

export type NotificationAttemptView = {
	id: string;
	attemptNo: number;
	status: string;
	error: string | null;
	response: string;
	createdAt: number;
};

export type NotificationsPage = {
	filter: NotificationFilter;
	items: NotificationItem[];
	total: number;
	unread: number;
	counts: { all: number; failed: number; pending: number; sent: number };
	kpis: {
		today: number;
		todayDeltaPct: number;
		/** yesterday's counts, so the screen only draws a delta it can name a baseline for */
		yesterday: number;
		yesterdayFailed: number;
		sentToday: number;
		sentRate: number;
		failed: number;
		failedDelta: number;
		pending: number;
	};
	templates: (typeof notificationTemplates.$inferSelect)[];
	channels: { key: string; label: string; status: string }[];
	selected: NotificationItem | null;
	attempts: NotificationAttemptView[];
};

export async function getNotificationsPage(
	db: Db,
	opts: { filter?: string; selectedId?: string | null } = {}
): Promise<NotificationsPage> {
	const now = Date.now();
	const filter: NotificationFilter = ['all', 'failed', 'pending', 'sent'].includes(
		opts.filter ?? ''
	)
		? (opts.filter as NotificationFilter)
		: 'all';
	const todayStart = startOfBaghdadDay(now);
	const yesterdayStart = todayStart - DAY_MS;

	const [rows, templates, countsRow, todayRow, sentTodayRow, ydayRow] = await Promise.all([
		db
			.select({ notification: notifications, shipmentCode: shipments.code })
			.from(notifications)
			.leftJoin(shipments, eq(shipments.id, notifications.shipmentId))
			.orderBy(desc(notifications.createdAt))
			.limit(300),
		db.select().from(notificationTemplates).orderBy(asc(notificationTemplates.key)),
		db
			.select({
				status: notifications.status,
				n: sql<number>`count(*)`
			})
			.from(notifications)
			.groupBy(notifications.status),
		db
			.select({ n: sql<number>`count(*)` })
			.from(notifications)
			.where(gte(notifications.createdAt, todayStart)),
		db
			.select({ n: sql<number>`count(*)` })
			.from(notifications)
			.where(and(gte(notifications.createdAt, todayStart), eq(notifications.status, 'sent'))),
		db
			.select({ n: sql<number>`count(*)` })
			.from(notifications)
			.where(
				and(gte(notifications.createdAt, yesterdayStart), lt(notifications.createdAt, todayStart))
			)
	]);

	const allItems: NotificationItem[] = rows.map(({ notification: n, shipmentCode }) => ({
		id: n.id,
		msgId: n.msgId,
		channel: n.channel,
		recipient: n.recipient,
		recipientName: n.recipientName,
		templateKey: n.templateKey,
		templateName: n.templateName,
		body: n.body,
		status: n.status,
		attempts: n.attempts,
		lastError: n.lastError,
		createdAt: n.createdAt,
		sentAt: n.sentAt,
		shipmentCode: shipmentCode ?? '',
		readAt: n.readAt ?? null
	}));

	const countBy = (s: string): number => Number(countsRow.find((c) => c.status === s)?.n ?? 0);
	const counts = {
		all: countBy('sent') + countBy('failed') + countBy('pending'),
		failed: countBy('failed'),
		pending: countBy('pending'),
		sent: countBy('sent')
	};
	const items = filter === 'all' ? allItems : allItems.filter((i) => i.status === filter);
	const unread = allItems.filter((i) => i.readAt === null).length;

	const selected = opts.selectedId
		? (allItems.find((i) => i.id === opts.selectedId) ?? null)
		: (items[0] ?? null);
	const attempts: NotificationAttemptView[] = selected
		? (
				await db
					.select()
					.from(notificationAttempts)
					.where(eq(notificationAttempts.notificationId, selected.id))
					.orderBy(desc(notificationAttempts.createdAt))
			).map((a) => ({
				id: a.id,
				attemptNo: a.attemptNo,
				status: a.status,
				error: a.error,
				response: a.response,
				createdAt: a.createdAt
			}))
		: [];

	const today = Number(todayRow[0]?.n ?? 0);
	const sentToday = Number(sentTodayRow[0]?.n ?? 0);
	const yday = Number(ydayRow[0]?.n ?? 0);

	const todayFailedRow = await db
		.select({ n: sql<number>`count(*)` })
		.from(notifications)
		.where(and(gte(notifications.createdAt, todayStart), eq(notifications.status, 'failed')));
	const ydayFailedRow = await db
		.select({ n: sql<number>`count(*)` })
		.from(notifications)
		.where(
			and(
				gte(notifications.createdAt, yesterdayStart),
				lt(notifications.createdAt, todayStart),
				eq(notifications.status, 'failed')
			)
		);
	const todayFailed = Number(todayFailedRow[0]?.n ?? 0);
	const ydayFailed = Number(ydayFailedRow[0]?.n ?? 0);

	const channels = [
		{ key: 'sms', label: 'SMS', status: 'مفعل' },
		{ key: 'whatsapp', label: 'WhatsApp', status: 'مفعل' },
		{
			key: 'webhook',
			label: 'Webhook',
			status: counts.failed > 0 ? 'فشل جزئي' : 'مفعل'
		}
	];

	return {
		filter,
		items,
		total: counts[filter],
		unread,
		counts,
		kpis: {
			today,
			todayDeltaPct: pctDelta(today, yday),
			yesterday: yday,
			yesterdayFailed: ydayFailed,
			sentToday,
			sentRate: today > 0 ? Math.round((sentToday / today) * 1000) / 10 : 0,
			failed: counts.failed,
			failedDelta: todayFailed - ydayFailed,
			pending: counts.pending
		},
		templates,
		channels,
		selected,
		attempts
	};
}

/* ------------------------------------------------------------------ */
/* Webhooks                                                            */
/* ------------------------------------------------------------------ */

export type WebhookEndpointView = typeof webhookEndpoints.$inferSelect & {
	totalDeliveries: number;
	successDeliveries: number;
	successRate: number;
	lastDeliveryAt: number | null;
};

export type WebhookDeliveryView = typeof webhookDeliveries.$inferSelect & {
	endpointName: string;
};

export type WebhooksPage = {
	endpoints: WebhookEndpointView[];
	deliveries: WebhookDeliveryView[];
	totalDeliveries: number;
	events: { key: string; label: string }[];
};

export async function getWebhooksPage(db: Db, filter?: string | null): Promise<WebhooksPage> {
	const [endpointRows, statsRows, deliveryRows, totalRow] = await Promise.all([
		db.select().from(webhookEndpoints).orderBy(asc(webhookEndpoints.createdAt)),
		db
			.select({
				endpointId: webhookDeliveries.endpointId,
				total: sql<number>`count(*)`,
				success: sql<number>`sum(case when ${webhookDeliveries.status} = 'success' then 1 else 0 end)`,
				last: sql<number>`max(${webhookDeliveries.createdAt})`
			})
			.from(webhookDeliveries)
			.groupBy(webhookDeliveries.endpointId),
		db
			.select({ delivery: webhookDeliveries, endpointName: webhookEndpoints.name })
			.from(webhookDeliveries)
			.leftJoin(webhookEndpoints, eq(webhookEndpoints.id, webhookDeliveries.endpointId))
			.orderBy(desc(webhookDeliveries.createdAt))
			.limit(80),
		db.select({ n: sql<number>`count(*)` }).from(webhookDeliveries)
	]);

	const statsMap = new Map(statsRows.map((s) => [s.endpointId, s]));
	const endpoints: WebhookEndpointView[] = endpointRows.map((ep) => {
		const s = statsMap.get(ep.id);
		const total = Number(s?.total ?? 0);
		const success = Number(s?.success ?? 0);
		return {
			...ep,
			totalDeliveries: total,
			successDeliveries: success,
			successRate: total > 0 ? Math.round((success / total) * 1000) / 10 : 0,
			lastDeliveryAt: s?.last ? Number(s.last) : ep.lastDeliveryAt
		};
	});

	let deliveries: WebhookDeliveryView[] = deliveryRows.map((d) => ({
		...d.delivery,
		endpointName: d.endpointName ?? ''
	}));
	if (filter === 'failed') deliveries = deliveries.filter((d) => d.status !== 'success');

	return {
		endpoints,
		deliveries,
		totalDeliveries: Number(totalRow[0]?.n ?? 0),
		events: WEBHOOK_EVENTS.map((key) => ({
			key,
			label: WEBHOOK_EVENT_LABELS[key] ?? key
		}))
	};
}

/* ------------------------------------------------------------------ */
/* API keys                                                            */
/* ------------------------------------------------------------------ */

export type ApiKeysPage = {
	keys: (typeof apiKeys.$inferSelect)[];
	counts: { all: number; active: number; revoked: number };
};

export async function getApiKeysPage(db: Db): Promise<ApiKeysPage> {
	const keys = await db.select().from(apiKeys).orderBy(desc(apiKeys.createdAt));
	return {
		keys,
		counts: {
			all: keys.length,
			active: keys.filter((k) => k.status === 'active').length,
			revoked: keys.filter((k) => k.status === 'revoked').length
		}
	};
}

/* ------------------------------------------------------------------ */
/* Audit log                                                           */
/* ------------------------------------------------------------------ */

export type AuditPage = {
	events: (typeof auditEvents.$inferSelect)[];
	total: number;
	filtered: number;
	counts: { all: number; shipment: number; money: number; login: number; system: number };
	q: string;
	category: string;
};

export async function getAuditPage(
	db: Db,
	opts: { q?: string; category?: string; limit?: number } = {}
): Promise<AuditPage> {
	const q = (opts.q ?? '').trim();
	const category = (['shipment', 'money', 'login', 'system'] as const).find(
		(c) => c === opts.category
	);
	const limit = Math.min(Math.max(opts.limit ?? 100, 1), 300);

	const countRows = await db
		.select({ category: auditEvents.category, n: sql<number>`count(*)` })
		.from(auditEvents)
		.groupBy(auditEvents.category);
	const counts = {
		all: countRows.reduce((s, c) => s + Number(c.n), 0),
		shipment: Number(countRows.find((c) => c.category === 'shipment')?.n ?? 0),
		money: Number(countRows.find((c) => c.category === 'money')?.n ?? 0),
		login: Number(countRows.find((c) => c.category === 'login')?.n ?? 0),
		system: Number(countRows.find((c) => c.category === 'system')?.n ?? 0)
	};

	const conditions: SQL[] = [];
	if (category) conditions.push(eq(auditEvents.category, category));
	if (q) {
		const pattern = `%${q}%`;
		const search = or(
			like(auditEvents.title, pattern),
			like(auditEvents.actorName, pattern),
			like(auditEvents.note, pattern),
			like(auditEvents.eventCode, pattern)
		);
		if (search) conditions.push(search);
	}
	const where = conditions.length > 0 ? and(...conditions) : undefined;

	const [events, filteredRow] = await Promise.all([
		db.select().from(auditEvents).where(where).orderBy(desc(auditEvents.createdAt)).limit(limit),
		db
			.select({ n: sql<number>`count(*)` })
			.from(auditEvents)
			.where(where)
	]);

	return {
		events,
		total: counts.all,
		filtered: Number(filteredRow[0]?.n ?? 0),
		counts,
		q,
		category: category ?? 'all'
	};
}

/* ------------------------------------------------------------------ */
/* Merchant portal                                                     */
/* ------------------------------------------------------------------ */

export type MerchantShipmentRow = {
	id: string;
	code: string;
	recipientName: string;
	areaName: string;
	codAmount: number;
	totalFee: number;
	status: ShipmentStatus;
	statusLabel: string;
	tone: StatusTone;
	trackingToken: string;
	createdAt: number;
};

export type MerchantBoard = {
	merchant: MerchantRow;
	branchName: string;
	areas: { id: string; name: string }[];
	kpis: {
		payable: number;
		monthShipments: number;
		prevMonthShipments: number;
		monthDeltaPct: number;
		inTransit: number;
		delivered: number;
		deliveryRate: number;
	};
	shipments: MerchantShipmentRow[];
	totalShipments: number;
	counts: { all: number; inTransit: number; returned: number };
	pickups: {
		id: string;
		shipmentCount: number;
		area: string;
		address: string;
		windowStart: number;
		windowEnd: number;
		status: string;
		note: string;
		createdAt: number;
	}[];
	wallet: {
		monthLabel: string;
		/**
		 * Two different collections, kept apart: COD of shipments created this month that are
		 * delivered now, vs COD inside settlements created this month and already paid. The old
		 * single totalCollected silently fell back from one to the other when the first was 0.
		 */
		collectedDeliveredThisMonth: number;
		collectedInPaidSettlementsThisMonth: number;
		/** total fees of shipments created this month, whatever their current status */
		deliveryFees: number;
		/** net of settlements created this month and paid */
		settlementsPaid: number;
		/** ledger payable right now, all periods */
		payable: number;
	};
	settlements: {
		id: string;
		code: string;
		periodStart: number;
		periodEnd: number;
		shipmentCount: number;
		codCollected: number;
		fees: number;
		netPayable: number;
		status: string;
		paidAt: number | null;
	}[];
};

const IN_TRANSIT_STATUSES: ShipmentStatus[] = [
	'registered',
	'picked_up',
	'at_branch',
	'in_transit',
	'arrived_branch',
	'out_for_delivery'
];
const RETURNED_STATUSES: ShipmentStatus[] = [
	'failed_delivery',
	'returned_to_branch',
	'out_for_return',
	'returned'
];

export async function getMerchantBoard(db: Db, merchantId: string): Promise<MerchantBoard | null> {
	const [merchant] = await db.select().from(merchants).where(eq(merchants.id, merchantId)).limit(1);
	if (!merchant) return null;

	const now = Date.now();
	const monthStart = startOfBaghdadMonth(now);
	const prevMonthStart = startOfBaghdadMonth(monthStart - DAY_MS);

	const [branch] = await db
		.select()
		.from(branches)
		.where(eq(branches.id, merchant.branchId))
		.limit(1);

	const [
		shipRows,
		areaRows,
		pickupRows,
		settlementRows,
		payableMap,
		monthRow,
		prevMonthRow,
		settlePaidRow,
		monthFeeRow,
		monthCollectedRow
	] = await Promise.all([
		db
			.select({ shipment: shipments, areaName: areas.name })
			.from(shipments)
			.leftJoin(areas, eq(areas.id, shipments.areaId))
			.where(eq(shipments.merchantId, merchantId))
			.orderBy(desc(shipments.createdAt))
			.limit(400),
		db.select({ id: areas.id, name: areas.name }).from(areas).orderBy(asc(areas.id)),
		db
			.select()
			.from(pickupRequests)
			.where(eq(pickupRequests.merchantId, merchantId))
			.orderBy(desc(pickupRequests.createdAt))
			.limit(30),
		db
			.select()
			.from(settlements)
			.where(eq(settlements.merchantId, merchantId))
			.orderBy(desc(settlements.createdAt))
			.limit(30),
		getMerchantCodPayable(db),
		db
			.select({ n: sql<number>`count(*)` })
			.from(shipments)
			.where(and(eq(shipments.merchantId, merchantId), gte(shipments.createdAt, monthStart))),
		db
			.select({ n: sql<number>`count(*)` })
			.from(shipments)
			.where(
				and(
					eq(shipments.merchantId, merchantId),
					gte(shipments.createdAt, prevMonthStart),
					lt(shipments.createdAt, monthStart)
				)
			),
		db
			.select({
				net: sql<number>`coalesce(sum(case when ${settlements.status} = 'paid' then ${settlements.netPayable} else 0 end), 0)`,
				collected: sql<number>`coalesce(sum(case when ${settlements.status} = 'paid' then ${settlements.codCollected} else 0 end), 0)`,
				fees: sql<number>`coalesce(sum(case when ${settlements.status} = 'paid' then ${settlements.fees} else 0 end), 0)`
			})
			.from(settlements)
			.where(and(eq(settlements.merchantId, merchantId), gte(settlements.createdAt, monthStart))),
		db
			.select({
				fees: sql<number>`coalesce(sum(${shipments.totalFee}), 0)`
			})
			.from(shipments)
			.where(and(eq(shipments.merchantId, merchantId), gte(shipments.createdAt, monthStart))),
		db
			.select({
				cod: sql<number>`coalesce(sum(${shipments.codAmount}), 0)`
			})
			.from(shipments)
			.where(
				and(
					eq(shipments.merchantId, merchantId),
					gte(shipments.createdAt, monthStart),
					eq(shipments.status, 'delivered')
				)
			)
	]);

	const shipmentRows: MerchantShipmentRow[] = shipRows.map((r) => {
		const status = isShipmentStatus(r.shipment.status) ? r.shipment.status : 'registered';
		return {
			id: r.shipment.id,
			code: r.shipment.code,
			recipientName: r.shipment.recipientName,
			areaName: r.areaName ?? '',
			codAmount: r.shipment.codAmount,
			totalFee: r.shipment.totalFee,
			status,
			statusLabel: statusLabel(status),
			tone: statusTone(status),
			trackingToken: r.shipment.trackingToken,
			createdAt: r.shipment.createdAt
		};
	});

	const monthShipments = Number(monthRow[0]?.n ?? 0);
	const prevMonthShipments = Number(prevMonthRow[0]?.n ?? 0);
	const deliveredCount = shipmentRows.filter((s) => s.status === 'delivered').length;

	return {
		merchant,
		branchName: branch?.name ?? '',
		areas: areaRows,
		kpis: {
			payable: payableMap.get(merchantId) ?? 0,
			monthShipments,
			prevMonthShipments,
			monthDeltaPct: pctDelta(monthShipments, prevMonthShipments),
			inTransit: shipmentRows.filter((s) => IN_TRANSIT_STATUSES.includes(s.status)).length,
			delivered: deliveredCount,
			deliveryRate:
				shipmentRows.length > 0 ? Math.round((deliveredCount / shipmentRows.length) * 1000) / 10 : 0
		},
		shipments: shipmentRows,
		totalShipments: shipmentRows.length,
		counts: {
			all: shipmentRows.length,
			inTransit: shipmentRows.filter((s) => IN_TRANSIT_STATUSES.includes(s.status)).length,
			returned: shipmentRows.filter((s) => RETURNED_STATUSES.includes(s.status)).length
		},
		pickups: pickupRows.map((p) => ({
			id: p.id,
			shipmentCount: p.shipmentCount,
			area: p.area,
			address: p.address,
			windowStart: p.windowStart,
			windowEnd: p.windowEnd,
			status: p.status,
			note: p.note,
			createdAt: p.createdAt
		})),
		wallet: {
			monthLabel: `${AR_MONTHS[baghdadParts(monthStart).month]} ${baghdadParts(monthStart).year}`,
			collectedDeliveredThisMonth: Number(monthCollectedRow[0]?.cod ?? 0),
			collectedInPaidSettlementsThisMonth: Number(settlePaidRow[0]?.collected ?? 0),
			deliveryFees: Number(monthFeeRow[0]?.fees ?? 0),
			settlementsPaid: Number(settlePaidRow[0]?.net ?? 0),
			payable: payableMap.get(merchantId) ?? 0
		},
		settlements: settlementRows.map((s) => ({
			id: s.id,
			code: s.code,
			periodStart: s.periodStart,
			periodEnd: s.periodEnd,
			shipmentCount: s.shipmentCount,
			codCollected: s.codCollected,
			fees: s.fees,
			netPayable: s.netPayable,
			status: s.status,
			paidAt: s.paidAt
		}))
	};
}

/* ------------------------------------------------------------------ */
/* Courier app                                                         */
/* ------------------------------------------------------------------ */

export type CourierTask = {
	id: string;
	code: string;
	recipientName: string;
	recipientPhone: string;
	recipientAddress: string;
	areaName: string;
	codAmount: number;
	totalFee: number;
	status: ShipmentStatus;
	statusLabel: string;
	tone: StatusTone;
	failureReason: string | null;
	createdAt: number;
};

export type CourierBoard = {
	courier: CourierRow;
	branchName: string;
	tasks: CourierTask[];
	nextTask: CourierTask | null;
	queue: CourierTask[];
	totalTasks: number;
	doneToday: number;
	custody: number;
	collectedToday: number;
	/** net courier-wage expense (5020) posted today for this courier */
	wageToday: number;
	deliveredToday: number;
	status: string;
};

export async function getCourierBoard(db: Db, courierId: string): Promise<CourierBoard | null> {
	const [courier] = await db.select().from(couriers).where(eq(couriers.id, courierId)).limit(1);
	if (!courier) return null;
	const now = Date.now();
	const todayStart = startOfBaghdadDay(now);

	const [branch] = await db
		.select()
		.from(branches)
		.where(eq(branches.id, courier.branchId))
		.limit(1);

	const rows = await db
		.select({ shipment: shipments, areaName: areas.name })
		.from(shipments)
		.leftJoin(areas, eq(areas.id, shipments.areaId))
		.where(eq(shipments.assignedCourierId, courierId))
		.orderBy(asc(shipments.createdAt))
		.limit(200);

	const tasks: CourierTask[] = rows
		.filter((r) => ['out_for_delivery', 'failed_delivery'].includes(r.shipment.status))
		.map((r) => {
			const status = isShipmentStatus(r.shipment.status) ? r.shipment.status : 'out_for_delivery';
			return {
				id: r.shipment.id,
				code: r.shipment.code,
				recipientName: r.shipment.recipientName,
				recipientPhone: r.shipment.recipientPhone,
				recipientAddress: r.shipment.recipientAddress,
				areaName: r.areaName ?? '',
				codAmount: r.shipment.codAmount,
				totalFee: r.shipment.totalFee,
				status,
				statusLabel: statusLabel(status),
				tone: statusTone(status),
				failureReason: r.shipment.failureReason,
				createdAt: r.shipment.createdAt
			};
		});
	const active = tasks.filter((t) => t.status === 'out_for_delivery');
	const nextTask = active[0] ?? null;
	const queue = active.slice(1);

	const [custodyMap, todayDelivered] = await Promise.all([
		getCourierCustody(db),
		db
			.select({
				n: sql<number>`count(*)`,
				cod: sql<number>`coalesce(sum(${shipments.codAmount}), 0)`
			})
			.from(shipments)
			.where(
				and(
					eq(shipments.assignedCourierId, courierId),
					eq(shipments.status, 'delivered'),
					gte(shipments.deliveredAt, todayStart)
				)
			)
	]);

	const deliveredToday = Number(todayDelivered[0]?.n ?? 0);
	// Wage actually posted today, not an estimate: net of account 5020 lines for this courier.
	// The journal fee is per destination branch (courierFeeForBranch in shipments.ts), so
	// deliveredToday * a rate picked from the courier's own branch disagreed with the ledger
	// whenever a delivery went to a long-haul destination. Reversals net out here too.
	const [wageRow] = await db
		.select({
			debit: sql<number>`coalesce(sum(${journalLines.debit}), 0)`,
			credit: sql<number>`coalesce(sum(${journalLines.credit}), 0)`
		})
		.from(journalLines)
		.innerJoin(journalEntries, eq(journalEntries.id, journalLines.entryId))
		.where(
			and(
				eq(journalLines.accountCode, '5020'),
				eq(journalLines.partyType, 'courier'),
				eq(journalLines.partyId, courierId),
				gte(journalEntries.postedAt, todayStart)
			)
		);
	const wageToday = Number(wageRow?.debit ?? 0) - Number(wageRow?.credit ?? 0);

	return {
		courier,
		branchName: branch?.name ?? '',
		tasks,
		nextTask,
		queue,
		totalTasks: tasks.length,
		doneToday: deliveredToday,
		custody: custodyMap.get(courierId) ?? 0,
		collectedToday: Number(todayDelivered[0]?.cod ?? 0),
		wageToday,
		deliveredToday,
		status: courier.status
	};
}

/* ------------------------------------------------------------------ */
/* Re-exports used by pages                                            */
/* ------------------------------------------------------------------ */

export { getTrialBalance, summarizeTrial, getMerchantCodPayable, getCourierCustody };
export const STATUS = { isShipmentStatus, statusLabel, statusTone, nextStepLabel };
export type { ShipmentStatus, StatusTone };
