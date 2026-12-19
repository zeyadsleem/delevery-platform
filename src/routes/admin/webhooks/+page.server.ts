import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { actorFrom, appDb, failFromError, str } from '#lib/server/web.ts';
import { getWebhooksPage } from '#lib/server/services/reports.ts';
import {
	createWebhookEndpoint,
	retryWebhookDelivery,
	sendTestWebhook,
	setWebhookEndpointStatus
} from '#lib/server/services/webhooks.ts';

export const load: PageServerLoad = async ({ url }) => {
	const db = appDb();
	const page = await getWebhooksPage(db, url.searchParams.get('delivery'));
	return { ...page, selectedId: url.searchParams.get('delivery') };
};

export const actions: Actions = {
	create: async ({ request, locals }) => {
		const form = await request.formData();
		const events = form.getAll('events').map(String).filter(Boolean);
		try {
			const actor = actorFrom(locals.profile!, request);
			const ep = await createWebhookEndpoint(
				appDb(),
				{ name: str(form, 'name'), url: str(form, 'url'), events },
				actor
			);
			return { ok: true, message: `أنشئت نقطة النهاية «${ep.name}».`, createdId: ep.id };
		} catch (err) {
			return failFromError(err);
		}
	},
	test: async ({ request, locals }) => {
		const form = await request.formData();
		const id = str(form, 'id');
		if (!id) return fail(400, { error: 'نقطة النهاية غير محددة.', code: 'bad_request' });
		try {
			const actor = actorFrom(locals.profile!, request);
			const row = await sendTestWebhook(appDb(), id, actor);
			return {
				ok: true,
				message: `أرسل اختبار — ${row.status === 'success' ? 'نجح' : 'فشل'} (كود ${row.responseCode ?? '—'}).`
			};
		} catch (err) {
			return failFromError(err);
		}
	},
	status: async ({ request, locals }) => {
		const form = await request.formData();
		const id = str(form, 'id');
		const status = str(form, 'status') === 'active' ? 'active' : 'disabled';
		if (!id) return fail(400, { error: 'نقطة النهاية غير محددة.', code: 'bad_request' });
		try {
			const actor = actorFrom(locals.profile!, request);
			await setWebhookEndpointStatus(appDb(), id, status, actor);
			return {
				ok: true,
				message: status === 'active' ? 'تم تفعيل نقطة النهاية.' : 'تم تعطيل نقطة النهاية.'
			};
		} catch (err) {
			return failFromError(err);
		}
	},
	retry: async ({ request }) => {
		const form = await request.formData();
		const id = str(form, 'id');
		if (!id) return fail(400, { error: 'سجل التسليم غير محدد.', code: 'bad_request' });
		try {
			const row = await retryWebhookDelivery(appDb(), id);
			return {
				ok: true,
				message: `إعادة المحاولة — ${row.status === 'success' ? 'نجحت' : 'فشلت'} (كود ${row.responseCode ?? '—'}).`
			};
		} catch (err) {
			return failFromError(err);
		}
	}
};
