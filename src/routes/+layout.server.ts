import type { LayoutServerLoad } from './$types';
import { getEnv } from '#lib/server/cf-env.ts';
import { eq, inArray, sql } from 'drizzle-orm';
import { getDb } from '#lib/server/db/index.ts';
import { branches, linehauls, notifications, shipments } from '#lib/server/db/schema.ts';
import { DISPATCH_COLUMNS } from '#lib/domain/state-machine.ts';

function initials(name: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	if (parts.length === 0) return '؟';
	return parts
		.slice(0, 2)
		.map((p) => p[0])
		.join('');
}

export const load: LayoutServerLoad = async ({ locals }) => {
	const profile = locals.profile;
	if (!profile) return { shell: null };

	const db = getDb(getEnv().DB);
	const dispatchStatuses = DISPATCH_COLUMNS.flatMap((c) => [...c.statuses]);

	const [branchRow, dispatchRow, linehaulRow, notifRow] = await Promise.all([
		profile.branchId
			? db
					.select({ name: branches.name, city: branches.city })
					.from(branches)
					.where(eq(branches.id, profile.branchId))
					.limit(1)
			: Promise.resolve([]),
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

	const branch = branchRow[0];
	return {
		shell: {
			name: profile.displayName,
			title: profile.title,
			initials: initials(profile.displayName),
			role: profile.role,
			branchName: branch?.name ?? 'القاهرة',
			counts: {
				dispatch: Number(dispatchRow[0]?.n ?? 0),
				linehaul: Number(linehaulRow[0]?.n ?? 0),
				notifications: Number(notifRow[0]?.n ?? 0)
			}
		}
	};
};
