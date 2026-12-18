import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { appDb, int, num, str } from '#lib/server/web.ts';
import { listRateCards, rateInputOf } from '#lib/server/services/tariffs.ts';
import { getMerchantBoard } from '#lib/server/services/reports.ts';
import { calculateQuote, type Quote, type RateCardInput } from '#lib/server/domain/pricing.ts';

export const load: PageServerLoad = async ({ locals }) => {
	const profile = locals.profile;
	if (!profile?.merchantId) error(403, 'هذه الصفحة مخصصة لحسابات التجار.');
	const db = appDb();
	const cards = await listRateCards(db);
	const board = await getMerchantBoard(db, profile.merchantId);
	if (!board) error(404, 'حساب التاجر غير موجود.');
	return {
		merchantName: board.merchant.name,
		areas: cards.map((c) => ({
			areaId: c.areaId,
			areaName: c.areaName,
			city: c.city,
			baseFee: c.baseFee,
			hasCard: c.id !== ''
		}))
	};
};

export const actions: Actions = {
	quote: async ({ request, locals }) => {
		const profile = locals.profile;
		if (!profile?.merchantId) {
			return fail(403, { error: 'هذه العملية مخصصة للتجار.', code: 'forbidden' });
		}
		const form = await request.formData();
		const areaId = str(form, 'areaId');
		const codAmount = num(form, 'codAmount', Number.NaN);
		const weightGrams = int(form, 'weightGrams', Number.NaN);

		if (!areaId) {
			return fail(422, { error: 'اختر المنطقة أولاً.', code: 'validation_error' });
		}
		if (!Number.isFinite(codAmount) || codAmount < 0 || codAmount > 100_000_000) {
			return fail(422, {
				error: 'مبلغ التحصيل يجب أن يكون رقماً بين 0 و 100,000,000 ج.م.',
				code: 'validation_error'
			});
		}
		if (!Number.isInteger(weightGrams) || weightGrams < 1 || weightGrams > 100_000) {
			return fail(422, {
				error: 'الوزن يجب أن يكون رقماً صحيحاً بين 1 و 100,000 غرام.',
				code: 'validation_error'
			});
		}

		const cards = await listRateCards(appDb());
		const card = cards.find((c) => c.areaId === areaId);
		if (!card) {
			return fail(422, { error: 'المنطقة المختارة غير موجودة.', code: 'validation_error' });
		}
		if (card.id === '') {
			return fail(422, {
				error: `لم تُحدَّد تعريفة لمنطقة ${card.areaName} بعد.`,
				code: 'validation_error'
			});
		}

		const rate: RateCardInput = rateInputOf(card);
		const quote: Quote = calculateQuote({ rate, codAmount, weightGrams });
		return {
			ok: true,
			quote,
			areaId: card.areaId,
			areaName: card.areaName,
			city: card.city,
			rate,
			codAmount: quote.codAmount,
			weightGrams: quote.weightGrams
		};
	}
};
