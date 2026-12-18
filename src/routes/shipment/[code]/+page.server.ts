import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { appDb } from '#lib/server/web.ts';
import { getShipmentDetail } from '#lib/server/services/shipments.ts';
import { getRateCardByArea, rateInputOf } from '#lib/server/services/tariffs.ts';
import { calculateQuote } from '#lib/server/domain/pricing.ts';

export const load: PageServerLoad = async ({ params }) => {
	const db = appDb();
	const detail = await getShipmentDetail(db, params.code);
	if (!detail) error(404, 'لم نعثر على الشحنة المطلوبة.');
	const card = await getRateCardByArea(db, detail.shipment.areaId);
	const recomputed = card
		? calculateQuote({
				rate: rateInputOf(card),
				codAmount: detail.shipment.codAmount,
				weightGrams: detail.shipment.weightGrams
			})
		: null;
	return { detail, recomputed, hasRateCard: Boolean(card) };
};
