/** Shared actor shape and service errors used across the application layer. */

export type Actor = {
	id?: string | null;
	name: string;
	role: string;
	branchId?: string | null;
	courierId?: string | null;
	merchantId?: string | null;
	device?: string;
	ip?: string;
};

export class ServiceError extends Error {
	constructor(
		message: string,
		readonly code: string = 'bad_request',
		readonly status: number = 400,
		readonly extra: Record<string, unknown> = {}
	) {
		super(message);
	}
}

export const SYSTEM_ACTOR: Actor = { id: null, name: 'النظام', role: 'system' };
