import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { appDb, failFromError, str } from '#lib/server/web.ts';
import { getNotificationsPage } from '#lib/server/services/reports.ts';
import { resendNotification } from '#lib/server/services/notifications.ts';
import { recordAudit } from '#lib/server/services/audit.ts';
import { actorFrom } from '#lib/server/web.ts';
import { and, eq, isNull } from 'drizzle-orm';
import { notifications } from '#lib/server/db/schema.ts';

export const load: PageServerLoad = async ({ url }) => {
	const db = appDb();
	const filter = url.searchParams.get('filter') ?? 'all';
	const selectedId = url.searchParams.get('id');
	const page = await getNotificationsPage(db, { filter, selectedId });
	// Opening a message is what marks it read: only an explicit id, never the default selection,
	// so visiting the inbox does not quietly clear the dot on a message nobody opened.
	if (selectedId && page.selected && page.selected.readAt === null) {
		const at = Date.now();
		await db
			.update(notifications)
			.set({ readAt: at })
			.where(and(eq(notifications.id, page.selected.id), isNull(notifications.readAt)));
		page.selected.readAt = at;
		page.unread = Math.max(0, page.unread - 1);
	}
	return page;
};

export const actions: Actions = {
	/** Opening a message marks it read. It is the only thing that writes read_at one at a time. */
	markRead: async ({ request }) => {
		const id = str(await request.formData(), 'id');
		if (!id) return fail(400, { error: 'الرسالة غير محددة.', code: 'bad_request' });
		const db = appDb();
		await db
			.update(notifications)
			.set({ readAt: Date.now() })
			.where(and(eq(notifications.id, id), isNull(notifications.readAt)));
		return { ok: true };
	},
	markAllRead: async ({ request, locals }) => {
		const db = appDb();
		const now = Date.now();
		const rows = await db
			.update(notifications)
			.set({ readAt: now })
			.where(isNull(notifications.readAt))
			.returning({ id: notifications.id });
		const done = rows.length;
		if (done > 0) {
			await recordAudit(db, {
				category: 'system',
				title: `تحديد ${done} رسالة كمقروءة`,
				pill: 'change',
				actor: actorFrom(locals.profile!, request),
				note: 'من صندوق الرسائل'
			});
		}
		return {
			ok: true,
			message: done ? `تم تحديد ${done} رسالة كمقروءة.` : 'لا توجد رسائل غير مقروءة.'
		};
	},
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
