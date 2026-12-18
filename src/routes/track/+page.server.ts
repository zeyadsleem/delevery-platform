import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { appDb } from '#lib/server/web.ts';
import { getPublicTracking } from '#lib/server/services/tracking.ts';

export const load: PageServerLoad = async ({ url }) => {
	const q = (url.searchParams.get('q') ?? '').trim();
	if (!q) return { q: '', notFound: false };
	const tracking = await getPublicTracking(appDb(), q);
	if (!tracking) return { q, notFound: true };
	redirect(303, `/t/${tracking.token}`);
};
