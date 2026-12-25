import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { asc } from 'drizzle-orm';
import { actorFrom, appDb, failFromError, str } from '#lib/server/web.ts';
import { areas, merchants } from '#lib/server/db/schema.ts';
import { createShipment } from '#lib/server/services/shipments.ts';
import { addAreaStreet, checkAddress, listAllAreaStreets } from '#lib/server/services/address.ts';
import { getRateCardByArea, rateInputOf } from '#lib/server/services/tariffs.ts';
import { calculateQuote } from '#lib/server/domain/pricing.ts';

export const load: PageServerLoad = async () => {
	const db = appDb();
	const [merchantRows, areaRows, streetsByArea] = await Promise.all([
		db
			.select({ id: merchants.id, name: merchants.name, code: merchants.code })
			.from(merchants)
			.orderBy(asc(merchants.name)),
		db
			.select({ id: areas.id, name: areas.name, branchId: areas.branchId })
			.from(areas)
			.orderBy(asc(areas.name)),
		// The address field is dependent on the area: its suggestions and hint are the
		// chosen area's own streets, because that list is what the address is checked
		// against before the area's tariff prices the shipment.
		listAllAreaStreets(db)
	]);
	return { merchants: merchantRows, areas: areaRows, streetsByArea };
};

/** The fee the operator will be charged, computed from the area's own rate card. */
async function quoteFor(areaId: string, codAmount: number, weightGrams: number) {
	const db = appDb();
	const card = await getRateCardByArea(db, areaId);
	if (!card) return null;
	return calculateQuote({ rate: rateInputOf(card), codAmount, weightGrams });
}

/** The verdict shown under the address field, asked before the save is attempted. */
async function addressVerdict(areaId: string, address: string) {
	if (!areaId || address.trim().length < 3) return null;
	const check = await checkAddress(appDb(), areaId, address);
	if (!check) return null;
	return {
		kind: check.kind,
		matched: check.kind === 'match',
		hit: check.match.hit,
		unknown: check.match.unknown,
		areaName: check.areaName,
		otherArea: check.otherArea,
		known: check.streets.slice(0, 10).map((s) => s.name)
	};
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

	/** Called as the operator leaves the address field, so a miss is visible before the save. */
	checkAddress: async ({ request }) => {
		const form = await request.formData();
		const verdict = await addressVerdict(str(form, 'areaId'), str(form, 'addressText'));
		return { verdict };
	},

	/** The operator's fix for a miss: the street really is in this area, the list was short. */
	addStreet: async ({ request, locals }) => {
		const form = await request.formData();
		const areaId = str(form, 'areaId');
		const name = str(form, 'streetName').trim();
		if (!areaId) return fail(400, { error: 'اختر المنطقة أولًا.', code: 'bad_request' });
		if (name.length < 3) {
			return fail(422, { error: 'اكتب اسم الشارع أو المعلم لإضافته.', code: 'validation_error' });
		}
		try {
			const { street, created } = await addAreaStreet(
				appDb(),
				{ areaId, name, kind: str(form, 'streetKind') === 'landmark' ? 'landmark' : 'street' },
				actorFrom(locals.profile!, request)
			);
			const verdict = await addressVerdict(areaId, str(form, 'addressText'));
			return {
				added: { name: street.name, created },
				verdict,
				notice: created
					? `أُضيف «${street.name}» إلى قائمة المنطقة.`
					: `«${street.name}» كان موجودًا في قائمة المنطقة بالفعل.`
			};
		} catch (err) {
			return failFromError(err);
		}
	},

	create: async ({ request, locals }) => {
		const form = await request.formData();
		const merchantId = str(form, 'merchantId');
		const areaId = str(form, 'areaId');
		if (!merchantId || !areaId) {
			return fail(400, { error: 'التاجر والمنطقة مطلوبان.', code: 'bad_request' });
		}
		try {
			// The address↔area refusal itself lives in createShipment, so this screen,
			// the merchant screen, and the API all enforce the same binding; the verdict
			// rides back in the error for the screen to show.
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
					orderRef: str(form, 'orderRef'),
					idempotencyKey: str(form, 'idempotencyKey') || null,
					addressOverride: str(form, 'addressOverride')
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
