import type { ShipmentDetail } from '#lib/server/services/shipments.ts';
import type { Quote } from '#lib/server/domain/pricing.ts';
import type { ShipmentStatus } from '#lib/domain/state-machine.ts';

/**
 * What the shipment detail renders, wherever it is rendered from.
 * Declared here, beside the component, so the page and the board's action
 * both produce this shape and the component depends on the shape, not on a route.
 */
export type ShipmentDetailData = {
	detail: ShipmentDetail;
	recomputed: Quote | null;
	hasRateCard: boolean;
	next: readonly ShipmentStatus[];
	couriers: { id: string; name: string; load: number; capacity: number }[];
	ledger: ShipmentLedgerEntry[];
	/** The open escalation, if this shipment carries one. The reason belongs where there is room. */
	escalation: { reason: string; label: string; note: string; by: string; at: number } | null;
};

/** The journal entries a shipment wrote, with their lines and account names. */
export type ShipmentLedgerEntry = {
	id: string;
	entryNo: string;
	description: string;
	postedAt: number;
	postedBy: string;
	lines: { accountCode: string; accountName: string; debit: number; credit: number }[];
	debitTotal: number;
	creditTotal: number;
};
