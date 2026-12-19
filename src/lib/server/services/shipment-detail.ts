import type { Db } from '../db/index';
import { getDispatchBoard } from './reports';
import { getShipmentDetail } from './shipments';
import { getRateCardByArea, rateInputOf } from './tariffs';
import { calculateQuote } from '../domain/pricing';
import { allowedTransitions, isShipmentStatus } from '#lib/domain/state-machine.ts';
import type { ShipmentDetailData } from '#lib/components/console/shipment-detail-payload.ts';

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
	const next = allowedTransitions(
		isShipmentStatus(detail.shipment.status) ? detail.shipment.status : 'registered'
	);
	return {
		detail,
		recomputed,
		hasRateCard: Boolean(card),
		next,
		couriers: board.couriers
			.filter((c) => c.status !== 'offline')
			.map((c) => ({ id: c.id, name: c.name, load: c.load, capacity: c.capacity }))
	};
}
