import { describe, expect, it } from 'vitest';
import { calculateQuote, type RateCardInput } from './pricing';
import {
	assertTransition,
	allowedTransitions,
	canTransition,
	dispatchColumnFor,
	statusLabel,
	TransitionError,
	type ShipmentStatus
} from '#lib/domain/state-machine.ts';
import {
	buildSettlementLines,
	LedgerError,
	postJournal,
	validateJournalLines,
	type DraftLine
} from '../services/ledger';

const rate: RateCardInput = {
	baseFee: 5000,
	codFeeBps: 250,
	returnFee: 2000,
	weightIncludedG: 1000,
	extraKgFee: 1000
};

describe('calculateQuote', () => {
	it('charges base fee only within included weight and no COD', () => {
		const q = calculateQuote({ rate, codAmount: 0, weightGrams: 800 });
		expect(q.extraKg).toBe(0);
		expect(q.weightFee).toBe(0);
		expect(q.codFee).toBe(0);
		expect(q.totalFee).toBe(5000);
		expect(q.lines.map((l) => l.key)).toEqual(['base']);
	});

	it('rounds extra weight up to the next kilogram', () => {
		const q = calculateQuote({ rate, codAmount: 0, weightGrams: 1001 });
		expect(q.extraKg).toBe(1);
		expect(q.weightFee).toBe(1000);
		expect(q.totalFee).toBe(6000);
	});

	it('charges weight and 2.5% COD fee and leaves return fee out of total', () => {
		const q = calculateQuote({ rate, codAmount: 50000, weightGrams: 3200 });
		expect(q.extraKg).toBe(3);
		expect(q.weightFee).toBe(3000);
		expect(q.codFee).toBe(1250);
		expect(q.totalFee).toBe(9250);
		expect(q.returnFee).toBe(2000);
		expect(q.lines.map((l) => l.key)).toEqual(['base', 'weight', 'cod']);
	});

	it('clamps negative inputs to zero', () => {
		const q = calculateQuote({ rate, codAmount: -100, weightGrams: -50 });
		expect(q.codAmount).toBe(0);
		expect(q.weightGrams).toBe(0);
		expect(q.totalFee).toBe(5000);
	});
});

describe('assertTransition', () => {
	it('allows valid forward transitions', () => {
		expect(canTransition('registered', 'picked_up')).toBe(true);
		expect(() => assertTransition('EG-1', 'out_for_delivery', 'delivered')).not.toThrow();
	});

	it('throws a 409 TransitionError with allowed targets', () => {
		try {
			assertTransition('EG-000101', 'registered', 'delivered');
			expect.unreachable('should throw');
		} catch (err) {
			expect(err).toBeInstanceOf(TransitionError);
			const e = err as TransitionError;
			expect(e.status).toBe(409);
			expect(e.code).toBe('invalid_transition');
			expect(e.from).toBe('registered');
			expect(e.to).toBe('delivered');
			expect(e.allowed).toEqual(allowedTransitions('registered'));
			expect(e.message).toContain('EG-000101');
		}
	});

	it('treats terminal statuses as having no outgoing transitions', () => {
		for (const terminal of ['delivered', 'returned', 'cancelled'] as ShipmentStatus[]) {
			expect(allowedTransitions(terminal)).toEqual([]);
		}
	});

	it('maps statuses to labels and dispatch columns', () => {
		expect(statusLabel('out_for_delivery')).toBe('مع المندوب');
		expect(dispatchColumnFor('picked_up')).toBe('branch');
		expect(dispatchColumnFor('delivered')).toBeNull();
	});
});

describe('validateJournalLines', () => {
	it('accepts balanced entries and returns the total', () => {
		const lines: DraftLine[] = [
			{ accountCode: '1020', debit: 15000, credit: 0 },
			{ accountCode: '1010', debit: 0, credit: 15000 }
		];
		expect(validateJournalLines(lines)).toBe(15000);
	});

	it('rejects too few lines, unknown accounts, mixed/zero lines and imbalance', () => {
		expect(() =>
			validateJournalLines([{ accountCode: '1010', debit: 10, credit: 0 }])
		).toThrowError(LedgerError);
		expect(() =>
			validateJournalLines([
				{ accountCode: '9999', debit: 10, credit: 0 },
				{ accountCode: '1010', debit: 0, credit: 10 }
			])
		).toThrowError(LedgerError);
		expect(() =>
			validateJournalLines([
				{ accountCode: '1010', debit: 10, credit: 0 },
				{ accountCode: '1010', debit: 0, credit: 10 }
			])
		).not.toThrow();
		expect(() =>
			validateJournalLines([
				{ accountCode: '1010', debit: 10, credit: 10 },
				{ accountCode: '1010', debit: 0, credit: 0 }
			])
		).toThrowError(LedgerError);
		expect(() =>
			validateJournalLines([
				{ accountCode: '1010', debit: -5, credit: 0 },
				{ accountCode: '1010', debit: 0, credit: -5 }
			])
		).toThrowError(LedgerError);
		expect(() =>
			validateJournalLines([
				{ accountCode: '1020', debit: 100, credit: 0 },
				{ accountCode: '1010', debit: 0, credit: 90 }
			])
		).toThrowError(/غير متوازن/);
	});

	it('builds balanced settlement lines for positive collected COD', () => {
		const lines = buildSettlementLines({
			collected: 50000,
			fees: 3250,
			net: 46750,
			merchantId: 'm_rahma',
			branchId: 'br_krd'
		});
		expect(lines.length).toBeGreaterThanOrEqual(2);
		expect(validateJournalLines(lines)).toBe(50000);
	});
});

describe('postJournal atomicity', () => {
	const lines: DraftLine[] = [
		{ accountCode: '1020', debit: 5000, credit: 0 },
		{ accountCode: '2050', debit: 0, credit: 5000 }
	];

	function stubDb(batch: (statements: unknown[]) => Promise<unknown>) {
		return {
			// The read-back after the batch is a where+limit; the count is a bare from. One thenable
			// that also carries .where models both without the test knowing the query shape.
			// A bare from() is the count query and answers only a count; the read-back has to filter,
			// so a postJournal that stopped filtering would get no row and throw. The double answers
			// no more than the real query it stands in for.
			select: () => ({
				from: () =>
					Object.assign(Promise.resolve([{ n: 0 }]), {
						where: () => ({ limit: () => Promise.resolve([{ entryNo: 'JE-000001' }]) })
					})
			}),
			insert: () => ({ values: () => ({ __statement: true }) }),
			batch
		} as unknown as Parameters<typeof postJournal>[0];
	}

	it('writes the entry and its lines in one batch, never as separate statements', async () => {
		let batches = 0;
		let statements = 0;
		const db = stubDb((s) => {
			batches += 1;
			statements = s.length;
			return Promise.resolve([]);
		});
		const out = await postJournal(db, {
			description: 'تسليم شحنة',
			refType: 'shipment_delivery',
			refId: 'sh_test',
			lines
		});
		expect(batches).toBe(1);
		expect(statements).toBe(2);
		expect(out.entryNo).toBe('JE-000001');
		expect(out.total).toBe(5000);
	});

	it('reports a second entry for the same document as a conflict, not a crash', async () => {
		const db = stubDb(() =>
			Promise.reject(
				new Error(
					'D1_ERROR: UNIQUE constraint failed: journal_entries.ref_type, journal_entries.ref_id'
				)
			)
		);
		await expect(
			postJournal(db, {
				description: 'تسليم شحنة',
				refType: 'shipment_delivery',
				refId: 'sh_test',
				lines
			})
		).rejects.toMatchObject({ code: 'duplicate_document' });
	});
});
