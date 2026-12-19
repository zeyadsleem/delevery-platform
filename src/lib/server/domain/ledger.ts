import { and, eq, gte, lte, sql } from 'drizzle-orm';
import type { Db } from '../db/index';
import { accounts, journalEntries, journalLines } from '../db/schema';

export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';

export type AccountDef = {
	code: string;
	name: string;
	type: AccountType;
	normalSide: 'debit' | 'credit';
};

/** Chart of accounts (fixed codes referenced by the ledger and every screen). */
export const CHART_OF_ACCOUNTS: AccountDef[] = [
	{ code: '1010', name: 'نقدية الفرع أو الصندوق', type: 'asset', normalSide: 'debit' },
	{ code: '1020', name: 'نقدية مع المندوب', type: 'asset', normalSide: 'debit' },
	{ code: '1030', name: 'مستحق على مندوب', type: 'asset', normalSide: 'debit' },
	{ code: '1200', name: 'مستحق على التاجر', type: 'asset', normalSide: 'debit' },
	{ code: '2010', name: 'مستحق للتاجر', type: 'liability', normalSide: 'credit' },
	{ code: '2020', name: 'مستحق للمندوب', type: 'liability', normalSide: 'credit' },
	{ code: '2050', name: 'تحصيل COD للتاجر', type: 'liability', normalSide: 'credit' },
	{ code: '3010', name: 'رأس المال', type: 'equity', normalSide: 'credit' },
	{ code: '4010', name: 'إيراد توصيل', type: 'revenue', normalSide: 'credit' },
	{ code: '4020', name: 'إيراد تحصيل', type: 'revenue', normalSide: 'credit' },
	{ code: '5010', name: 'خسائر إرجاع', type: 'expense', normalSide: 'debit' },
	{ code: '5020', name: 'أجر مناديب', type: 'expense', normalSide: 'debit' }
];

export const ACCOUNT_BY_CODE: Record<string, AccountDef> = Object.fromEntries(
	CHART_OF_ACCOUNTS.map((a) => [a.code, a])
);

export type DraftLine = {
	accountCode: string;
	debit: number;
	credit: number;
	memo?: string;
	branchId?: string | null;
	partyType?: string | null;
	partyId?: string | null;
};

export class LedgerError extends Error {
	readonly status: number;
	constructor(
		message: string,
		readonly code: string = 'ledger_error',
		status = 422
	) {
		super(message);
		this.status = status;
	}
}

/** Validates double-entry invariants; returns the balanced total. */
export function validateJournalLines(lines: DraftLine[]): number {
	if (!Array.isArray(lines) || lines.length < 2) {
		throw new LedgerError('القيد يحتاج سطرين على الأقل', 'ledger_too_few_lines');
	}
	let debit = 0;
	let credit = 0;
	for (const line of lines) {
		if (!ACCOUNT_BY_CODE[line.accountCode]) {
			throw new LedgerError(`حساب غير معروف: ${line.accountCode}`, 'ledger_unknown_account');
		}
		if (!Number.isInteger(line.debit) || !Number.isInteger(line.credit)) {
			throw new LedgerError('المبالغ يجب أن تكون أعدادا صحيحة', 'ledger_invalid_amount');
		}
		if (line.debit < 0 || line.credit < 0) {
			throw new LedgerError('لا يسمح بمبلغ سالب في القيد', 'ledger_negative_amount');
		}
		if (line.debit > 0 && line.credit > 0) {
			throw new LedgerError('السطر لا يحمل مدينا ودائنا معا', 'ledger_mixed_line');
		}
		if (line.debit === 0 && line.credit === 0) {
			throw new LedgerError('السطر صفري', 'ledger_zero_line');
		}
		debit += line.debit;
		credit += line.credit;
	}
	if (debit !== credit) {
		throw new LedgerError(`القيد غير متوازن: مدين ${debit} ≠ دائن ${credit}`, 'unbalanced_entry');
	}
	return debit;
}

/* ------------------------------------------------------------------ */
/* Pure line builders per business event                              */
/* ------------------------------------------------------------------ */

/** Delivery: COD cash into courier custody, fee receivable from merchant, revenue, courier wage. */
export function buildDeliveryLines(input: {
	cod: number;
	deliveryFee: number;
	codFee: number;
	courierFee: number;
	merchantId: string;
	courierId: string;
	branchId: string;
	code: string;
}): DraftLine[] {
	const lines: DraftLine[] = [];
	const party = { branchId: input.branchId };
	if (input.cod > 0) {
		lines.push(
			{
				accountCode: '1020',
				debit: input.cod,
				credit: 0,
				memo: `تحصيل COD ${input.code}`,
				...party,
				partyType: 'courier',
				partyId: input.courierId
			},
			{
				accountCode: '2050',
				debit: 0,
				credit: input.cod,
				memo: `تحصيل COD ${input.code}`,
				...party,
				partyType: 'merchant',
				partyId: input.merchantId
			}
		);
	}
	const totalFee = input.deliveryFee + input.codFee;
	if (totalFee > 0) {
		lines.push({
			accountCode: '1200',
			debit: totalFee,
			credit: 0,
			memo: `أجرة الشحنة ${input.code}`,
			...party,
			partyType: 'merchant',
			partyId: input.merchantId
		});
		if (input.deliveryFee > 0) {
			lines.push({
				accountCode: '4010',
				debit: 0,
				credit: input.deliveryFee,
				memo: `إيراد توصيل ${input.code}`,
				...party,
				partyType: 'merchant',
				partyId: input.merchantId
			});
		}
		if (input.codFee > 0) {
			lines.push({
				accountCode: '4020',
				debit: 0,
				credit: input.codFee,
				memo: `إيراد تحصيل ${input.code}`,
				...party,
				partyType: 'merchant',
				partyId: input.merchantId
			});
		}
	}
	if (input.courierFee > 0) {
		lines.push(
			{
				accountCode: '5020',
				debit: input.courierFee,
				credit: 0,
				memo: `أجر مندوب ${input.code}`,
				...party,
				partyType: 'courier',
				partyId: input.courierId
			},
			{
				accountCode: '2020',
				debit: 0,
				credit: input.courierFee,
				memo: `أجر مندوب ${input.code}`,
				...party,
				partyType: 'courier',
				partyId: input.courierId
			}
		);
	}
	return lines;
}

/** Returned shipment: return fee charged to merchant when a return fee applies. */
export function buildReturnLines(input: {
	returnFee: number;
	merchantId: string;
	branchId: string;
	code: string;
}): DraftLine[] {
	if (input.returnFee <= 0) return [];
	return [
		{
			accountCode: '1200',
			debit: input.returnFee,
			credit: 0,
			memo: `أجرة إرجاع ${input.code}`,
			branchId: input.branchId,
			partyType: 'merchant',
			partyId: input.merchantId
		},
		{
			accountCode: '4010',
			debit: 0,
			credit: input.returnFee,
			memo: `أجرة إرجاع ${input.code}`,
			branchId: input.branchId,
			partyType: 'merchant',
			partyId: input.merchantId
		}
	];
}

/** Courier hands collected cash over to the branch. */
export function buildHandoverLines(input: {
	amount: number;
	courierId: string;
	branchId: string;
}): DraftLine[] {
	return [
		{
			accountCode: '1010',
			debit: input.amount,
			credit: 0,
			memo: 'استلام عهدة من مندوب',
			branchId: input.branchId,
			partyType: 'courier',
			partyId: input.courierId
		},
		{
			accountCode: '1020',
			debit: 0,
			credit: input.amount,
			memo: 'تسليم عهدة للفرع',
			branchId: input.branchId,
			partyType: 'courier',
			partyId: input.courierId
		}
	];
}

/** Merchant settlement: clear COD collected, recover fees, pay net cash. */
export function buildSettlementLines(input: {
	collected: number;
	fees: number;
	net: number;
	merchantId: string;
	branchId: string;
}): DraftLine[] {
	const lines: DraftLine[] = [
		{
			accountCode: '2050',
			debit: input.collected,
			credit: 0,
			memo: 'تصفية تحصيل COD',
			branchId: input.branchId,
			partyType: 'merchant',
			partyId: input.merchantId
		}
	];
	if (input.fees > 0) {
		lines.push({
			accountCode: '1200',
			debit: 0,
			credit: input.fees,
			memo: 'استقطاع رسوم الشحن',
			branchId: input.branchId,
			partyType: 'merchant',
			partyId: input.merchantId
		});
	}
	if (input.net > 0) {
		lines.push({
			accountCode: '1010',
			debit: 0,
			credit: input.net,
			memo: 'دفع مستحق التاجر',
			branchId: input.branchId,
			partyType: 'merchant',
			partyId: input.merchantId
		});
	}
	validateJournalLines(lines);
	return lines;
}

/** Courier wage payout from branch cash. */
export function buildWageLines(input: {
	amount: number;
	courierId: string;
	branchId: string;
}): DraftLine[] {
	return [
		{
			accountCode: '2020',
			debit: input.amount,
			credit: 0,
			memo: 'صرف أجور مندوب',
			branchId: input.branchId,
			partyType: 'courier',
			partyId: input.courierId
		},
		{
			accountCode: '1010',
			debit: 0,
			credit: input.amount,
			memo: 'صرف أجور مندوب',
			branchId: input.branchId,
			partyType: 'courier',
			partyId: input.courierId
		}
	];
}

/* ------------------------------------------------------------------ */
/* Persistence                                                        */
/* ------------------------------------------------------------------ */

export type PostJournalInput = {
	description: string;
	refType: string;
	refId?: string | null;
	branchId?: string | null;
	memo?: string;
	postedBy?: string;
	postedAt?: number;
	/** A caller that claims a document first can name the entry it is about to write. */
	id?: string;
	entryNo?: string;
	lines: DraftLine[];
};

/**
 * The two statements that write one entry. Kept separate so a caller that must claim a
 * document first can put the claim and the entry in the same D1 batch.
 */
export type JournalStatements = Parameters<Db['batch']>[0];

/** Rows grouped so no statement exceeds D1's 100 bound parameters. */
function chunked<T>(rows: T[], perStatement: number): T[][] {
	const chunks: T[][] = [];
	for (let i = 0; i < rows.length; i += perStatement) chunks.push(rows.slice(i, i + perStatement));
	return chunks;
}

export function journalStatements(
	db: Db,
	input: PostJournalInput
): { id: string; postedAt: number; statements: JournalStatements } {
	const id = input.id ?? `je_${crypto.randomUUID()}`;
	const postedAt = input.postedAt ?? Date.now();
	return {
		id,
		postedAt,
		statements: [
			db.insert(journalEntries).values({
				id,
				// allocated by the statement, not by the caller: two requests that both read the table
				// before either wrote would otherwise pick the same number, and the max suffix rather
				// than a count means a deleted entry cannot cause the next one to collide.
				entryNo:
					input.entryNo ??
					sql`'JE-' || printf('%06d', (SELECT COALESCE(MAX(CAST(SUBSTR(entry_no, 4) AS INTEGER)), 0) + 1 FROM journal_entries))`,
				description: input.description,
				refType: input.refType,
				refId: input.refId ?? null,
				branchId: input.branchId ?? null,
				memo: input.memo ?? '',
				postedAt,
				postedBy: input.postedBy ?? 'system',
				createdAt: Date.now()
			}),
			// Chunked for the same reason settlement lines are: D1 allows 100 bound parameters per
			// statement and a line carries 8, so 12 lines per statement (100 / 8) is the ceiling.
			// Today's builders produce two to four lines, but a builder that scales with the data
			// must not be able to turn an entry into a 500.
			...chunked(
				input.lines.map((l) => ({
					entryId: id,
					accountCode: l.accountCode,
					debit: l.debit,
					credit: l.credit,
					memo: l.memo ?? '',
					branchId: l.branchId ?? input.branchId ?? null,
					partyType: l.partyType ?? null,
					partyId: l.partyId ?? null
				})),
				12
			).map((chunk) => db.insert(journalLines).values(chunk))
		] as unknown as JournalStatements
	};
}

export async function nextEntryNo(db: Db): Promise<string> {
	const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(journalEntries);
	return `JE-${String(Number(n) + 1).padStart(6, '0')}`;
}

export async function postJournal(
	db: Db,
	input: PostJournalInput
): Promise<{ id: string; entryNo: string; total: number }> {
	const total = validateJournalLines(input.lines);
	const built = journalStatements(db, input);
	// One batch is one D1 transaction: the entry and its lines land together or not at all,
	// so a failure can never leave a header with no lines or lines with no header.
	try {
		await db.batch(built.statements);
	} catch (error) {
		// The storage layer refuses a second entry for the same document; a double submit
		// has to read as a conflict, not as a crash.
		if (isDuplicateDocument(error)) {
			throw new LedgerError('تم ترحيل قيد لهذه العملية بالفعل', 'duplicate_document', 409);
		}
		throw error;
	}
	const [row] = await db
		.select({ entryNo: journalEntries.entryNo })
		.from(journalEntries)
		.where(eq(journalEntries.id, built.id))
		.limit(1);
	// The entry is committed by now; a blank number here would be a payload that lies about a row
	// that is correct, so it is an error rather than an empty string.
	if (!row?.entryNo) {
		throw new LedgerError('لم يُقرأ رقم القيد بعد ترحيله', 'entry_no_unreadable', 500);
	}
	return { id: built.id, entryNo: row.entryNo, total };
}

/** A unique-index violation on the document reference (ref_type + ref_id). */
export function isDuplicateDocument(error: unknown): boolean {
	const cause = error instanceof Error ? error.cause : undefined;
	const causeText = cause instanceof Error ? cause.message : typeof cause === 'string' ? cause : '';
	const text = error instanceof Error ? `${error.message} ${causeText}` : String(error);
	return /UNIQUE|constraint/i.test(text) && /journal_entries/i.test(text);
}

export type AccountBalance = {
	code: string;
	name: string;
	type: AccountType;
	normalSide: 'debit' | 'credit';
	debit: number;
	credit: number;
	/** Signed balance in normal-side direction (positive = normal balance). */
	balance: number;
};

export async function getTrialBalance(db: Db): Promise<AccountBalance[]> {
	const rows = await db
		.select({
			code: accounts.code,
			name: accounts.name,
			type: accounts.type,
			normalSide: accounts.normalSide,
			debit: sql<number>`coalesce(sum(${journalLines.debit}), 0)`,
			credit: sql<number>`coalesce(sum(${journalLines.credit}), 0)`
		})
		.from(accounts)
		.leftJoin(journalLines, eq(journalLines.accountCode, accounts.code))
		.groupBy(accounts.code, accounts.name, accounts.type, accounts.normalSide)
		.orderBy(accounts.code);
	return rows.map((r) => {
		const debit = Number(r.debit);
		const credit = Number(r.credit);
		const raw = r.normalSide === 'debit' ? debit - credit : credit - debit;
		return {
			code: r.code,
			name: r.name,
			type: r.type,
			normalSide: r.normalSide,
			debit,
			credit,
			balance: raw
		};
	});
}

export type TrialTotals = {
	debit: number;
	credit: number;
	balanced: boolean;
};

export function summarizeTrial(balances: AccountBalance[]): TrialTotals {
	const debit = balances.reduce((s, b) => s + b.debit, 0);
	const credit = balances.reduce((s, b) => s + b.credit, 0);
	return { debit, credit, balanced: debit === credit };
}

export async function getAccountActivity(
	db: Db,
	opts: { from?: number; to?: number } = {}
): Promise<AccountBalance[]> {
	const conditions = [];
	if (opts.from !== undefined) conditions.push(gte(journalEntries.postedAt, opts.from));
	if (opts.to !== undefined) conditions.push(lte(journalEntries.postedAt, opts.to));
	const rows = await db
		.select({
			code: accounts.code,
			name: accounts.name,
			type: accounts.type,
			normalSide: accounts.normalSide,
			debit: sql<number>`coalesce(sum(${journalLines.debit}), 0)`,
			credit: sql<number>`coalesce(sum(${journalLines.credit}), 0)`
		})
		.from(accounts)
		.leftJoin(journalLines, eq(journalLines.accountCode, accounts.code))
		.leftJoin(journalEntries, eq(journalEntries.id, journalLines.entryId))
		.where(conditions.length ? and(...conditions) : undefined)
		.groupBy(accounts.code, accounts.name, accounts.type, accounts.normalSide)
		.orderBy(accounts.code);
	return rows.map((r) => {
		const debit = Number(r.debit);
		const credit = Number(r.credit);
		const raw = r.normalSide === 'debit' ? debit - credit : credit - debit;
		return {
			code: r.code,
			name: r.name,
			type: r.type,
			normalSide: r.normalSide,
			debit,
			credit,
			balance: raw
		};
	});
}

/** Net balance for one account code, signed in normal-side direction. */
export async function getAccountBalance(db: Db, code: string): Promise<number> {
	const def = ACCOUNT_BY_CODE[code];
	if (!def) return 0;
	const [row] = await db
		.select({
			debit: sql<number>`coalesce(sum(${journalLines.debit}), 0)`,
			credit: sql<number>`coalesce(sum(${journalLines.credit}), 0)`
		})
		.from(journalLines)
		.where(eq(journalLines.accountCode, code));
	const debit = Number(row?.debit ?? 0);
	const credit = Number(row?.credit ?? 0);
	return def.normalSide === 'debit' ? debit - credit : credit - debit;
}

/** Courier custody: 1020 balance grouped by courier party. */
export async function getCourierCustody(db: Db): Promise<Map<string, number>> {
	const rows = await db
		.select({
			partyId: journalLines.partyId,
			debit: sql<number>`coalesce(sum(${journalLines.debit}), 0)`,
			credit: sql<number>`coalesce(sum(${journalLines.credit}), 0)`
		})
		.from(journalLines)
		.where(and(eq(journalLines.accountCode, '1020'), eq(journalLines.partyType, 'courier')))
		.groupBy(journalLines.partyId);
	const out = new Map<string, number>();
	for (const r of rows) {
		if (r.partyId) out.set(r.partyId, Number(r.debit) - Number(r.credit));
	}
	return out;
}

/** Branch cash: 1010 balance grouped by branch. */
export async function getBranchCash(db: Db): Promise<Map<string, number>> {
	const rows = await db
		.select({
			branchId: journalLines.branchId,
			debit: sql<number>`coalesce(sum(${journalLines.debit}), 0)`,
			credit: sql<number>`coalesce(sum(${journalLines.credit}), 0)`
		})
		.from(journalLines)
		.where(eq(journalLines.accountCode, '1010'))
		.groupBy(journalLines.branchId);
	const out = new Map<string, number>();
	for (const r of rows) {
		if (r.branchId) out.set(r.branchId, Number(r.debit) - Number(r.credit));
	}
	return out;
}

/** Merchant COD collected balance (2050) grouped by merchant party. */
export async function getMerchantCodPayable(db: Db): Promise<Map<string, number>> {
	const rows = await db
		.select({
			partyId: journalLines.partyId,
			debit: sql<number>`coalesce(sum(${journalLines.debit}), 0)`,
			credit: sql<number>`coalesce(sum(${journalLines.credit}), 0)`
		})
		.from(journalLines)
		.where(and(eq(journalLines.accountCode, '2050'), eq(journalLines.partyType, 'merchant')))
		.groupBy(journalLines.partyId);
	const out = new Map<string, number>();
	for (const r of rows) {
		if (r.partyId) out.set(r.partyId, Number(r.credit) - Number(r.debit));
	}
	return out;
}
