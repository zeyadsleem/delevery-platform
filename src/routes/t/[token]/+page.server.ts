import type { PageServerLoad } from './$types';
import { appDb } from '#lib/server/web.ts';
import { getPublicTracking } from '#lib/server/services/tracking.ts';

export const load: PageServerLoad = async ({ params, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	const tracking = await getPublicTracking(appDb(), params.token);
	return { tracking };
};
