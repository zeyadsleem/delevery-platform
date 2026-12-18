import type { PageServerLoad } from './$types';
import { appDb } from '#lib/server/web.ts';
import { getAuditPage } from '#lib/server/services/reports.ts';

export const load: PageServerLoad = async ({ url }) => {
	const db = appDb();
	const q = url.searchParams.get('q') ?? '';
	const category = url.searchParams.get('category') ?? 'all';
	const page = await getAuditPage(db, { q, category, limit: 150 });
	const selectedId = url.searchParams.get('event');
	const selected = page.events.find((e) => e.id === selectedId) ?? page.events[0] ?? null;
	return { ...page, selected };
};
