import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { actorFrom, appDb, failFromError, int, str } from '#lib/server/web.ts';
import {
	approveSettlement,
	generateSettlement,
	listSettlements,
	paySettlement
} from '#lib/server/services/settlements.ts';
import { DAY_MS, formatNumber, startOfBaghdadDay } from '#lib/domain/clock.ts';
import { merchants } from '#lib/server/db/schema.ts';
import { asc } from 'drizzle-orm';

const STAFF_ROLES = new Set(['admin', 'dispatcher', 'branch']);
const STATUSES = ['draft', 'approved', 'paid'] as const;
type SettlementStatus = (typeof STATUSES)[number];

export const load: PageServerLoad = async ({ url }) => {
	const db = appDb();
	const items = await listSettlements(db);
	const merchantRows = await db
		.select({ id: merchants.id, name: merchants.name, branchId: merchants.branchId })
		.from(merchants)
		.orderBy(asc(merchants.name));
	const statusParam = url.searchParams.get('status');
	const status: SettlementStatus | 'all' = STATUSES.find((s) => s === statusParam) ?? 'all';
	const counts = {
		all: items.length,
		draft: items.filter((s) => s.status === 'draft').length,
		approved: items.filter((s) => s.status === 'approved').length,
		paid: items.filter((s) => s.status === 'paid').length
	};
	const filtered = status === 'all' ? items : items.filter((s) => s.status === status);
	return { items: filtered, merchants: merchantRows, status, counts };
};

function requireStaff(locals: App.Locals, message: string) {
	const profile = locals.profile;
	if (!profile || !STAFF_ROLES.has(profile.role)) {
		return { profile: null, denied: fail(403, { error: message, code: 'forbidden' }) };
	}
	return { profile, denied: null };
}

export const actions: Actions = {
	generate: async ({ request, locals }) => {
		const guard = requireStaff(locals, 'إنشاء التسويات متاح لموظفي الشركة فقط.');
		if (!guard.profile) return guard.denied;
		const form = await request.formData();
		const merchantId = str(form, 'merchantId');
		if (!merchantId) return fail(422, { error: 'اختر التاجر أولاً.', code: 'validation_error' });
		const days = Math.min(90, Math.max(1, int(form, 'days', 7)));
		const now = Date.now();
		const periodStart = startOfBaghdadDay(now) - (days - 1) * DAY_MS;
		try {
			const row = await generateSettlement(
				appDb(),
				{ merchantId, periodStart, periodEnd: now },
				actorFrom(guard.profile, request)
			);
			return {
				ok: true,
				createdId: row.id,
				message: `أنشئت التسوية ${row.code} — ${formatNumber(row.shipmentCount)} شحنة بصافي ${formatNumber(row.netPayable)} ج.م.`
			};
		} catch (err) {
			return failFromError(err);
		}
	},
	approve: async ({ request, locals }) => {
		const guard = requireStaff(locals, 'اعتماد التسويات متاح لموظفي الشركة فقط.');
		if (!guard.profile) return guard.denied;
		const form = await request.formData();
		const id = str(form, 'id');
		if (!id) return fail(400, { error: 'التسوية غير محددة.', code: 'bad_request' });
		try {
			const row = await approveSettlement(appDb(), id, actorFrom(guard.profile, request));
			return { ok: true, message: `اعتمدت التسوية ${row.code}.` };
		} catch (err) {
			return failFromError(err);
		}
	},
	pay: async ({ request, locals }) => {
		const guard = requireStaff(locals, 'دفع التسويات متاح لموظفي الشركة فقط.');
		if (!guard.profile) return guard.denied;
		const form = await request.formData();
		const id = str(form, 'id');
		if (!id) return fail(400, { error: 'التسوية غير محددة.', code: 'bad_request' });
		try {
			const row = await paySettlement(appDb(), id, actorFrom(guard.profile, request));
			return {
				ok: true,
				message: `دفعت التسوية ${row.code} — صافي ${formatNumber(row.netPayable)} ج.م.`
			};
		} catch (err) {
			return failFromError(err);
		}
	}
};
