import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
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
import { buildSettlementLines, isDuplicateDocument, validateJournalLines } from '../domain/ledger';
import { auditStatement } from './audit';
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
	// NOT EXISTS rather than a NOT IN list of every settled shipment: that list grows with the
	// whole settlement history, and D1 caps a statement at 100 bound parameters, so generation
	// would start failing outright once a hundred shipments had ever been settled.
	const conditions = [
		eq(shipments.merchantId, merchantId),
		eq(shipments.status, 'delivered'),
		gte(shipments.deliveredAt, from),
		lte(shipments.deliveredAt, to),
		sql`not exists (select 1 from settlement_lines sl where sl.shipment_id = ${shipments.id})`
	];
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

/**
 * The settleable set for a merchant and period, recomputed inside the INSERT that creates the
 * settlement. Generation reads the eligible shipments first (it needs their codes and amounts for
 * the lines), and that read is stale the moment it returns: a second generation for the same
 * merchant reads the same shipments. The guard therefore re-derives count and sums in the
 * statement itself and the header lands only if they still match what was read, so the loser of
 * the race writes no header and no lines instead of settling the same shipments twice. A shipment
 * delivered into the period between the read and the insert also trips it; that is a 409 the
 * operator retries, and the retry includes the new shipment.
 */
function settleableGuard(column: string): string {
	return `(SELECT ${column} FROM shipments s
		WHERE s.merchant_id = ? AND s.status = 'delivered'
			AND s.delivered_at >= ? AND s.delivered_at <= ?
			AND NOT EXISTS (SELECT 1 FROM settlement_lines sl WHERE sl.shipment_id = s.id))`;
}

function isSettlementConflict(error: unknown): boolean {
	const cause = error instanceof Error ? error.cause : undefined;
	const causeText = cause instanceof Error ? cause.message : typeof cause === 'string' ? cause : '';
	const text = error instanceof Error ? `${error.message} ${causeText}` : String(error);
	return /UNIQUE|constraint/i.test(text) && /settlements|settlement_lines/i.test(text);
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
	const client = (db as unknown as { $client?: D1Database }).$client;
	if (!client) {
		throw new ServiceError('قاعدة البيانات لا تدعم إنشاء التسوية المحمي', 'no_raw_client', 500);
	}
	const row: Settlement = {
		id: randomId('stl', 10),
		// Allocated by the statement below and read back after it lands; never guessed here. The
		// code used to be max+1 read before the insert, so two generations landing together picked
		// the same STL number and the loser died on the unique index as a generic 400 - which, by
		// accident, was also the only thing stopping the same shipments being settled twice.
		code: '',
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
	const guardParams = [merchant.id, periodStart, periodEnd];
	const header = client
		.prepare(
			`INSERT INTO settlements
				(id, code, merchant_id, period_start, period_end, shipment_count, cod_collected, fees,
				 prior_adjustments, net_payable, status, journal_entry_id, paid_at, created_at)
			 SELECT ?, 'STL-' || printf('%06d', (SELECT COALESCE(MAX(CAST(SUBSTR(code, 5) AS INTEGER)), 0) + 1 FROM settlements WHERE code LIKE 'STL-%')),
				?, ?, ?, ?, ?, ?, 0, ?, 'draft', NULL, NULL, ?
			 WHERE ${settleableGuard('count(*)')} = ?
				AND ${settleableGuard('COALESCE(SUM(s.cod_amount), 0)')} = ?
				AND ${settleableGuard('COALESCE(SUM(s.total_fee), 0)')} = ?`
		)
		.bind(
			row.id,
			merchant.id,
			periodStart,
			periodEnd,
			eligible.length,
			collected,
			fees,
			netPayable,
			now,
			...guardParams,
			eligible.length,
			...guardParams,
			collected,
			...guardParams,
			fees
		);
	// The lines are derived in-statement from the same settleable predicate the header guard
	// re-checks, not bound row by row. Binding them hit two D1 caps in turn: 100 bound
	// parameters per statement (7 per line), and then - once chunked to 14 lines under that
	// cap - D1's far lower compound-SELECT term limit, which refused a 10-line
	// `SELECT ... UNION ALL SELECT ...` outright ("too many terms in compound SELECT") while
	// plain SQLite accepted it. One derived insert has neither problem at any merchant size:
	// five parameters however many shipments settle. The header-exists guard is what keeps the
	// loser's lines out when its header was refused: lines land only under a header that
	// exists, and because the batch is one transaction the set this statement sees is the set
	// the header guard just matched on count and sums.
	const statements = [
		header,
		client
			.prepare(
				`INSERT INTO settlement_lines (id, settlement_id, shipment_id, code, cod, fee, net)
				 SELECT 'stln_' || lower(hex(randomblob(8))), ?, s.id, s.code,
					s.cod_amount, s.total_fee, s.cod_amount - s.total_fee
				 FROM shipments s
				 WHERE s.merchant_id = ? AND s.status = 'delivered'
					AND s.delivered_at >= ? AND s.delivered_at <= ?
					AND NOT EXISTS (SELECT 1 FROM settlement_lines sl WHERE sl.shipment_id = s.id)
					AND EXISTS (SELECT 1 FROM settlements WHERE id = ?)`
			)
			.bind(row.id, merchant.id, periodStart, periodEnd, row.id)
	];
	// The audit rides in the same batch, guarded on the header this batch writes: the loser of
	// a generation race writes no header, no lines and no audit row, and an audit failure rolls
	// the settlement back rather than leaving one nobody is named for (see auditStatement). The
	// code is allocated by the header statement, so the title reads it back in-statement.
	statements.push(
		auditStatement(
			db,
			{
				category: 'money',
				title: '',
				pill: 'change',
				actor,
				note: `${eligible.length} شحنة · صافي ${netPayable} ج.م`,
				meta: { settlementId: row.id, merchantId: merchant.id, netPayable }
			},
			{
				guard: 'EXISTS (SELECT 1 FROM settlements WHERE id = ?)',
				guardParams: [row.id],
				sqlFields: {
					title: {
						sql: '? || (SELECT code FROM settlements WHERE id = ?) || ?',
						params: ['إنشاء تسوية ', row.id, ` — ${merchant.name}`]
					}
				}
			}
		).statement
	);
	let created: number;
	try {
		const results = await client.batch(statements);
		created = Number((results[0] as { meta?: { changes?: number } })?.meta?.changes ?? 0);
	} catch (error) {
		// The storage layer is the second net (one settlement line per shipment, one code per
		// settlement). If it ever refuses, that is a conflict to retry, not a crash to report.
		if (isSettlementConflict(error)) {
			throw new ServiceError(
				'تغيرت الشحنات القابلة للتسوية أثناء الإنشاء — أعد المحاولة لترى المجموعة الحالية',
				'settlement_conflict',
				409
			);
		}
		throw error;
	}
	if (created === 0) {
		throw new ServiceError(
			'تغيرت الشحنات القابلة للتسوية أثناء الإنشاء — أعد المحاولة لترى المجموعة الحالية',
			'settlement_conflict',
			409
		);
	}
	const written = await client
		.prepare('SELECT code FROM settlements WHERE id = ?')
		.bind(row.id)
		.first<{ code: string }>();
	if (!written?.code) {
		throw new ServiceError('لم يقرأ كود التسوية بعد إنشائها', 'settlement_code_unreadable', 500);
	}
	row.code = written.code;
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
	const client = (db as unknown as { $client?: D1Database }).$client;
	if (!client) {
		throw new ServiceError('قاعدة البيانات لا تدعم اعتماد التسوية المحمي', 'no_raw_client', 500);
	}
	// One batch: the claim (only a draft can move, so the loser of a race matches no row) and
	// the audit row chained on it with changes(). An audit failure rolls the approval back
	// rather than leaving it unnamed (see auditStatement).
	const results = await client.batch([
		client
			.prepare(`UPDATE settlements SET status = 'approved' WHERE id = ? AND status = 'draft'`)
			.bind(row.id),
		auditStatement(
			db,
			{
				category: 'money',
				title: `اعتماد تسوية ${row.code}`,
				pill: 'change',
				actor,
				note: `صافي ${row.netPayable} ج.م`
			},
			{ guard: 'changes() > 0' }
		).statement
	]);
	const claimed = Number((results[0] as { meta?: { changes?: number } })?.meta?.changes ?? 0);
	if (claimed === 0) {
		throw new ServiceError('التسوية ليست مسودة', 'invalid_state', 409);
	}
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
	const client = (db as unknown as { $client?: D1Database }).$client;
	if (!client) {
		throw new ServiceError('قاعدة البيانات لا تدعم دفع التسوية المحمي', 'no_raw_client', 500);
	}

	// One batch: the claim (only an approved settlement can move to paid, so the loser of a race
	// matches no row), the entry it writes, and the audit row. Every statement after the claim is
	// chained on changes() > 0, so the loser writes no entry, no lines and no audit row - it no
	// longer needs the document's unique index to abort its batch to stay honest. The entry number
	// is allocated inside the INSERT, like every other money path, instead of read beforehand.
	// An audit failure rolls the payment back rather than leaving it unnamed (see auditStatement).
	const entryId = `je_${crypto.randomUUID()}`;
	const journalEntryId = row.codCollected > 0 ? entryId : null;
	const statements = [
		client
			.prepare(
				`UPDATE settlements SET status = 'paid', paid_at = ?, journal_entry_id = ?
				 WHERE id = ? AND status = 'approved'`
			)
			.bind(now, journalEntryId, row.id)
	];
	if (journalEntryId) {
		const lines = buildSettlementLines({
			collected: row.codCollected,
			fees: row.fees,
			net: row.netPayable,
			merchantId: merchant.id,
			branchId: merchant.branchId
		});
		validateJournalLines(lines);
		statements.push(
			client
				.prepare(
					`INSERT INTO journal_entries
					(id, entry_no, description, ref_type, ref_id, branch_id, memo, posted_at, posted_by, created_at)
					SELECT ?, 'JE-' || printf('%06d', (SELECT COALESCE(MAX(CAST(SUBSTR(entry_no, 4) AS INTEGER)), 0) + 1 FROM journal_entries)),
						?, 'settlement', ?, ?, '', ?, ?, ?
					WHERE changes() > 0`
				)
				.bind(
					entryId,
					`تسوية التاجر ${merchant.name} — ${row.code}`,
					row.id,
					merchant.branchId,
					now,
					actor.name,
					now
				)
		);
		// One statement per line (8 bound parameters each): far under D1's 100-parameter cap, and
		// each line chained on the statement before it so a refused claim writes none of them.
		for (const line of lines) {
			statements.push(
				client
					.prepare(
						`INSERT INTO journal_lines
						(entry_id, account_code, debit, credit, memo, branch_id, party_type, party_id)
						SELECT ?, ?, ?, ?, ?, ?, ?, ?
						WHERE changes() > 0`
					)
					.bind(
						entryId,
						line.accountCode,
						line.debit,
						line.credit,
						line.memo ?? '',
						line.branchId ?? merchant.branchId,
						line.partyType ?? null,
						line.partyId ?? null
					)
			);
		}
	}
	statements.push(
		auditStatement(
			db,
			{
				category: 'money',
				title: `دفع تسوية ${row.code} — ${merchant.name}`,
				pill: 'sensitive',
				actor,
				note: `صافي ${row.netPayable} ج.م`,
				meta: { settlementId: row.id, journalEntryId, net: row.netPayable }
			},
			{ guard: 'changes() > 0' }
		).statement
	);

	let claimed: number;
	try {
		const results = await client.batch(statements);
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
	return { ...row, status: 'paid', paidAt: now, journalEntryId };
}
