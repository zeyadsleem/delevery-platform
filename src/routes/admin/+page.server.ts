import type { PageServerLoad } from './$types';
import { appDb } from '#lib/server/web.ts';
import { getMoneyOverview, type MoneyRange } from '#lib/server/services/reports.ts';

function parseRange(url: URL): MoneyRange {
	const r = url.searchParams.get('range');
	return r === 'week' || r === 'month' ? r : 'today';
}

export const load: PageServerLoad = async ({ url }) => {
	const range = parseRange(url);
	const entry = url.searchParams.get('entry');
	return {
		money: await getMoneyOverview(appDb(), range, entry)
	};
};
