import { asc, eq } from 'drizzle-orm';
import type { Db } from '../db/index';
import { areas, merchants, shipmentEvents, shipments } from '../db/schema';
import {
	isShipmentStatus,
	statusLabel,
	statusTone,
	type StatusTone
} from '#lib/domain/state-machine.ts';

export type PublicTrackingEvent = {
	status: string;
	label: string;
	at: number;
	note: string;
};

export type PublicTracking = {
	token: string;
	code: string;
	status: string;
	statusLabel: string;
	tone: StatusTone;
	createdAt: number;
	deliveredAt: number | null;
	areaLabel: string;
	codAmount: number;
	merchantName: string;
	orderRef: string;
	timeline: PublicTrackingEvent[];
};

/** Events that are meaningful to the recipient. Internal notes are never exposed. */
const PUBLIC_STATUSES = new Set([
	'registered',
	'picked_up',
	'at_branch',
	'in_transit',
	'arrived_branch',
	'out_for_delivery',
	'delivered',
	'failed_delivery',
	'returned_to_branch',
	'out_for_return',
	'returned',
	'cancelled'
]);

const PUBLIC_NOTES: Record<string, string> = {
	registered: 'تم تسجيل الشحنة لدى التاجر.',
	picked_up: 'تم استلام الشحنة من التاجر.',
	at_branch: 'الشحنة في الفرع.',
	in_transit: 'الشحنة في الطريق إلى فرع الوجهة.',
	arrived_branch: 'وصلت الشحنة إلى فرع الوجهة.',
	out_for_delivery: 'الشحنة مع المندوب وفي طريقها إليك.',
	// no payment claim: the amount due is not a record that the recipient paid
	delivered: 'تم تسليم الشحنة إلى الجهة المرسلة إليها.',
	failed_delivery: 'تعذر التسليم في المحاولة الأولى، وسنعيد المحاولة.',
	returned_to_branch: 'أعيدت الشحنة إلى الفرع.',
	out_for_return: 'الشحنة في طريق الإرجاع إلى التاجر.',
	returned: 'تم إرجاع الشحنة إلى التاجر.',
	cancelled: 'تم إلغاء الشحنة.'
};

/**
 * Public tracking lookup by tracking token or shipment code.
 * Privacy rule: status only — never courier name, phone, or full address.
 */
export async function getPublicTracking(
	db: Db,
	tokenOrCode: string
): Promise<PublicTracking | null> {
	const clean = tokenOrCode.trim().toUpperCase();
	if (!clean) return null;
	const [byToken] = await db
		.select()
		.from(shipments)
		.where(eq(shipments.trackingToken, clean))
		.limit(1);
	let shipment = byToken;
	if (!shipment) {
		const [byCode] = await db.select().from(shipments).where(eq(shipments.code, clean)).limit(1);
		shipment = byCode;
	}
	if (!shipment) return null;

	const [area] = await db.select().from(areas).where(eq(areas.id, shipment.areaId)).limit(1);
	const [merchant] = await db
		.select()
		.from(merchants)
		.where(eq(merchants.id, shipment.merchantId))
		.limit(1);
	const events = await db
		.select()
		.from(shipmentEvents)
		.where(eq(shipmentEvents.shipmentId, shipment.id))
		.orderBy(asc(shipmentEvents.createdAt));

	const timeline: PublicTrackingEvent[] = [];
	const seen = new Set<string>();
	const addStep = (status: string, at: number): void => {
		if (!PUBLIC_STATUSES.has(status)) return;
		const key = `${status}:${at}`;
		if (seen.has(key)) return;
		seen.add(key);
		timeline.push({
			status,
			label: statusLabel(status),
			at,
			note: PUBLIC_NOTES[status] ?? ''
		});
	};
	addStep('registered', shipment.createdAt);
	for (const ev of events) {
		const status = ev.toStatus && isShipmentStatus(ev.toStatus) ? ev.toStatus : ev.type;
		addStep(status, ev.createdAt);
	}
	const current = isShipmentStatus(shipment.status) ? shipment.status : 'registered';
	if (!timeline.some((t) => t.status === current)) {
		addStep(current, shipment.statusChangedAt);
	}
	if (shipment.deliveredAt) addStep('delivered', shipment.deliveredAt);

	return {
		token: shipment.trackingToken,
		code: shipment.code,
		status: current,
		statusLabel: statusLabel(current),
		tone: statusTone(current),
		createdAt: shipment.createdAt,
		deliveredAt: shipment.deliveredAt,
		areaLabel: area ? `${area.city} · ${area.name}` : '',
		codAmount: shipment.codAmount,
		merchantName: merchant?.name ?? '',
		orderRef: shipment.orderRef,
		timeline
	};
}
