import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { actorFrom, appDb, failFromError } from '#lib/server/web.ts';
import {
	approveSettlement,
	getSettlementDetail,
	paySettlement
} from '#lib/server/services/settlements.ts';
import { ACCOUNT_BY_CODE } from '#lib/server/services/ledger.ts';
import { formatNumber } from '#lib/domain/clock.ts';

const STAFF_ROLES = new Set(['admin', 'dispatcher', 'branch']);

export const load: PageServerLoad = async ({ params, locals }) => {
	const profile = locals.profile;
	if (!profile) error(401, 'يلزم تسجيل الدخول.');
	const detail = await getSettlementDetail(appDb(), params.id);
	if (!detail) error(404, 'لم نعثر على التسوية المطلوبة.');
	const isStaff = STAFF_ROLES.has(profile.role);
	if (!isStaff && profile.merchantId !== detail.settlement.merchantId) {
		error(403, 'لا تملك صلاحية عرض هذه التسوية.');
	}
	const journalLines = (detail.journal?.lines ?? []).map((line) => ({
		id: line.id,
		accountCode: line.accountCode,
		accountName: ACCOUNT_BY_CODE[line.accountCode]?.name ?? line.accountCode,
		debit: line.debit,
		credit: line.credit,
		memo: line.memo
	}));
	return { detail, isStaff, journalLines };
};

export const actions: Actions = {
	approve: async ({ params, request, locals }) => {
		const profile = locals.profile;
		if (!profile || !STAFF_ROLES.has(profile.role)) {
			return fail(403, { error: 'اعتماد التسويات متاح لموظفي الشركة فقط.', code: 'forbidden' });
		}
		try {
			const row = await approveSettlement(appDb(), params.id, actorFrom(profile, request));
			return { ok: true, message: `اعتمدت التسوية ${row.code}.` };
		} catch (err) {
			return failFromError(err);
		}
	},
	pay: async ({ params, request, locals }) => {
		const profile = locals.profile;
		if (!profile || !STAFF_ROLES.has(profile.role)) {
			return fail(403, { error: 'دفع التسويات متاح لموظفي الشركة فقط.', code: 'forbidden' });
		}
		try {
			const row = await paySettlement(appDb(), params.id, actorFrom(profile, request));
			return {
				ok: true,
				message: `دفعت التسوية ${row.code} — صافي ${formatNumber(row.netPayable)} ج.م.`
			};
		} catch (err) {
			return failFromError(err);
		}
	}
};
