import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { actorFrom, appDb, failFromError, int, num, str } from '#lib/server/web.ts';
import { getMerchantBoard } from '#lib/server/services/reports.ts';
import { createShipment } from '#lib/server/services/shipments.ts';
import { createPickupRequest } from '#lib/server/services/pickups.ts';
import { startOfBaghdadDay } from '#lib/domain/clock.ts';
import type { ShipmentStatus } from '#lib/domain/state-machine.ts';

function baghdadInput(epochMs: number): string {
	return new Date(epochMs + 3 * 3600 * 1000).toISOString().slice(0, 16);
}

const IN_TRANSIT: ShipmentStatus[] = [
	'registered',
	'picked_up',
	'at_branch',
	'in_transit',
	'arrived_branch',
	'out_for_delivery'
];
const RETURNED: ShipmentStatus[] = [
	'failed_delivery',
	'returned_to_branch',
	'out_for_return',
	'returned'
];

const TABS = ['shipments', 'requests', 'wallet', 'reports'] as const;
type MerchantTab = (typeof TABS)[number];

export const load: PageServerLoad = async ({ url, locals }) => {
	const profile = locals.profile;
	if (!profile?.merchantId) error(403, 'هذه الصفحة مخصصة لحسابات التجار.');
	const db = appDb();
	const board = await getMerchantBoard(db, profile.merchantId);
	if (!board) error(404, 'حساب التاجر غير موجود.');

	const tabRaw = url.searchParams.get('tab') ?? 'shipments';
	const tab: MerchantTab = TABS.find((t) => t === tabRaw) ?? 'shipments';
	const filterRaw = url.searchParams.get('filter');
	const filter: 'all' | 'in_transit' | 'returned' =
		filterRaw === 'in_transit' || filterRaw === 'returned' ? filterRaw : 'all';

	const matching = board.shipments.filter((s) => {
		if (filter === 'in_transit') return IN_TRANSIT.includes(s.status);
		if (filter === 'returned') return RETURNED.includes(s.status);
		return true;
	});

	const areaMap = new Map<string, { name: string; count: number; cod: number; fees: number }>();
	for (const s of board.shipments) {
		const key = s.areaName || 'غير محدد';
		const row = areaMap.get(key) ?? { name: key, count: 0, cod: 0, fees: 0 };
		row.count += 1;
		if (s.status === 'delivered') row.cod += s.codAmount;
		row.fees += s.totalFee;
		areaMap.set(key, row);
	}
	const byArea = [...areaMap.values()].sort((a, b) => b.count - a.count);
	const reports = {
		byArea,
		totalCod: board.shipments
			.filter((s) => s.status === 'delivered')
			.reduce((sum, s) => sum + s.codAmount, 0),
		totalFees: board.shipments.reduce((sum, s) => sum + s.totalFee, 0),
		delivered: board.kpis.delivered,
		inTransit: board.counts.inTransit,
		returned: board.counts.returned
	};

	const todayStart = startOfBaghdadDay(Date.now());
	const windowDay =
		Date.now() > todayStart + 15 * 3600 * 1000 ? todayStart + 24 * 3600 * 1000 : todayStart;

	return {
		board,
		tab,
		filter,
		matchingTotal: matching.length,
		shipments: matching.slice(0, 12),
		reports,
		pickupDefaults: {
			windowStart: baghdadInput(windowDay + 16 * 3600 * 1000),
			windowEnd: baghdadInput(windowDay + 18 * 3600 * 1000)
		}
	};
};

export const actions: Actions = {
	createShipment: async ({ request, locals }) => {
		const profile = locals.profile;
		if (!profile?.merchantId)
			return fail(403, { error: 'هذه العملية مخصصة للتجار.', code: 'forbidden' });
		const form = await request.formData();
		const areaId = str(form, 'areaId');
		const recipientName = str(form, 'recipientName');
		const recipientPhone = str(form, 'recipientPhone');
		const recipientAddress = str(form, 'recipientAddress');
		const codAmount = num(form, 'codAmount');
		const weightGrams = int(form, 'weightGrams', 500);
		const orderRef = str(form, 'orderRef');
		try {
			const actor = actorFrom(profile, request);
			const res = await createShipment(
				appDb(),
				{
					merchantId: profile.merchantId,
					areaId,
					recipientName,
					recipientPhone,
					recipientAddress,
					codAmount,
					weightGrams,
					orderRef: orderRef || undefined,
					idempotencyKey: str(form, 'idempotencyKey') || null,
					addressOverride: str(form, 'addressOverride')
				},
				actor
			);
			return {
				ok: true,
				message: `تم إنشاء الشحنة ${res.shipment.code}.`,
				createdCode: res.shipment.code,
				createdId: res.shipment.id
			};
		} catch (err) {
			return failFromError(err, 422);
		}
	},

	createPickup: async ({ request, locals }) => {
		const profile = locals.profile;
		if (!profile?.merchantId)
			return fail(403, { error: 'هذه العملية مخصصة للتجار.', code: 'forbidden' });
		const form = await request.formData();
		const area = str(form, 'area');
		const shipmentCount = int(form, 'shipmentCount', 0);
		const fromRaw = str(form, 'windowStart');
		const toRaw = str(form, 'windowEnd');
		const windowStart = fromRaw ? Date.parse(fromRaw) : NaN;
		const windowEnd = toRaw ? Date.parse(toRaw) : NaN;
		const note = str(form, 'note');
		if (!area) return fail(422, { error: 'اختر منطقة الاستلام.', code: 'validation_error' });
		if (!Number.isFinite(windowStart) || !Number.isFinite(windowEnd)) {
			return fail(422, { error: 'حدد وقت بداية ونهاية الاستلام.', code: 'validation_error' });
		}
		try {
			const actor = actorFrom(profile, request);
			const req = await createPickupRequest(
				appDb(),
				{
					merchantId: profile.merchantId,
					area,
					shipmentCount,
					windowStart,
					windowEnd,
					note: note || undefined
				},
				actor
			);
			return {
				ok: true,
				message: 'تم إرسال طلب الاستلام. سيتصل بك المندوب خلال ساعتين.',
				createdPickupId: req.id
			};
		} catch (err) {
			return failFromError(err, 422);
		}
	}
};
