import type { StatusTone } from '#lib/domain/state-machine.ts';

export {
	SHIPMENT_STATUSES,
	STATUS_META,
	statusLabel,
	statusTone,
	nextStepLabel,
	allowedTransitions
} from '#lib/domain/state-machine.ts';

export type { ShipmentStatus, StatusTone } from '#lib/domain/state-machine.ts';

export function tonePill(tone: StatusTone): string {
	switch (tone) {
		case 'done':
			return 'ok';
		case 'failed':
			return 'danger';
		case 'courier':
			return 'warn';
		case 'new':
		case 'transit':
		case 'branch':
			return 'info';
		default:
			return 'neutral';
	}
}
