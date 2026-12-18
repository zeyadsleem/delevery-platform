import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { appDb } from '#lib/server/web.ts';
import { listRateCards } from '#lib/server/services/tariffs.ts';
import { getMerchantBoard } from '#lib/server/services/reports.ts';

export const load: PageServerLoad = async ({ locals }) => {
	const profile = locals.profile;
	if (!profile?.merchantId) error(403, 'هذه الصفحة مخصصة لحسابات التجار.');
	const db = appDb();
	const cards = await listRateCards(db);
	const board = await getMerchantBoard(db, profile.merchantId);
	if (!board) error(404, 'حساب التاجر غير موجود.');
	return { cards, merchantName: board.merchant.name };
};
