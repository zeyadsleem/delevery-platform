import { error, fail } from '@sveltejs/kit';
import { and, desc, eq } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { actorFrom, appDb, failFromError, num, str } from '#lib/server/web.ts';
import { getCourierBoard } from '#lib/server/services/reports.ts';
import {
	courierDeliver,
	courierFailDelivery,
	courierHandover,
	updateCourierPosition
} from '#lib/server/services/shipments.ts';
import { areas, journalEntries, shipmentEvents, shipments } from '#lib/server/db/schema.ts';

const VIEWS = ['tasks', 'map', 'wallet', 'account'] as const;
type CourierView = (typeof VIEWS)[number];

export const load: PageServerLoad = async ({ url, locals }) => {
	const profile = locals.profile;
	if (!profile?.courierId) error(403, 'هذه الصفحة مخصصة لحسابات المندوبين.');
	const db = appDb();
	const board = await getCourierBoard(db, profile.courierId);
	if (!board) error(404, 'حساب المندوب غير موجود.');

	const viewRaw = url.searchParams.get('view') ?? 'tasks';
	const view: CourierView = VIEWS.find((v) => v === viewRaw) ?? 'tasks';

	const [recentDeliveries, handovers, areaRows] = await Promise.all([
		db
			.select({
				code: shipments.code,
				recipientName: shipments.recipientName,
				codAmount: shipments.codAmount,
				totalFee: shipments.totalFee,
				createdAt: shipmentEvents.createdAt
			})
			.from(shipmentEvents)
			.innerJoin(shipments, eq(shipments.id, shipmentEvents.shipmentId))
			.where(
				and(
					eq(shipmentEvents.courierId, profile.courierId),
					eq(shipmentEvents.toStatus, 'delivered')
				)
			)
			.orderBy(desc(shipmentEvents.createdAt))
			.limit(15),
		db
			.select({
				entryNo: journalEntries.entryNo,
				description: journalEntries.description,
				postedAt: journalEntries.postedAt
			})
			.from(journalEntries)
			.where(
				and(
					eq(journalEntries.refType, 'courier_handover'),
					eq(journalEntries.refId, profile.courierId)
				)
			)
			.orderBy(desc(journalEntries.postedAt))
			.limit(15),
		db
			.select({ id: areas.id, name: areas.name, lat: areas.lat, lng: areas.lng })
			.from(areas)
			.orderBy(areas.name)
	]);

	return { board, view, recentDeliveries, handovers, areas: areaRows };
};

export const actions: Actions = {
	deliver: async ({ request, locals }) => {
		const profile = locals.profile;
		if (!profile?.courierId)
			return fail(403, { error: 'هذه العملية مخصصة للمندوبين.', code: 'forbidden' });
		const form = await request.formData();
		const shipmentId = str(form, 'shipmentId');
		const note = str(form, 'note');
		if (!shipmentId) return fail(422, { error: 'حدد الشحنة أولاً.', code: 'validation_error' });
		try {
			const db = appDb();
			const actor = actorFrom(profile, request);
			const shipment = await courierDeliver(
				db,
				shipmentId,
				{ id: profile.courierId, name: profile.displayName },
				actor,
				note
			);
			const amount = shipment.codAmount > 0 ? ` وتحصيل ${shipment.codAmount} د.ع` : '';
			return { ok: true, message: `تم تسجيل تسليم الشحنة ${shipment.code}${amount}.` };
		} catch (err) {
			return failFromError(err, 422);
		}
	},

	fail: async ({ request, locals }) => {
		const profile = locals.profile;
		if (!profile?.courierId)
			return fail(403, { error: 'هذه العملية مخصصة للمندوبين.', code: 'forbidden' });
		const form = await request.formData();
		const shipmentId = str(form, 'shipmentId');
		const reason = str(form, 'reason');
		if (!shipmentId) return fail(422, { error: 'حدد الشحنة أولاً.', code: 'validation_error' });
		try {
			const db = appDb();
			const actor = actorFrom(profile, request);
			const shipment = await courierFailDelivery(
				db,
				shipmentId,
				{ id: profile.courierId, name: profile.displayName },
				reason,
				actor
			);
			return { ok: true, message: `تم تسجيل تعذر تسليم الشحنة ${shipment.code}.` };
		} catch (err) {
			return failFromError(err, 422);
		}
	},

	handover: async ({ request, locals }) => {
		const profile = locals.profile;
		if (!profile?.courierId)
			return fail(403, { error: 'هذه العملية مخصصة للمندوبين.', code: 'forbidden' });
		const form = await request.formData();
		const amount = num(form, 'amount');
		try {
			const actor = actorFrom(profile, request);
			const res = await courierHandover(appDb(), { courierId: profile.courierId, amount }, actor);
			return {
				ok: true,
				message: `تم تسجيل توريد ${res.amount} د.ع بموجب القيد ${res.entryNo}.`,
				entryNo: res.entryNo
			};
		} catch (err) {
			return failFromError(err, 422);
		}
	},

	updatePosition: async ({ request, locals }) => {
		const profile = locals.profile;
		if (!profile?.courierId)
			return fail(403, { error: 'هذه العملية مخصصة للمندوبين.', code: 'forbidden' });
		const form = await request.formData();
		const lat = num(form, 'lat');
		const lng = num(form, 'lng');
		try {
			await updateCourierPosition(appDb(), { courierId: profile.courierId, lat, lng });
			return { ok: true, message: 'تم تحديث موقعك على الخريطة.' };
		} catch (err) {
			return failFromError(err, 422);
		}
	}
};
