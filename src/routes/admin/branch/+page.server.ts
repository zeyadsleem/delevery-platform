import { fail } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { actorFrom, appDb, failFromError, int, num, str } from '#lib/server/web.ts';
import { parseCairoInput } from '#lib/domain/clock.ts';
import { getBranchBoard, listBranchOptions } from '#lib/server/services/reports.ts';
import { courierHandover } from '#lib/server/services/shipments.ts';
import {
	cancelPickupRequest,
	completePickupRequest,
	confirmPickupRequest,
	createPickupRequest,
	listPickupRequests
} from '#lib/server/services/pickups.ts';
import { merchants } from '#lib/server/db/schema.ts';

export const load: PageServerLoad = async ({ url, locals }) => {
	const db = appDb();
	const branches = await listBranchOptions(db);
	const branchId =
		url.searchParams.get('branch') ?? locals.profile?.branchId ?? branches[0]?.id ?? 'br_krd';
	const day = url.searchParams.get('day') === 'yesterday' ? 'yesterday' : 'today';
	const tabRaw = url.searchParams.get('tab');
	const tab: 'all' | 'inside' | 'returned' =
		tabRaw === 'inside' || tabRaw === 'returned' ? tabRaw : 'all';
	const [board, pickups, merchantRows] = await Promise.all([
		getBranchBoard(db, branchId, day),
		listPickupRequests(db),
		db
			.select({ id: merchants.id, name: merchants.name })
			.from(merchants)
			.where(eq(merchants.branchId, branchId))
	]);
	const filteredPickups = pickups.filter(
		(p) => p.branchId === branchId && p.status !== 'cancelled'
	);
	return { board, branches, branchId, day, tab, pickups: filteredPickups, merchants: merchantRows };
};

export const actions: Actions = {
	handover: async ({ request, locals }) => {
		const db = appDb();
		const form = await request.formData();
		const courierId = str(form, 'courierId');
		const amount = num(form, 'amount');
		if (!courierId) return fail(400, { error: 'المندوب غير محدد.', code: 'bad_request' });
		try {
			const actor = actorFrom(locals.profile!, request);
			const res = await courierHandover(
				db,
				{ courierId, amount, idempotencyKey: str(form, 'idempotencyKey') || null },
				actor
			);
			return {
				ok: true,
				message: `استلمت عهدة ${res.amount.toLocaleString('en-US')} ج.م — قيد ${res.entryNo}.`
			};
		} catch (err) {
			return failFromError(err);
		}
	},

	pickupCreate: async ({ request, locals }) => {
		const db = appDb();
		const form = await request.formData();
		const merchantId = str(form, 'merchantId');
		const area = str(form, 'area');
		const shipmentCount = int(form, 'shipmentCount', 0);
		// the form sends Cairo wall-clock time; Date.parse would read it in the server's zone
		const windowStart = parseCairoInput(str(form, 'windowStart'));
		const windowEnd = parseCairoInput(str(form, 'windowEnd'));
		if (!merchantId) return fail(422, { error: 'اختر التاجر.', code: 'validation_error' });
		if (!Number.isFinite(windowStart) || !Number.isFinite(windowEnd)) {
			return fail(422, { error: 'حدد وقت بداية ونهاية الاستلام.', code: 'validation_error' });
		}
		if (windowEnd <= windowStart) {
			return fail(422, {
				error: 'نهاية نافذة الاستلام يجب أن تكون بعد بدايتها.',
				code: 'validation_error'
			});
		}
		try {
			const actor = actorFrom(locals.profile!, request);
			await createPickupRequest(
				db,
				{
					merchantId,
					area,
					shipmentCount,
					windowStart,
					windowEnd,
					note: str(form, 'note')
				},
				actor
			);
			return { ok: true, message: 'سجل طلب الاستلام من التاجر.' };
		} catch (err) {
			return failFromError(err);
		}
	},

	pickupConfirm: async ({ request, locals }) => {
		const form = await request.formData();
		const id = str(form, 'id');
		if (!id) return fail(400, { error: 'طلب غير صالح.', code: 'bad_request' });
		try {
			const actor = actorFrom(locals.profile!, request);
			await confirmPickupRequest(appDb(), id, actor);
			return { ok: true, message: 'تم تأكيد موعد الاستلام وإبلاغ التاجر.' };
		} catch (err) {
			return failFromError(err);
		}
	},

	pickupComplete: async ({ request, locals }) => {
		const form = await request.formData();
		const id = str(form, 'id');
		if (!id) return fail(400, { error: 'طلب غير صالح.', code: 'bad_request' });
		try {
			const actor = actorFrom(locals.profile!, request);
			await completePickupRequest(appDb(), id, actor);
			return { ok: true, message: 'تم تسجيل استلام الشحنات من التاجر.' };
		} catch (err) {
			return failFromError(err);
		}
	},

	pickupCancel: async ({ request, locals }) => {
		const form = await request.formData();
		const id = str(form, 'id');
		if (!id) return fail(400, { error: 'طلب غير صالح.', code: 'bad_request' });
		try {
			const actor = actorFrom(locals.profile!, request);
			await cancelPickupRequest(appDb(), id, actor);
			return { ok: true, message: 'ألغي طلب الاستلام.' };
		} catch (err) {
			return failFromError(err);
		}
	}
};
