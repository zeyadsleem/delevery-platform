import type { Db } from '../db/index';
import { getDispatchBoard } from './reports';
import { getShipmentDetail } from './shipments';
import { getRateCardByArea, rateInputOf } from './tariffs';
import { calculateQuote } from '../domain/pricing';
import { allowedTransitions, isShipmentStatus } from '#lib/domain/state-machine.ts';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { accounts, journalEntries, journalLines } from '../db/schema';
import type { ShipmentLedgerEntry } from '#lib/components/console/shipment-detail-payload.ts';
import type { ShipmentDetailData } from '#lib/components/console/shipment-detail-payload.ts';
import { openEscalations } from './escalations';

/**
 * One producer for the detail payload, so the shipment page and the dispatch
 * board cannot drift apart in what they hand the component.
 */
export async function getShipmentDetailPayload(
	db: Db,
	code: string
): Promise<ShipmentDetailData | null> {
	const detail = await getShipmentDetail(db, code);
	if (!detail) return null;
	const card = await getRateCardByArea(db, detail.shipment.areaId);
	const recomputed = card
		? calculateQuote({
				rate: rateInputOf(card),
				codAmount: detail.shipment.codAmount,
				weightGrams: detail.shipment.weightGrams
			})
		: null;
	const board = await getDispatchBoard(db, detail.shipment.branchId);
	const escalations = await openEscalations(db);
	const next = allowedTransitions(
		isShipmentStatus(detail.shipment.status) ? detail.shipment.status : 'registered'
	);
	const rows = await db
		.select({
			id: journalEntries.id,
			entryNo: journalEntries.entryNo,
			description: journalEntries.description,
			postedAt: journalEntries.postedAt,
			postedBy: journalEntries.postedBy,
			accountCode: journalLines.accountCode,
			accountName: accounts.name,
			debit: journalLines.debit,
			credit: journalLines.credit
		})
		.from(journalEntries)
		.innerJoin(journalLines, eq(journalLines.entryId, journalEntries.id))
		.leftJoin(accounts, eq(accounts.code, journalLines.accountCode))
		.where(
			and(
				inArray(journalEntries.refType, ['shipment_delivery', 'shipment_return']),
				eq(journalEntries.refId, detail.shipment.id)
			)
		)
		.orderBy(asc(journalEntries.postedAt), asc(journalLines.id));

	const byEntry = new Map<string, ShipmentLedgerEntry>();
	for (const r of rows) {
		let e = byEntry.get(r.id);
		if (!e) {
			e = {
				id: r.id,
				entryNo: r.entryNo,
				description: r.description,
				postedAt: r.postedAt,
				postedBy: r.postedBy,
				lines: [],
				debitTotal: 0,
				creditTotal: 0
			};
			byEntry.set(r.id, e);
		}
		e.lines.push({
			accountCode: r.accountCode,
			accountName: r.accountName ?? r.accountCode,
			debit: r.debit,
			credit: r.credit
		});
		e.debitTotal += r.debit;
		e.creditTotal += r.credit;
	}

	return {
		detail,
		ledger: [...byEntry.values()],
		recomputed,
		hasRateCard: Boolean(card),
		next,
		escalation: escalations.get(detail.shipment.id) ?? null,
		couriers: board.couriers
			.filter((c) => c.status !== 'offline')
			.map((c) => ({ id: c.id, name: c.name, load: c.load, capacity: c.capacity }))
	};
}
