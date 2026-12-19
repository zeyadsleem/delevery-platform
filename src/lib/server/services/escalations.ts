import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '../db/index';
import { shipmentEscalations, shipments } from '../db/schema';
import { randomId } from '../domain/ids';
import { escalationReasonLabel, isEscalationReason } from '#lib/domain/escalation.ts';
import { CLOSED_STATUSES } from './shipments-list';
import { recordAudit } from './audit';
import { ServiceError, type Actor } from './types';

/**
 * Escalating is not a stage change. The shipment keeps the status it had, and what changes is
 * that the branch manager is being told about it with a reason, an audit line records who said
 * so, and the board holds the row at the top until it is cleared. A shipment can carry one open
 * escalation at a time; escalating again is a second ask, not a second flag.
 */
export type EscalateInput = {
	shipmentId: string;
	reason: string;
	note?: string;
	actor: Actor;
};

export async function escalateShipment(db: Db, input: EscalateInput): Promise<{ id: string }> {
	if (!isEscalationReason(input.reason)) {
		throw new ServiceError('سبب التصعيد غير معروف', 'invalid_reason', 400);
	}
	const [row] = await db
		.select({
			id: shipments.id,
			code: shipments.code,
			status: shipments.status,
			recipientName: shipments.recipientName
		})
		.from(shipments)
		.where(eq(shipments.id, input.shipmentId))
		.limit(1);
	if (!row) throw new ServiceError('الشحنة غير موجودة', 'not_found', 404);
	if ((CLOSED_STATUSES as readonly string[]).includes(row.status)) {
		throw new ServiceError('لا يمكن تصعيد شحنة منتهية', 'closed', 409);
	}

	const [open] = await db
		.select({ id: shipmentEscalations.id })
		.from(shipmentEscalations)
		.where(and(eq(shipmentEscalations.shipmentId, row.id), isNull(shipmentEscalations.clearedAt)))
		.limit(1);
	if (open) throw new ServiceError('الشحنة مصعّدة بالفعل', 'already_escalated', 409);

	const id = randomId('esc', 10);
	const now = Date.now();
	const note = (input.note ?? '').trim();
	await db.insert(shipmentEscalations).values({
		id,
		shipmentId: row.id,
		reason: input.reason,
		note,
		escalatedBy: input.actor.name,
		escalatedAt: now
	});
	await recordAudit(db, {
		category: 'shipment',
		title: `تصعيد الشحنة ${row.code} إلى مدير الفرع`,
		pill: 'sensitive',
		actor: input.actor,
		note: note || escalationReasonLabel(input.reason),
		after: { shipment: row.code, reason: input.reason, note },
		meta: { shipmentId: row.id, escalationId: id }
	});
	return { id };
}

export async function clearEscalation(
	db: Db,
	input: { shipmentId: string; note?: string; actor: Actor }
): Promise<void> {
	const [open] = await db
		.select({ id: shipmentEscalations.id, reason: shipmentEscalations.reason })
		.from(shipmentEscalations)
		.where(
			and(
				eq(shipmentEscalations.shipmentId, input.shipmentId),
				isNull(shipmentEscalations.clearedAt)
			)
		)
		.limit(1);
	if (!open) throw new ServiceError('لا يوجد تصعيد مفتوح على هذه الشحنة', 'not_escalated', 404);

	const [row] = await db
		.select({ code: shipments.code })
		.from(shipments)
		.where(eq(shipments.id, input.shipmentId))
		.limit(1);

	const now = Date.now();
	await db
		.update(shipmentEscalations)
		.set({
			clearedBy: input.actor.name,
			clearedAt: now,
			clearedNote: (input.note ?? '').trim()
		})
		.where(eq(shipmentEscalations.id, open.id));
	await recordAudit(db, {
		category: 'shipment',
		title: `رفع تصعيد الشحنة ${row?.code ?? input.shipmentId}`,
		pill: 'change',
		actor: input.actor,
		note: input.note?.trim() || escalationReasonLabel(open.reason),
		after: { shipment: row?.code ?? input.shipmentId, cleared: true },
		meta: { shipmentId: input.shipmentId, escalationId: open.id }
	});
}

/** The open flags, keyed by shipment, for the board to lift and mark rows with. */
export async function openEscalations(
	db: Db
): Promise<Map<string, { reason: string; label: string; note: string; by: string; at: number }>> {
	const rows = await db
		.select({
			shipmentId: shipmentEscalations.shipmentId,
			reason: shipmentEscalations.reason,
			note: shipmentEscalations.note,
			by: shipmentEscalations.escalatedBy,
			at: shipmentEscalations.escalatedAt
		})
		.from(shipmentEscalations)
		.where(isNull(shipmentEscalations.clearedAt));
	const map = new Map<
		string,
		{ reason: string; label: string; note: string; by: string; at: number }
	>();
	for (const r of rows) {
		map.set(r.shipmentId, {
			reason: r.reason,
			label: escalationReasonLabel(r.reason),
			note: r.note,
			by: r.by,
			at: r.at
		});
	}
	return map;
}
