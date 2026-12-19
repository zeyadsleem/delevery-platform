import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { actorFrom, appDb, failFromError, str } from '#lib/server/web.ts';
import { getMoneyOverview, type MoneyRange } from '#lib/server/services/reports.ts';
import { reverseJournalEntry } from '#lib/server/services/reversals.ts';

const STAFF_ROLES = new Set(['admin', 'dispatcher', 'branch']);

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

export const actions: Actions = {
	reverse: async ({ request, locals }) => {
		const profile = locals.profile;
		if (!profile || !STAFF_ROLES.has(profile.role)) {
			return fail(403, { error: 'عكس القيود متاح لموظفي الشركة فقط.', code: 'forbidden' });
		}
		const form = await request.formData();
		const entryId = str(form, 'entryId');
		if (!entryId) return fail(400, { error: 'القيد غير محدد.', code: 'bad_request' });
		try {
			const result = await reverseJournalEntry(
				appDb(),
				{ entryId, reason: str(form, 'reason') },
				actorFrom(profile, request)
			);
			return {
				ok: true,
				entryId: result.originalEntryId,
				reversalEntryId: result.entryId,
				reversalEntryNo: result.entryNo,
				message: `عكس القيد ${result.originalEntryNo} بالقيد العكسي ${result.entryNo}. الأصل باق كما رحل، والعكس يرحل مقابله.`
			};
		} catch (err) {
			// The entry id rides along so the screen shows the refusal on the entry it belongs to,
			// not on whichever entry happens to be selected when the answer lands.
			const failure = failFromError(err);
			return fail(failure.status, {
				...(failure.data as Record<string, unknown>),
				entryId
			});
		}
	}
};
