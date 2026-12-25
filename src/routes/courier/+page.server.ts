import { error, fail } from '@sveltejs/kit';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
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
import { isShipmentStatus, statusLabel, statusTone } from '#lib/domain/state-machine.ts';

const VIEWS = ['tasks', 'map', 'wallet', 'account'] as const;
type CourierView = (typeof VIEWS)[number];

export const load: PageServerLoad = async ({ url, locals }) => {
	const profile = locals.profile;
	if (!profile?.courierId) error(403, 'هذه الصفحة مخصصة لحسابات المندوبين.');
	const db = appDb();
	const board = await getCourierBoard(db, profile.courierId);
	if (!board) error(404, 'حساب المندوب غير موجود.');

	// The board service reads the courier's first 200 assigned rows of all time and
	// filters afterwards, so a courier with a long history never sees new tasks.
	// The courier screen asks for the open tasks directly instead.
	const taskRows = await db
		.select({ shipment: shipments, areaName: areas.name })
		.from(shipments)
		.leftJoin(areas, eq(areas.id, shipments.areaId))
		.where(
			and(
				eq(shipments.assignedCourierId, profile.courierId),
				inArray(shipments.status, ['out_for_delivery', 'failed_delivery'])
			)
		)
		.orderBy(asc(shipments.createdAt));
	board.tasks = taskRows.map(({ shipment, areaName }) => {
		const status = isShipmentStatus(shipment.status) ? shipment.status : 'out_for_delivery';
		return {
			id: shipment.id,
			code: shipment.code,
			recipientName: shipment.recipientName,
			recipientPhone: shipment.recipientPhone,
			recipientAddress: shipment.recipientAddress,
			areaName: areaName ?? '',
			codAmount: shipment.codAmount,
			totalFee: shipment.totalFee,
			status,
			statusLabel: statusLabel(status),
			tone: statusTone(status),
			failureReason: shipment.failureReason,
			createdAt: shipment.createdAt
		};
	});
	const active = board.tasks.filter((t) => t.status === 'out_for_delivery');
	board.nextTask = active[0] ?? null;
	board.queue = active.slice(1);
	board.totalTasks = board.tasks.length;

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
		if (!shipmentId) return fail(422, { error: 'حدد الشحنة أولا.', code: 'validation_error' });
		// Delivery posts the full COD amount into the courier's custody, so the amount the
		// courier says they collected must be stated and must match before anything moves.
		// There is no partial-collection record in the ledger; recording one as a full
		// collection would make custody claim cash the courier may not be holding.
		if (!str(form, 'collectedAmount'))
			return fail(422, {
				error: 'أكد مبلغ التحصيل الذي استلمته نقدا قبل تسجيل التسليم.',
				code: 'validation_error'
			});
		const collectedAmount = num(form, 'collectedAmount', Number.NaN);
		try {
			const db = appDb();
			const [row] = await db
				.select({
					code: shipments.code,
					codAmount: shipments.codAmount,
					assignedCourierId: shipments.assignedCourierId
				})
				.from(shipments)
				.where(eq(shipments.id, shipmentId))
				.limit(1);
			if (!row) return fail(404, { error: 'الشحنة غير موجودة.', code: 'not_found' });
			if (row.assignedCourierId !== profile.courierId)
				return fail(403, { error: 'الشحنة غير مسندة إلى هذا المندوب.', code: 'not_assigned' });
			if (!Number.isInteger(collectedAmount) || collectedAmount !== row.codAmount)
				return fail(422, {
					error:
						row.codAmount > 0
							? `مبلغ التحصيل المؤكد لا يطابق مبلغ الشحنة ${row.code} (${row.codAmount} ج.م). التحصيل الجزئي غير مسجل في النظام، فلا تسجل التسليم حتى تستلم المبلغ كاملا أو ترجع للفرع.`
							: `الشحنة ${row.code} بلا مبلغ تحصيل، فأكد صفرا.`,
					code: 'cod_mismatch'
				});
			const actor = actorFrom(profile, request);
			const shipment = await courierDeliver(
				db,
				shipmentId,
				{ id: profile.courierId, name: profile.displayName },
				actor,
				note
			);
			const amount =
				shipment.codAmount > 0 ? ` وتأكيد استلام ${shipment.codAmount} ج.م نقدا في عهدتك` : '';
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
		if (!shipmentId) return fail(422, { error: 'حدد الشحنة أولا.', code: 'validation_error' });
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
			const res = await courierHandover(
				appDb(),
				{
					courierId: profile.courierId,
					amount,
					idempotencyKey: str(form, 'idempotencyKey') || null
				},
				actor
			);
			return {
				ok: true,
				message: `تم تسجيل توريد ${res.amount} ج.م بموجب القيد ${res.entryNo}.`,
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
