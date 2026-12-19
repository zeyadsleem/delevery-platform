import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { actorFrom, appDb, failFromError, str } from '#lib/server/web.ts';
import { getDispatchBoard } from '#lib/server/services/reports.ts';
import { assignCourierToShipment, transitionShipment } from '#lib/server/services/shipments.ts';
import { getShipmentDetailPayload } from '#lib/server/services/shipment-detail.ts';
import { clearEscalation, escalateShipment } from '#lib/server/services/escalations.ts';
import {
	DISPATCH_COLUMNS,
	allowedTransitions,
	isShipmentStatus
} from '#lib/domain/state-machine.ts';

export const load: PageServerLoad = async ({ url }) => {
	const branch = url.searchParams.get('branch');
	return { board: await getDispatchBoard(appDb(), branch) };
};

function pickCourier(
	couriers: { id: string; load: number; capacity: number; status: string }[],
	preferred?: string
): string | null {
	if (preferred) return preferred;
	const active = couriers
		.filter((c) => c.status !== 'offline' && c.load < c.capacity)
		.sort((a, b) => a.load - b.load);
	return active[0]?.id ?? null;
}

export const actions: Actions = {
	/** تصعيد: flags the row for the branch manager with the reason the operator picked. */
	escalate: async ({ request, locals }) => {
		const form = await request.formData();
		const shipmentId = str(form, 'shipmentId');
		const reason = str(form, 'reason');
		if (!shipmentId || !reason) {
			return fail(400, { error: 'اختر الشحنة والسبب.', code: 'bad_request' });
		}
		try {
			await escalateShipment(appDb(), {
				shipmentId,
				reason,
				note: str(form, 'note'),
				actor: actorFrom(locals.profile!, request)
			});
			return { escalated: shipmentId };
		} catch (error) {
			return failFromError(error);
		}
	},
	clearEscalation: async ({ request, locals }) => {
		const form = await request.formData();
		const shipmentId = str(form, 'shipmentId');
		if (!shipmentId) return fail(400, { error: 'لا يوجد رقم شحنة.', code: 'bad_request' });
		try {
			await clearEscalation(appDb(), {
				shipmentId,
				note: str(form, 'note'),
				actor: actorFrom(locals.profile!, request)
			});
			return { cleared: shipmentId };
		} catch (error) {
			return failFromError(error);
		}
	},
	/** The board's in-place detail: the same payload the shipment page renders, by code. */
	detail: async ({ request }) => {
		const code = str(await request.formData(), 'code');
		if (!code) return fail(400, { error: 'لا يوجد رقم شحنة.', code: 'bad_request' });
		const payload = await getShipmentDetailPayload(appDb(), code);
		if (!payload) return fail(404, { error: 'الشحنة غير موجودة.', code: 'not_found' });
		return payload;
	},
	move: async ({ request, locals }) => {
		const db = appDb();
		const form = await request.formData();
		const shipmentId = str(form, 'shipmentId');
		const columnKey = str(form, 'column');
		const col = DISPATCH_COLUMNS.find((c) => c.key === columnKey);
		if (!shipmentId || !col) return fail(400, { error: 'طلب غير صالح.', code: 'bad_request' });
		if (col.key === 'new') {
			return fail(409, {
				error: 'لا يمكن إرجاع شحنة إلى عمود «جديدة».',
				code: 'invalid_transition'
			});
		}
		try {
			const actor = actorFrom(locals.profile!, request);
			const board = await getDispatchBoard(db);
			const to = col.dropStatus;
			if (to === 'out_for_delivery') {
				const courierId = pickCourier(board.couriers, str(form, 'courierId') || undefined);
				if (!courierId) {
					return fail(422, {
						error: 'لا يوجد مندوب متاح بسعة تحميل. أفرغ مندوبا أو أضف مندوبا.',
						code: 'no_courier'
					});
				}
				await assignCourierToShipment(db, shipmentId, courierId, actor);
			} else {
				await transitionShipment(db, { shipmentId, to, actor });
			}
			return { ok: true, moved: shipmentId };
		} catch (err) {
			return failFromError(err);
		}
	},

	transition: async ({ request, locals }) => {
		const db = appDb();
		const form = await request.formData();
		const shipmentId = str(form, 'shipmentId');
		const to = str(form, 'to');
		if (!shipmentId || !isShipmentStatus(to)) {
			return fail(400, { error: 'حالة غير صالحة.', code: 'bad_request' });
		}
		try {
			const actor = actorFrom(locals.profile!, request);
			if (to === 'out_for_delivery') {
				const board = await getDispatchBoard(db);
				const courierId = pickCourier(board.couriers, str(form, 'courierId') || undefined);
				if (!courierId) {
					return fail(422, {
						error: 'لا يوجد مندوب متاح بسعة تحميل.',
						code: 'no_courier'
					});
				}
				await assignCourierToShipment(db, shipmentId, courierId, actor);
			} else {
				await transitionShipment(db, {
					shipmentId,
					to,
					actor,
					failureReason: str(form, 'failureReason') || undefined,
					note: str(form, 'note') || undefined
				});
			}
			return { ok: true, moved: shipmentId };
		} catch (err) {
			return failFromError(err);
		}
	},

	auto: async ({ request, locals }) => {
		const db = appDb();
		try {
			const actor = actorFrom(locals.profile!, request);
			const board = await getDispatchBoard(db);
			const branchCol = board.columns.find((c) => c.key === 'branch');
			const couriers = board.couriers
				.filter((c) => c.status !== 'offline')
				.map((c) => ({ id: c.id, load: c.load, capacity: c.capacity }));
			let assigned = 0;
			for (const card of branchCol?.cards ?? []) {
				if (!allowedTransitions(card.status).includes('out_for_delivery')) continue;
				const courier = couriers
					.filter((c) => c.load < c.capacity)
					.sort((a, b) => a.load - b.load)[0];
				if (!courier) break;
				try {
					await assignCourierToShipment(db, card.id, courier.id, actor);
					courier.load += 1;
					assigned += 1;
				} catch (err) {
					console.error('[dispatch] auto assign skipped', card.code, err);
				}
			}
			if (!assigned) {
				return fail(422, {
					error: 'لا توجد شحنات جاهزة للتوزيع أو لا توجد سعة لدى المناديب.',
					code: 'nothing_to_assign'
				});
			}
			return { ok: true, assigned };
		} catch (err) {
			return failFromError(err);
		}
	}
};
