import type { PageServerLoad } from './$types';
import { appDb } from '#lib/server/web.ts';
import { getLiveBoard } from '#lib/server/services/reports.ts';

export const load: PageServerLoad = async ({ url }) => {
	const branch = url.searchParams.get('branch');
	return { board: await getLiveBoard(appDb(), branch) };
};
