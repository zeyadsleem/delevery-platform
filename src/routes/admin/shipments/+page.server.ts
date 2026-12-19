import type { PageServerLoad } from './$types';
import { appDb } from '#lib/server/web.ts';
import { listShipments } from '#lib/server/services/shipments-list.ts';

export const load: PageServerLoad = async ({ url }) => {
	const branch = url.searchParams.get('branch');
	const q = url.searchParams.get('q') ?? '';
	const page = Number(url.searchParams.get('page') ?? '1');
	const closed = url.searchParams.get('closed') === '1';
	return {
		list: await listShipments(appDb(), {
			branchId: branch || null,
			q,
			page: Number.isFinite(page) && page > 0 ? page : 1,
			includeClosed: closed
		}),
		q,
		branch: branch ?? '',
		closed
	};
};
