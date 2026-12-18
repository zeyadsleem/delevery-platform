import type { RequestHandler } from './$types';
import { appDb } from '#lib/server/web.ts';
import { getAuditPage } from '#lib/server/services/reports.ts';

function csvCell(value: unknown): string {
	const text =
		typeof value === 'string'
			? value
			: typeof value === 'number' || typeof value === 'boolean'
				? String(value)
				: value == null
					? ''
					: JSON.stringify(value);
	return `"${text.replace(/"/g, '""')}"`;
}

export const GET: RequestHandler = async ({ url }) => {
	const db = appDb();
	const page = await getAuditPage(db, {
		q: url.searchParams.get('q') ?? '',
		category: url.searchParams.get('category') ?? 'all',
		limit: 300
	});
	const header = [
		'event_code',
		'category',
		'title',
		'actor_name',
		'actor_role',
		'device',
		'ip',
		'note',
		'created_at'
	];
	const lines = [header.map(csvCell).join(',')];
	for (const e of page.events) {
		lines.push(
			[
				e.eventCode,
				e.category,
				e.title,
				e.actorName,
				e.actorRole,
				e.device,
				e.ip,
				e.note,
				new Date(e.createdAt).toISOString()
			]
				.map(csvCell)
				.join(',')
		);
	}
	const body = '\uFEFF' + lines.join('\r\n');
	return new Response(body, {
		headers: {
			'content-type': 'text/csv; charset=utf-8',
			'content-disposition': `attachment; filename="audit-${new Date().toISOString().slice(0, 10)}.csv"`
		}
	});
};
