/**
 * Shipment state machine: 12 stages, single Arabic label per stage.
 * Every status change in the platform goes through `assertTransition`.
 */

export const SHIPMENT_STATUSES = [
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
] as const;

export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

export type StatusTone = 'new' | 'branch' | 'transit' | 'courier' | 'done' | 'failed' | 'muted';

export type StatusMeta = {
	key: ShipmentStatus;
	label: string;
	tone: StatusTone;
};

export const STATUS_META: Record<ShipmentStatus, StatusMeta> = {
	registered: { key: 'registered', label: 'جديدة', tone: 'new' },
	picked_up: { key: 'picked_up', label: 'تم الاستلام من التاجر', tone: 'branch' },
	at_branch: { key: 'at_branch', label: 'في الفرع', tone: 'branch' },
	in_transit: { key: 'in_transit', label: 'في الطريق', tone: 'transit' },
	arrived_branch: { key: 'arrived_branch', label: 'وصل فرع الوجهة', tone: 'transit' },
	out_for_delivery: { key: 'out_for_delivery', label: 'مع المندوب', tone: 'courier' },
	delivered: { key: 'delivered', label: 'تم التسليم', tone: 'done' },
	failed_delivery: { key: 'failed_delivery', label: 'تعذر التسليم', tone: 'failed' },
	returned_to_branch: { key: 'returned_to_branch', label: 'مرتجعة للفرع', tone: 'failed' },
	out_for_return: { key: 'out_for_return', label: 'في طريق الإرجاع', tone: 'failed' },
	returned: { key: 'returned', label: 'مرتجعة', tone: 'muted' },
	cancelled: { key: 'cancelled', label: 'ملغاة', tone: 'muted' }
};

const TRANSITIONS: Record<ShipmentStatus, readonly ShipmentStatus[]> = {
	registered: ['picked_up', 'at_branch', 'cancelled'],
	picked_up: ['at_branch', 'cancelled'],
	at_branch: ['in_transit', 'out_for_delivery', 'returned', 'cancelled'],
	in_transit: ['arrived_branch'],
	arrived_branch: ['out_for_delivery', 'returned_to_branch'],
	out_for_delivery: ['delivered', 'failed_delivery', 'at_branch'],
	failed_delivery: ['out_for_delivery', 'at_branch', 'returned_to_branch', 'out_for_return'],
	returned_to_branch: ['out_for_delivery', 'out_for_return', 'returned'],
	out_for_return: ['returned'],
	returned: [],
	delivered: [],
	cancelled: []
};

export function isShipmentStatus(value: string): value is ShipmentStatus {
	return (SHIPMENT_STATUSES as readonly string[]).includes(value);
}

export function statusLabel(status: string): string {
	return isShipmentStatus(status) ? STATUS_META[status].label : status;
}

export function statusTone(status: string): StatusTone {
	return isShipmentStatus(status) ? STATUS_META[status].tone : 'muted';
}

export function allowedTransitions(from: ShipmentStatus): readonly ShipmentStatus[] {
	return TRANSITIONS[from];
}

export function canTransition(from: ShipmentStatus, to: ShipmentStatus): boolean {
	return TRANSITIONS[from].includes(to);
}

export class TransitionError extends Error {
	readonly code = 'invalid_transition';
	readonly status = 409;
	constructor(
		readonly shipmentCode: string,
		readonly from: ShipmentStatus,
		readonly to: ShipmentStatus
	) {
		super(
			`لا يمكن نقل الشحنة ${shipmentCode} من «${statusLabel(from)}» إلى «${statusLabel(to)}». الحالات المتاحة: ${TRANSITIONS[from].map(statusLabel).join('، ') || 'لا يوجد'}`
		);
	}

	get allowed(): ShipmentStatus[] {
		return [...TRANSITIONS[this.from]];
	}
}

export function assertTransition(
	shipmentCode: string,
	from: ShipmentStatus,
	to: ShipmentStatus
): void {
	if (!canTransition(from, to)) {
		throw new TransitionError(shipmentCode, from, to);
	}
}

/** The four dispatch board columns, mapped to their stage keys. */
export const DISPATCH_COLUMNS = [
	{
		key: 'new',
		title: 'جديدة',
		statuses: ['registered'] as ShipmentStatus[],
		dropStatus: 'registered' as ShipmentStatus
	},
	{
		key: 'branch',
		title: 'في الفرع',
		statuses: [
			'picked_up',
			'at_branch',
			'arrived_branch',
			'returned_to_branch'
		] as ShipmentStatus[],
		dropStatus: 'at_branch' as ShipmentStatus
	},
	{
		key: 'courier',
		title: 'مع المندوب',
		statuses: ['out_for_delivery'] as ShipmentStatus[],
		dropStatus: 'out_for_delivery' as ShipmentStatus
	},
	{
		key: 'failed',
		title: 'تعذر التسليم',
		statuses: ['failed_delivery', 'out_for_return'] as ShipmentStatus[],
		dropStatus: 'failed_delivery' as ShipmentStatus
	}
] as const;

export type DispatchColumnKey = (typeof DISPATCH_COLUMNS)[number]['key'];

export function dispatchColumnFor(status: ShipmentStatus): DispatchColumnKey | null {
	const col = DISPATCH_COLUMNS.find((c) => (c.statuses as readonly string[]).includes(status));
	return col ? col.key : null;
}

/** Next operational step label shown on the branch table. */
export function nextStepLabel(status: ShipmentStatus): string {
	switch (status) {
		case 'registered':
		case 'picked_up':
			return 'توزيع على مندوب';
		case 'at_branch':
			return 'توزيع على مندوب';
		case 'in_transit':
		case 'arrived_branch':
			return 'وصل فرع الوجهة';
		case 'out_for_delivery':
			return 'بانتظار التسليم';
		case 'failed_delivery':
		case 'out_for_return':
			return 'إرجاع للتاجر';
		case 'returned':
			return 'إرجاع للتاجر';
		case 'delivered':
			return 'مكتملة';
		case 'cancelled':
			return 'ملغاة';
		default:
			return '—';
	}
}
