import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { actorFrom, appDb, failFromError, str } from '#lib/server/web.ts';
import { getApiKeysPage } from '#lib/server/services/reports.ts';
import { createApiKey, revokeApiKey } from '#lib/server/services/apikeys.ts';

export const load: PageServerLoad = async () => {
	return await getApiKeysPage(appDb());
};

export const actions: Actions = {
	create: async ({ request, locals }) => {
		const form = await request.formData();
		const scopes = form.getAll('scopes').map(String).filter(Boolean);
		try {
			const actor = actorFrom(locals.profile!, request);
			const { row, key } = await createApiKey(appDb(), { name: str(form, 'name'), scopes }, actor);
			return {
				ok: true,
				message: `أنشئ المفتاح «${row.name}». انسخه الآن — لن يظهر مرة أخرى.`,
				createdKey: key,
				createdName: row.name
			};
		} catch (err) {
			return failFromError(err);
		}
	},
	revoke: async ({ request, locals }) => {
		const form = await request.formData();
		const id = str(form, 'id');
		if (!id) return fail(400, { error: 'المفتاح غير محدد.', code: 'bad_request' });
		try {
			const actor = actorFrom(locals.profile!, request);
			const row = await revokeApiKey(appDb(), id, actor);
			return { ok: true, message: `أبطل المفتاح «${row.name}».` };
		} catch (err) {
			return failFromError(err);
		}
	}
};
