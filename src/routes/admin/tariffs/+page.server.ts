import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { actorFrom, appDb, failFromError, num, str } from '#lib/server/web.ts';
import { listRateCards, updateRateCard } from '#lib/server/services/tariffs.ts';

const STAFF_ROLES = new Set(['admin', 'dispatcher', 'branch']);

export const load: PageServerLoad = async () => {
	const cards = await listRateCards(appDb());
	return { cards };
};

export const actions: Actions = {
	update: async ({ request, locals }) => {
		const profile = locals.profile;
		if (!profile || !STAFF_ROLES.has(profile.role)) {
			return fail(403, { error: 'تعديل التعريفات متاح لموظفي الشركة فقط.', code: 'forbidden' });
		}
		const form = await request.formData();
		const areaId = str(form, 'areaId');
		if (!areaId) return fail(422, { error: 'المنطقة غير محددة.', code: 'validation_error' });
		const baseFee = num(form, 'baseFee', Number.NaN);
		const codFeePct = num(form, 'codFeePct', Number.NaN);
		const codFeeBps = Math.round(codFeePct * 100);
		if (
			!Number.isFinite(codFeePct) ||
			codFeePct < 0 ||
			codFeePct > 100 ||
			Math.abs(codFeePct * 100 - codFeeBps) > 1e-6
		) {
			return fail(422, {
				error: 'عمولة التحصيل يجب أن تكون نسبة بين 0 و 100 بمنزلتين عشريتين كحد أقصى.',
				code: 'validation_error'
			});
		}
		const returnFee = num(form, 'returnFee', Number.NaN);
		const weightIncludedG = num(form, 'weightIncludedG', Number.NaN);
		const extraKgFee = num(form, 'extraKgFee', Number.NaN);
		try {
			const card = await updateRateCard(
				appDb(),
				{ areaId, baseFee, codFeeBps, returnFee, weightIncludedG, extraKgFee },
				actorFrom(profile, request)
			);
			return {
				ok: true,
				updatedAreaId: card.areaId,
				message: `تم تحديث تعريفة منطقة ${card.areaName} (${card.city}).`
			};
		} catch (err) {
			return failFromError(err, 422);
		}
	}
};
