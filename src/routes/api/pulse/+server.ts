import { json, error } from '@sveltejs/kit';
import { inArray, sql } from 'drizzle-orm';
import { getEnv } from '#lib/server/cf-env.ts';
import { getDb } from '#lib/server/db/index.ts';
import { linehauls, notifications, shipments } from '#lib/server/db/schema.ts';
import { DISPATCH_COLUMNS } from '#lib/domain/state-machine.ts';
import type { RequestHandler } from './$types';

// Realtime pulse for the shell: tiny counts the client polls with
// TanStack Query instead of reloading whole pages from the server.
export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.profile) error(401, 'غير مسجل');
	const db = getDb(getEnv().DB);
	const dispatchStatuses = DISPATCH_COLUMNS.flatMap((c) => [...c.statuses]);
	const [dispatchRow, linehaulRow, notifRow] = await Promise.all([
		db
			.select({ n: sql<number>`count(*)` })
			.from(shipments)
			.where(inArray(shipments.status, dispatchStatuses)),
		db
			.select({ n: sql<number>`count(*)` })
			.from(linehauls)
			.where(inArray(linehauls.status, ['loading', 'in_transit', 'arrived'])),
		db
			.select({ n: sql<number>`count(*)` })
			.from(notifications)
			.where(inArray(notifications.status, ['failed', 'pending']))
	]);
	return json(
		{
			dispatch: Number(dispatchRow[0]?.n ?? 0),
			linehaul: Number(linehaulRow[0]?.n ?? 0),
			notifications: Number(notifRow[0]?.n ?? 0),
			at: Date.now()
		},
		{ headers: { 'cache-control': 'no-store' } }
	);
};
