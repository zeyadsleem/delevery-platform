import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { actorFrom, appDb, failFromError, str } from '#lib/server/web.ts';
import {
	assignCourierToShipment,
	getShipmentDetail,
	transitionShipment
} from '#lib/server/services/shipments.ts';
import { getShipmentDetailPayload } from '#lib/server/services/shipment-detail.ts';
import { isShipmentStatus } from '#lib/domain/state-machine.ts';

export const load: PageServerLoad = async ({ params }) => {
	const payload = await getShipmentDetailPayload(appDb(), params.code);
	if (!payload) error(404, 'لم نعثر على الشحنة المطلوبة.');
	return payload;
};

export const actions: Actions = {
	transition: async ({ request, locals, params }) => {
		const db = appDb();
		const form = await request.formData();
		const to = str(form, 'to');
		if (!isShipmentStatus(to)) return fail(400, { error: 'حالة غير صالحة.', code: 'bad_request' });
		try {
			const detail = await getShipmentDetail(db, params.code);
			if (!detail) return fail(404, { error: 'الشحنة غير موجودة.', code: 'not_found' });
			const actor = actorFrom(locals.profile!, request);
			if (to === 'out_for_delivery') {
				const courierId = str(form, 'courierId');
				if (!courierId) return fail(422, { error: 'اختر مندوبا أولا.', code: 'no_courier' });
				await assignCourierToShipment(db, detail.shipment.id, courierId, actor);
			} else {
				await transitionShipment(db, {
					shipmentId: detail.shipment.id,
					to,
					actor,
					failureReason: str(form, 'failureReason') || undefined,
					note: str(form, 'note') || undefined
				});
			}
			return { ok: true, moved: to };
		} catch (err) {
			return failFromError(err);
		}
	}
};
