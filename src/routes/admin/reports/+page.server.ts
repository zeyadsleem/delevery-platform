import type { PageServerLoad } from './$types';
import { appDb } from '#lib/server/web.ts';
import { getReportsPage } from '#lib/server/services/reports.ts';

export const load: PageServerLoad = async ({ url }) => {
	const daysRaw = Number(url.searchParams.get('days') ?? 14);
	const days = daysRaw === 7 || daysRaw === 30 ? daysRaw : 14;
	const branch = url.searchParams.get('branch');
	const report = await getReportsPage(appDb(), days, branch);
	return { report, branch };
};
