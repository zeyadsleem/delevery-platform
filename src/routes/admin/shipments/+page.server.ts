import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { actorFrom, appDb, failFromError, str } from '#lib/server/web.ts';
import { listShipments } from '#lib/server/services/shipments-list.ts';
import { deleteView, listSavedViews, saveView } from '#lib/server/services/saved-views.ts';

export const load: PageServerLoad = async ({ url }) => {
	const db = appDb();
	const branch = url.searchParams.get('branch');
	const q = url.searchParams.get('q') ?? '';
	const page = Number(url.searchParams.get('page') ?? '1');
	const closed = url.searchParams.get('closed') === '1';
	const view = url.searchParams.get('view') === 'kanban' ? 'kanban' : 'list';
	const [list, views] = await Promise.all([
		listShipments(db, {
			branchId: branch || null,
			q,
			page: Number.isFinite(page) && page > 0 ? page : 1,
			includeClosed: closed
		}),
		listSavedViews(db)
	]);
	return {
		list,
		views,
		q,
		branch: branch ?? '',
		closed,
		view
	};
};

export const actions: Actions = {
	saveView: async ({ request, locals }) => {
		const form = await request.formData();
		try {
			await saveView(appDb(), {
				name: str(form, 'name'),
				query: str(form, 'query'),
				actor: actorFrom(locals.profile!, request)
			});
			return { ok: true, message: 'تم حفظ العرض.' };
		} catch (err) {
			return failFromError(err);
		}
	},
	deleteView: async ({ request, locals }) => {
		const form = await request.formData();
		const id = str(form, 'id');
		if (!id) return fail(400, { error: 'العرض غير محدد.', code: 'bad_request' });
		try {
			await deleteView(appDb(), { id, actor: actorFrom(locals.profile!, request) });
			return { ok: true, message: 'تم حذف العرض.' };
		} catch (err) {
			return failFromError(err);
		}
	}
};
