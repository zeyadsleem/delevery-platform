import { and, desc, eq, gte, lte, notInArray } from 'drizzle-orm';
import type { Db } from '../db/index';
import {
	branches,
	journalEntries,
	journalLines,
	merchants,
	settlementLines,
	settlements,
	shipments
} from '../db/schema';
import { DAY_MS, startOfBaghdadDay } from '#lib/domain/clock.ts';
import { randomId } from '../domain/ids';
import {
	buildSettlementLines,
	isDuplicateDocument,
	journalStatements,
	nextEntryNo,
	validateJournalLines,
	type JournalStatements
} from '../domain/ledger';
import { recordAudit } from './audit';
import { ServiceError, type Actor } from './types';

export type Settlement = typeof settlements.$inferSelect;
export type SettlementLine = typeof settlementLines.$inferSelect;

export type SettlementListItem = Settlement & { merchantName: string };

export type SettlementDetail = {
	settlement: SettlementListItem;
	merchant: typeof merchants.$inferSelect | null;
	branch: typeof branches.$inferSelect | null;
	lines: (SettlementLine & { recipientName: string; deliveredAt: number | null })[];
	journal: {
		entry: typeof journalEntries.$inferSelect;
		lines: (typeof journalLines.$inferSelect)[];
	} | null;
};

async function merchantNames(db: Db): Promise<Map<string, string>> {
	const rows = await db.select({ id: merchants.id, name: merchants.name }).from(merchants);
	return new Map(rows.map((r) => [r.id, r.name]));
}

export async function listSettlements(
	db: Db,
	merchantId?: string | null
): Promise<SettlementListItem[]> {
	const rows = await db.select().from(settlements).orderBy(desc(settlements.createdAt));
	const names = await merchantNames(db);
	return rows
		.filter((r) => !merchantId || r.merchantId === merchantId)
		.map((r) => ({ ...r, merchantName: names.get(r.merchantId) ?? r.merchantId }));
}

export async function getSettlementByIdOrCode(
	db: Db,
	idOrCode: string
): Promise<Settlement | null> {
	const [byId] = await db.select().from(settlements).where(eq(settlements.id, idOrCode)).limit(1);
	if (byId) return byId;
	const [byCode] = await db
		.select()
		.from(settlements)
		.where(eq(settlements.code, idOrCode.trim().toUpperCase()))
		.limit(1);
	return byCode ?? null;
}

export async function getSettlementDetail(
	db: Db,
	idOrCode: string
): Promise<SettlementDetail | null> {
	const row = await getSettlementByIdOrCode(db, idOrCode);
	if (!row) return null;
	const names = await merchantNames(db);
	const [merchant] = await db
		.select()
		.from(merchants)
		.where(eq(merchants.id, row.merchantId))
		.limit(1);
	const [branch] = merchant
		? await db.select().from(branches).where(eq(branches.id, merchant.branchId)).limit(1)
		: [];
	const lineRows = await db
		.select({
			id: settlementLines.id,
			settlementId: settlementLines.settlementId,
			shipmentId: settlementLines.shipmentId,
			code: settlementLines.code,
			cod: settlementLines.cod,
			fee: settlementLines.fee,
			net: settlementLines.net,
			recipientName: shipments.recipientName,
			deliveredAt: shipments.deliveredAt
		})
		.from(settlementLines)
		.leftJoin(shipments, eq(shipments.id, settlementLines.shipmentId))
		.where(eq(settlementLines.settlementId, row.id))
		.orderBy(settlementLines.code);
	let journal: SettlementDetail['journal'] = null;
	if (row.journalEntryId) {
		const [entry] = await db
			.select()
			.from(journalEntries)
			.where(eq(journalEntries.id, row.journalEntryId))
			.limit(1);
		if (entry) {
			const lines = await db
				.select()
				.from(journalLines)
				.where(eq(journalLines.entryId, entry.id))
				.orderBy(journalLines.id);
			journal = { entry, lines };
		}
	}
	return {
		settlement: { ...row, merchantName: names.get(row.merchantId) ?? row.merchantId },
		merchant: merchant ?? null,
		branch: branch ?? null,
		lines: lineRows.map((l) => ({
			id: l.id,
			settlementId: l.settlementId,
			shipmentId: l.shipmentId,
			code: l.code,
			cod: l.cod,
			fee: l.fee,
			net: l.net,
			recipientName: l.recipientName ?? '',
			deliveredAt: l.deliveredAt ?? null
		})),
		journal
	};
}

/** Delivered shipments for a merchant in a period that are not yet on any settlement. */
export async function listSettleableShipments(
	db: Db,
	merchantId: string,
	from: number,
	to: number
): Promise<{ id: string; code: string; cod: number; fee: number; deliveredAt: number }[]> {
	const used = await db.select({ shipmentId: settlementLines.shipmentId }).from(settlementLines);
	const usedIds = used.map((u) => u.shipmentId);
	const conditions = [
		eq(shipments.merchantId, merchantId),
		eq(shipments.status, 'delivered'),
		gte(shipments.deliveredAt, from),
		lte(shipments.deliveredAt, to)
	];
	if (usedIds.length) conditions.push(notInArray(shipments.id, usedIds));
	const rows = await db
		.select({
			id: shipments.id,
			code: shipments.code,
			cod: shipments.codAmount,
			fee: shipments.totalFee,
			deliveredAt: shipments.deliveredAt
		})
		.from(shipments)
		.where(and(...conditions))
		.orderBy(shipments.code);
	return rows
		.filter((r) => r.deliveredAt !== null)
		.map((r) => ({
			id: r.id,
			code: r.code,
			cod: r.cod,
			fee: r.fee,
			deliveredAt: r.deliveredAt as number
		}));
}

async function nextSettlementCode(db: Db): Promise<string> {
	const rows = await db.select({ code: settlements.code }).from(settlements);
	let max = 0;
	for (const r of rows) {
		const m = /^STL-(\d+)$/.exec(r.code);
		if (m) max = Math.max(max, Number(m[1]));
	}
	return `STL-${String(max + 1).padStart(6, '0')}`;
}

export type GenerateSettlementInput = {
	merchantId: string;
	periodStart?: number;
	periodEnd?: number;
};

export async function generateSettlement(
	db: Db,
	input: GenerateSettlementInput,
	actor: Actor
): Promise<Settlement> {
	const [merchant] = await db
		.select()
		.from(merchants)
		.where(eq(merchants.id, input.merchantId))
		.limit(1);
	if (!merchant) throw new ServiceError('التاجر غير موجود', 'not_found', 404);
	const now = Date.now();
	const periodEnd = input.periodEnd ?? now;
	const periodStart = input.periodStart ?? startOfBaghdadDay(now) - 6 * DAY_MS;
	if (periodEnd < periodStart) {
		throw new ServiceError('نهاية الفترة قبل بدايتها', 'validation_error', 422);
	}
	const eligible = await listSettleableShipments(db, merchant.id, periodStart, periodEnd);
	if (!eligible.length) {
		throw new ServiceError('لا توجد شحنات مسلمة غير مسواة في هذه الفترة', 'no_shipments', 422);
	}
	const collected = eligible.reduce((s, r) => s + r.cod, 0);
	const fees = eligible.reduce((s, r) => s + r.fee, 0);
	const netPayable = collected - fees;
	if (netPayable < 0) {
		throw new ServiceError('صافي التسوية سالب — الرسوم تتجاوز التحصيل', 'negative_net', 422);
	}
	const row: Settlement = {
		id: randomId('stl', 10),
		code: await nextSettlementCode(db),
		merchantId: merchant.id,
		periodStart,
		periodEnd,
		shipmentCount: eligible.length,
		codCollected: collected,
		fees,
		priorAdjustments: 0,
		netPayable,
		status: 'draft',
		journalEntryId: null,
		paidAt: null,
		createdAt: now
	};
	const lines = eligible.map((r) => ({
		id: randomId('stln', 10),
		settlementId: row.id,
		shipmentId: r.id,
		code: r.code,
		cod: r.cod,
		fee: r.fee,
		net: r.cod - r.fee
	}));
	// One insert per 14 lines, in one batch: D1 caps a statement at 100 bound parameters and a line
	// carries 7, so a merchant with more than fourteen un-settled shipments used to fail outright.
	const CHUNK = 14;
	const statements: unknown[] = [db.insert(settlements).values(row)];
	for (let i = 0; i < lines.length; i += CHUNK) {
		statements.push(db.insert(settlementLines).values(lines.slice(i, i + CHUNK)));
	}
	await db.batch(statements as unknown as Parameters<Db['batch']>[0]);
	await recordAudit(db, {
		category: 'money',
		title: `إنشاء تسوية ${row.code} — ${merchant.name}`,
		pill: 'change',
		actor,
		note: `${eligible.length} شحنة · صافي ${netPayable} ج.م`,
		meta: { settlementId: row.id, merchantId: merchant.id, netPayable }
	});
	return row;
}

export async function approveSettlement(
	db: Db,
	idOrCode: string,
	actor: Actor
): Promise<Settlement> {
	const row = await getSettlementByIdOrCode(db, idOrCode);
	if (!row) throw new ServiceError('التسوية غير موجودة', 'not_found', 404);
	if (row.status !== 'draft') {
		throw new ServiceError('التسوية ليست مسودة', 'invalid_state', 409);
	}
	await db.update(settlements).set({ status: 'approved' }).where(eq(settlements.id, row.id));
	await recordAudit(db, {
		category: 'money',
		title: `اعتماد تسوية ${row.code}`,
		pill: 'change',
		actor,
		note: `صافي ${row.netPayable} ج.م`
	});
	return { ...row, status: 'approved' };
}

export async function paySettlement(db: Db, idOrCode: string, actor: Actor): Promise<Settlement> {
	const row = await getSettlementByIdOrCode(db, idOrCode);
	if (!row) throw new ServiceError('التسوية غير موجودة', 'not_found', 404);
	if (row.status === 'paid') {
		throw new ServiceError('التسوية مدفوعة مسبقا', 'invalid_state', 409);
	}
	if (row.status !== 'approved') {
		throw new ServiceError('يجب اعتماد التسوية قبل دفعها', 'invalid_state', 409);
	}
	const [merchant] = await db
		.select()
		.from(merchants)
		.where(eq(merchants.id, row.merchantId))
		.limit(1);
	if (!merchant) throw new ServiceError('التاجر غير موجود', 'not_found', 404);
	const now = Date.now();

	// One batch: the claim (only an approved settlement can move to paid, so the loser of a race
	// matches no row) and the entry it writes. If the claim loses and the entry is attempted anyway,
	// the unique index on the document aborts the whole batch, so the loser writes nothing at all.
	const entryId = `je_${crypto.randomUUID()}`;
	let journal: ReturnType<typeof journalStatements> | null = null;
	if (row.codCollected > 0) {
		const lines = buildSettlementLines({
			collected: row.codCollected,
			fees: row.fees,
			net: row.netPayable,
			merchantId: merchant.id,
			branchId: merchant.branchId
		});
		validateJournalLines(lines);
		journal = journalStatements(db, {
			id: entryId,
			entryNo: await nextEntryNo(db),
			description: `تسوية التاجر ${merchant.name} — ${row.code}`,
			refType: 'settlement',
			refId: row.id,
			branchId: merchant.branchId,
			postedBy: actor.name,
			postedAt: now,
			lines
		});
	}

	const claim = db
		.update(settlements)
		.set({ status: 'paid', paidAt: now, journalEntryId: journal ? journal.id : null })
		.where(and(eq(settlements.id, row.id), eq(settlements.status, 'approved')));

	let claimed: number;
	try {
		const results = await db.batch([
			claim,
			...(journal ? journal.statements : [])
		] as unknown as JournalStatements);
		claimed = Number((results[0] as { meta?: { changes?: number } })?.meta?.changes ?? 0);
	} catch (error) {
		if (isDuplicateDocument(error)) {
			throw new ServiceError('التسوية مدفوعة مسبقا', 'invalid_state', 409);
		}
		throw error;
	}
	if (claimed === 0) {
		throw new ServiceError('التسوية مدفوعة مسبقا', 'invalid_state', 409);
	}
	const journalEntryId = journal ? journal.id : null;
	await recordAudit(db, {
		category: 'money',
		title: `دفع تسوية ${row.code} — ${merchant.name}`,
		pill: 'sensitive',
		actor,
		note: `صافي ${row.netPayable} ج.م`,
		meta: { settlementId: row.id, journalEntryId, net: row.netPayable }
	});
	return { ...row, status: 'paid', paidAt: now, journalEntryId };
}
