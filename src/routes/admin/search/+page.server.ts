import { redirect } from '@sveltejs/kit';
import { desc, eq, like, or, sql } from 'drizzle-orm';
import type { PageServerLoad } from './$types';
import { appDb } from '#lib/server/web.ts';
import { areas, shipments } from '#lib/server/db/schema.ts';
import { findShipment, getShipmentByToken } from '#lib/server/services/shipments.ts';
import { statusLabel, statusTone } from '#lib/domain/state-machine.ts';

export const load: PageServerLoad = async ({ url }) => {
	const q = (url.searchParams.get('q') ?? '').trim();
	if (!q) return { q: '', results: [] };

	const db = appDb();

	// Exact shipment code, id, or tracking token jumps straight to the shipment file.
	const exact = (await findShipment(db, q)) ?? (await getShipmentByToken(db, q));
	if (exact) redirect(303, `/shipment/${exact.code}`);

	const digits = q.replace(/\D/g, '');
	const upper = q.toUpperCase();
	const conditions = [like(shipments.code, `%${upper}%`), like(shipments.recipientName, `%${q}%`)];
	if (digits.length >= 3) {
		conditions.push(
			sql`replace(replace(${shipments.recipientPhone}, ' ', ''), '-', '') like ${'%' + digits + '%'}`
		);
		conditions.push(like(shipments.merchantId, `%${q}%`));
	}

	const rows = await db
		.select({
			id: shipments.id,
			code: shipments.code,
			recipientName: shipments.recipientName,
			recipientPhone: shipments.recipientPhone,
			status: shipments.status,
			codAmount: shipments.codAmount,
			createdAt: shipments.createdAt,
			areaName: areas.name
		})
		.from(shipments)
		.leftJoin(areas, eq(areas.id, shipments.areaId))
		.where(or(...conditions))
		.orderBy(desc(shipments.createdAt))
		.limit(40);

	return {
		q,
		results: rows.map((r) => ({
			...r,
			statusLabel: statusLabel(r.status),
			tone: statusTone(r.status)
		}))
	};
};
