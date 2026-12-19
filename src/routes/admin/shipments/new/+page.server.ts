import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { asc } from 'drizzle-orm';
import { actorFrom, appDb, failFromError, str } from '#lib/server/web.ts';
import { areas, merchants } from '#lib/server/db/schema.ts';
import { createShipment } from '#lib/server/services/shipments.ts';
import { getRateCardByArea, rateInputOf } from '#lib/server/services/tariffs.ts';
import { calculateQuote } from '#lib/server/domain/pricing.ts';

export const load: PageServerLoad = async () => {
	const db = appDb();
	const [merchantRows, areaRows] = await Promise.all([
		db
			.select({ id: merchants.id, name: merchants.name, code: merchants.code })
			.from(merchants)
			.orderBy(asc(merchants.name)),
		db
			.select({ id: areas.id, name: areas.name, branchId: areas.branchId })
			.from(areas)
			.orderBy(asc(areas.name))
	]);
	return { merchants: merchantRows, areas: areaRows };
};

/** The fee the operator will be charged, computed from the area's own rate card. */
async function quoteFor(areaId: string, codAmount: number, weightGrams: number) {
	const db = appDb();
	const card = await getRateCardByArea(db, areaId);
	if (!card) return null;
	return calculateQuote({ rate: rateInputOf(card), codAmount, weightGrams });
}

export const actions: Actions = {
	quote: async ({ request }) => {
		const form = await request.formData();
		const areaId = str(form, 'areaId');
		if (!areaId) return fail(400, { error: 'اختر المنطقة لعرض السعر.', code: 'bad_request' });
		const quote = await quoteFor(
			areaId,
			Number(str(form, 'codAmount') || 0),
			Math.round(Number(str(form, 'weightKg') || 0.5) * 1000)
		);
		if (!quote) return fail(422, { error: 'لا توجد تعريفة لهذه المنطقة.', code: 'no_rate' });
		return { quote };
	},

	create: async ({ request, locals }) => {
		const form = await request.formData();
		const merchantId = str(form, 'merchantId');
		const areaId = str(form, 'areaId');
		if (!merchantId || !areaId) {
			return fail(400, { error: 'التاجر والمنطقة مطلوبان.', code: 'bad_request' });
		}
		try {
			const { shipment } = await createShipment(
				appDb(),
				{
					merchantId,
					areaId,
					recipientName: str(form, 'recipientName'),
					recipientPhone: str(form, 'recipientPhone'),
					recipientAddress: str(form, 'recipientAddress'),
					codAmount: Number(str(form, 'codAmount') || 0),
					weightGrams: Math.round(Number(str(form, 'weightKg') || 0.5) * 1000),
					orderRef: str(form, 'orderRef')
				},
				actorFrom(locals.profile!, request)
			);
			// straight to the sheet the courier will carry, with the dialog already open
			redirect(303, `/shipment/${shipment.code}/waybill?print=1`);
		} catch (err) {
			if (err && typeof err === 'object' && 'status' in err && 'location' in err) throw err;
			return failFromError(err);
		}
	}
};
