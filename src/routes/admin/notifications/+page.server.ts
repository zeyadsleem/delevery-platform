import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { appDb, failFromError, str } from '#lib/server/web.ts';
import { getNotificationsPage } from '#lib/server/services/reports.ts';
import { resendNotification } from '#lib/server/services/notifications.ts';
import { recordAudit } from '#lib/server/services/audit.ts';
import { actorFrom } from '#lib/server/web.ts';

export const load: PageServerLoad = async ({ url }) => {
	const db = appDb();
	const filter = url.searchParams.get('filter') ?? 'all';
	const selectedId = url.searchParams.get('id');
	const page = await getNotificationsPage(db, { filter, selectedId });
	return page;
};

export const actions: Actions = {
	resend: async ({ request, locals }) => {
		const form = await request.formData();
		const id = str(form, 'id');
		if (!id) return fail(400, { error: 'الرسالة غير محددة.', code: 'bad_request' });
		const db = appDb();
		try {
			const row = await resendNotification(db, id);
			await recordAudit(db, {
				category: 'system',
				title: `إعادة إرسال رسالة ${row.msgId}`,
				pill: 'change',
				actor: actorFrom(locals.profile!, request),
				note: `القناة ${row.channel} — المستلم ${row.recipient}`
			});
			// no English enum in an Arabic sentence: say what actually happened
			return { ok: true, message: `أعيد إرسال الرسالة ${row.msgId}، وقبلها المحاكي المحلي.` };
		} catch (err) {
			return failFromError(err);
		}
	},
	resendAll: async ({ request, locals }) => {
		const db = appDb();
		try {
			const page = await getNotificationsPage(db, { filter: 'failed' });
			const targets = page.items.filter((n) => n.status === 'failed').slice(0, 50);
			let done = 0;
			for (const item of targets) {
				await resendNotification(db, item.id);
				done += 1;
			}
			if (done > 0) {
				await recordAudit(db, {
					category: 'system',
					title: `إعادة إرسال ${done} رسالة فاشلة`,
					pill: 'change',
					actor: actorFrom(locals.profile!, request),
					note: 'إعادة إرسال جماعية من صندوق الرسائل'
				});
			}
			return {
				ok: true,
				message: done ? `أعيد إرسال ${done} رسالة فاشلة.` : 'لا توجد رسائل فاشلة لإعادة إرسالها.'
			};
		} catch (err) {
			return failFromError(err);
		}
	}
};
