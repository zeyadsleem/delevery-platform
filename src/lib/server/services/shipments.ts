import { and, desc, eq } from 'drizzle-orm';
import type { Db } from '../db/index';
import {
	areas,
	branches,
	couriers,
	journalEntries,
	journalLines,
	merchants,
	rateCards,
	shipmentEvents,
	shipments
} from '../db/schema';
import { HOUR_MS, formatDateTime } from '#lib/domain/clock.ts';
import { generateTrackingToken, randomId } from '../domain/ids';
import { buildDeliveryLines, buildReturnLines, getCourierCustody } from './ledger';
import { postCourierHandover, postShipmentTransition } from './guarded-posts';
import { calculateQuote } from '../domain/pricing';
import { assertTransition, statusLabel, type ShipmentStatus } from '#lib/domain/state-machine.ts';
import { auditStatement } from './audit';
import { checkAddress } from './address';
import { enqueueNotification } from './notifications';
import { ServiceError, type Actor } from './types';

export type Shipment = typeof shipments.$inferSelect;
export type ShipmentEvent = typeof shipmentEvents.$inferSelect;

const STATUS_TEMPLATE: Partial<Record<ShipmentStatus, string>> = {
	registered: 'shipment_registered',
	picked_up: 'shipment_picked_up',
	in_transit: 'shipment_in_transit',
	arrived_branch: 'shipment_arrived_branch',
	out_for_delivery: 'shipment_out_for_delivery',
	delivered: 'shipment_delivered',
	failed_delivery: 'shipment_failed',
	returned: 'shipment_returned'
};

/** Courier wage per delivered shipment (long-haul destinations pay more). */
export function courierFeeForBranch(destBranchId: string): number {
	return destBranchId === 'br_bsr' || destBranchId === 'br_njf' ? 1500 : 1000;
}

export async function getShipmentById(db: Db, id: string): Promise<Shipment | null> {
	const [row] = await db.select().from(shipments).where(eq(shipments.id, id)).limit(1);
	return row ?? null;
}

export async function getShipmentByCode(db: Db, code: string): Promise<Shipment | null> {
	const [row] = await db
		.select()
		.from(shipments)
		.where(eq(shipments.code, code.trim().toUpperCase()))
		.limit(1);
	return row ?? null;
}

export async function getShipmentByToken(db: Db, token: string): Promise<Shipment | null> {
	const [row] = await db
		.select()
		.from(shipments)
		.where(eq(shipments.trackingToken, token.trim().toUpperCase()))
		.limit(1);
	return row ?? null;
}

export async function findShipment(db: Db, idOrCode: string): Promise<Shipment | null> {
	const byId = await getShipmentById(db, idOrCode);
	if (byId) return byId;
	return getShipmentByCode(db, idOrCode);
}

async function templateVarsFor(db: Db, sh: Shipment): Promise<Record<string, string | number>> {
	const [[merchant], [area]] = await Promise.all([
		db.select().from(merchants).where(eq(merchants.id, sh.merchantId)).limit(1),
		db.select().from(areas).where(eq(areas.id, sh.areaId)).limit(1)
	]);
	return {
		code: sh.code,
		recipient: sh.recipientName,
		merchant: merchant?.name ?? 'وصل',
		amount: sh.codAmount,
		fee: sh.totalFee,
		token: sh.trackingToken,
		time: formatDateTime(sh.createdAt),
		area: area?.name ?? '',
		phone: '0100 000 1000',
		reason: sh.failureReason ?? 'تعذر التسليم'
	};
}

export async function notifyForStatus(db: Db, sh: Shipment, to: ShipmentStatus): Promise<void> {
	const key = STATUS_TEMPLATE[to];
	if (!key) return;
	try {
		const vars = await templateVarsFor(db, sh);
		await enqueueNotification(db, {
			templateKey: key,
			recipient: sh.recipientPhone,
			recipientName: sh.recipientName,
			shipmentId: sh.id,
			vars
		});
	} catch (error) {
		console.error('[shipments] notification failed', error);
	}
}

export type CreateShipmentInput = {
	merchantId: string;
	areaId: string;
	recipientName: string;
	recipientPhone: string;
	recipientAddress: string;
	codAmount?: number;
	weightGrams?: number;
	orderRef?: string;
	idempotencyKey?: string | null;
	/**
	 * The reason for accepting an address the chosen area's street list does not contain
	 * (or that belongs to another area). Without it a miss is refused here, in the service,
	 * so no entry point — console, merchant screen, or API — can price an address on the
	 * wrong area's card silently. Stored on the shipment and shown on the waybill.
	 */
	addressOverride?: string;
};

export async function createShipment(
	db: Db,
	input: CreateShipmentInput,
	actor: Actor
): Promise<{ shipment: Shipment; created: boolean }> {
	const recipientName = (input.recipientName ?? '').trim();
	const recipientPhone = (input.recipientPhone ?? '').trim();
	const recipientAddress = (input.recipientAddress ?? '').trim();
	const codAmount = Math.round(Number(input.codAmount ?? 0));
	const weightGrams = Math.round(Number(input.weightGrams ?? 500));

	if (recipientName.length < 2) {
		throw new ServiceError('اسم المستلم مطلوب', 'validation_error', 422);
	}
	if (!/^[0-9+\s-]{9,18}$/.test(recipientPhone)) {
		throw new ServiceError('رقم هاتف المستلم غير صالح', 'validation_error', 422);
	}
	if (recipientAddress.length < 3) {
		throw new ServiceError('عنوان المستلم مطلوب', 'validation_error', 422);
	}
	if (!Number.isFinite(codAmount) || codAmount < 0 || codAmount > 50_000_000) {
		throw new ServiceError('مبلغ التحصيل غير صالح', 'validation_error', 422);
	}
	if (!Number.isFinite(weightGrams) || weightGrams < 1 || weightGrams > 100_000) {
		throw new ServiceError('الوزن غير صالح', 'validation_error', 422);
	}

	const idempotencyKey = input.idempotencyKey?.trim() || null;
	// The key is bound to the payload: replaying it with a different shipment is a
	// conflict the caller must hear about (409), never the old shipment as silent success.
	const replayOrConflict = (existing: Shipment) => {
		const samePayload =
			existing.areaId === input.areaId &&
			existing.recipientName === recipientName &&
			existing.recipientPhone === recipientPhone &&
			existing.recipientAddress === recipientAddress &&
			existing.codAmount === codAmount &&
			existing.weightGrams === weightGrams &&
			existing.orderRef === (input.orderRef ?? '').trim();
		if (!samePayload) {
			throw new ServiceError(
				'مفتاح عدم التكرار مستخدم بالفعل لشحنة مختلفة',
				'idempotency_conflict',
				409
			);
		}
		return { shipment: existing, created: false };
	};
	if (idempotencyKey) {
		const [existing] = await db
			.select()
			.from(shipments)
			.where(
				and(
					eq(shipments.idempotencyKey, idempotencyKey),
					eq(shipments.merchantId, input.merchantId)
				)
			)
			.limit(1);
		if (existing) return replayOrConflict(existing);
	}

	const [merchant] = await db
		.select()
		.from(merchants)
		.where(eq(merchants.id, input.merchantId))
		.limit(1);
	if (!merchant) throw new ServiceError('التاجر غير موجود', 'merchant_not_found', 404);

	const [area] = await db.select().from(areas).where(eq(areas.id, input.areaId)).limit(1);
	if (!area) throw new ServiceError('المنطقة غير موجودة', 'area_not_found', 404);
	const [rate] = await db.select().from(rateCards).where(eq(rateCards.areaId, area.id)).limit(1);
	if (!rate) throw new ServiceError('لا توجد تعريفة لهذه المنطقة', 'rate_missing', 422);

	// The area prices the shipment, so the address must belong to it — or say why not.
	// Enforced here, not only on the create screen, so the merchant screen and the API
	// cannot register a Maadi address on Dokki's card either. An area with no street
	// list yet ('unlisted') is not blocked: there is nothing honest to check against.
	const overrideReason = (input.addressOverride ?? '').trim();
	if (overrideReason && overrideReason.length < 3) {
		throw new ServiceError('سبب قبول العنوان خارج قائمة المنطقة قصير جدًا', 'validation_error', 422);
	}
	const addressCheck = await checkAddress(db, area.id, recipientAddress);
	const addressMiss = addressCheck?.kind === 'unknown' || addressCheck?.kind === 'other_area';
	if (addressCheck && addressMiss && !overrideReason) {
		const message =
			addressCheck.kind === 'other_area' && addressCheck.otherArea
				? `العنوان يبدو في ${addressCheck.otherArea.name} (${addressCheck.otherArea.hit}) لا في ${area.name}، والرسوم تُحسب من تعريفة ${area.name}. غيّر المنطقة، أو اكتب سبب قبول العنوان كما هو.`
				: `العنوان لا يحتوي شارعًا أو معلمًا في قائمة ${area.name}، والرسوم تُحسب من تعريفتها. أضف الشارع إلى المنطقة، أو اكتب سبب قبول العنوان كما هو.`;
		throw new ServiceError(message, 'address_mismatch', 422, {
			verdict: {
				kind: addressCheck.kind,
				matched: false,
				hit: addressCheck.match.hit,
				unknown: addressCheck.match.unknown,
				areaName: area.name,
				otherArea: addressCheck.otherArea,
				known: addressCheck.streets.slice(0, 10).map((s) => s.name)
			}
		});
	}
	// Recorded only when it was needed, so an ordinary matched shipment never carries
	// an override flag it did not use.
	const addressOverride = addressMiss ? overrideReason : '';

	const quote = calculateQuote({
		rate: {
			baseFee: rate.baseFee,
			codFeeBps: rate.codFeeBps,
			returnFee: rate.returnFee,
			weightIncludedG: rate.weightIncludedG,
			extraKgFee: rate.extraKgFee
		},
		codAmount,
		weightGrams
	});
	const deliveryFee = quote.baseFee + quote.weightFee;
	const totalFee = deliveryFee + quote.codFee;
	const now = Date.now();
	// Creation is one D1 batch: shipment + event + audit + webhook outbox land together or
	// not at all. The shipment code is allocated inside the INSERT (never max+1 read in the
	// app), and the partial-unique (merchant_id, idempotency_key) index is the guard that
	// makes two concurrent same-key creates produce exactly one shipment: the loser rolls
	// back whole and replays the winner's row. Code/token collisions retry with fresh
	// values; every statement stays far under D1's 100-parameter cap.
	const client = (db as unknown as { $client?: D1Database }).$client;
	if (!client) throw new ServiceError('قاعدة البيانات لا تدعم الإنشاء المحمي', 'no_raw_client', 500);
	for (let attempt = 0; attempt < 8; attempt++) {
		const id = randomId('sh', 12);
		const trackingToken = generateTrackingToken();
		const eventId = randomId('evt', 10);
		const codeOf = '(SELECT code FROM shipments WHERE id = ?)';
		const { statement: audit } = auditStatement(
			db,
			{
				category: 'shipment',
				title: 'تسجيل شحنة جديدة ',
				pill: 'info',
				actor,
				note: '',
				after: { status: 'registered', codAmount, totalFee }
			},
			{
				guard: 'EXISTS (SELECT 1 FROM shipments WHERE id = ?)',
				guardParams: [id],
				sqlFields: {
					title: { sql: `? || ${codeOf}`, params: ['تسجيل شحنة جديدة ', id] },
					note: {
						sql: `? || ${codeOf} || ?`,
						params: [
							'الشحنة ',
							id,
							addressOverride
								? ` — ${recipientName} · ${area.name} · قُبل العنوان خارج قائمة المنطقة: ${addressOverride}`
								: ` — ${recipientName} · ${area.name}`
						]
					},
					after: {
						sql: addressOverride
							? `json_object('code', ${codeOf}, 'status', 'registered', 'codAmount', ?, 'totalFee', ?, 'addressOverride', ?, 'address', ?)`
							: `json_object('code', ${codeOf}, 'status', 'registered', 'codAmount', ?, 'totalFee', ?)`,
						params: addressOverride
							? [id, codAmount, totalFee, addressOverride, recipientAddress]
							: [id, codAmount, totalFee]
					}
				}
			}
		);
		try {
			await client.batch([
				client
					.prepare(
						`INSERT INTO shipments
						 (id, code, tracking_token, merchant_id, order_ref, branch_id, dest_branch_id,
						  area_id, recipient_name, recipient_phone, recipient_address, cod_amount,
						  delivery_fee, cod_fee, return_fee, total_fee, weight_grams, status,
						  assigned_courier_id, linehaul_id, attempts, version, failure_reason,
						  idempotency_key, created_by, address_override, address_override_by,
						  created_at, picked_up_at, delivered_at, status_changed_at, updated_at)
						 SELECT ?, 'EG-' || printf('%06d', (SELECT COALESCE(MAX(CAST(SUBSTR(code, 4) AS INTEGER)), 0) + 1 FROM shipments WHERE code LIKE 'EG-%')),
						  ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'registered', NULL, NULL, 0, 0, NULL,
						  ?, ?, ?, ?, ?, NULL, NULL, ?, ?`
					)
					.bind(
						id,
						trackingToken,
						merchant.id,
						(input.orderRef ?? '').trim(),
						merchant.branchId,
						area.branchId,
						area.id,
						recipientName,
						recipientPhone,
						recipientAddress,
						quote.codAmount,
						deliveryFee,
						quote.codFee,
						quote.returnFee,
						totalFee,
						quote.weightGrams,
						idempotencyKey,
						actor.name,
						addressOverride,
						addressOverride ? actor.name : '',
						now,
						now,
						now
					),
				client
					.prepare(
						`INSERT INTO shipment_events
						 (id, shipment_id, type, from_status, to_status, actor_id, actor_name, actor_role,
						  branch_id, courier_id, note, payload, created_at)
						 SELECT ?, ?, 'registered', NULL, 'registered', ?, ?, ?, ?, NULL, ?,
						  json_object('totalFee', ?, 'codAmount', ?), ?
						 WHERE changes() > 0`
					)
					.bind(
						eventId,
						id,
						actor.id ?? null,
						actor.name,
						actor.role,
						merchant.branchId,
						[
							input.orderRef ? `مرجع الطلب ${input.orderRef}` : '',
							addressOverride ? `قُبل العنوان خارج قائمة ${area.name}: ${addressOverride}` : ''
						]
							.filter(Boolean)
							.join(' · '),
						totalFee,
						quote.codAmount,
						now
					),
				client
					.prepare(
						`INSERT INTO webhook_outbox
						 (id, event_type, shipment_code, payload, state, attempts, next_attempt_at,
						  last_response_code, last_error, created_at, updated_at)
						 SELECT ?, 'order.created', ${codeOf},
						  json_object('shipmentCode', ${codeOf}, 'status', 'registered',
						   'codAmount', ?, 'totalFee', ?, 'merchant', ?),
						  'pending', 0, ?, NULL, '', ?, ?
						 WHERE changes() > 0`
					)
					.bind(
						randomId('obx', 12),
						id,
						id,
						quote.codAmount,
						totalFee,
						merchant.name,
						now,
						now,
						now
					),
				audit
			]);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			if (!/unique|constraint/i.test(message)) throw error;
			// Lost an idempotency race: replay the winner, write nothing of our own.
			if (idempotencyKey) {
				const [existing] = await db
					.select()
					.from(shipments)
					.where(
						and(
							eq(shipments.idempotencyKey, idempotencyKey),
							eq(shipments.merchantId, input.merchantId)
						)
					)
					.limit(1);
				if (existing) return replayOrConflict(existing);
			}
			// Code/token/id collision: fresh values and retry the whole batch.
			continue;
		}
		const row = await getShipmentById(db, id);
		if (!row) throw new ServiceError('تعذر قراءة الشحنة بعد إنشائها', 'internal_error', 500);
		await notifyForStatus(db, row, 'registered');
		return { shipment: row, created: true };
	}
	throw new ServiceError('تعذر إنشاء الشحنة بسبب تعارض متكرر، أعد المحاولة', 'conflict', 409);
}

export type TransitionInput = {
	shipmentId: string;
	to: ShipmentStatus;
	actor: Actor;
	note?: string;
	courierId?: string | null;
	failureReason?: string | null;
	at?: number;
	/**
	 * The status the caller saw when it decided this move (scan). A retry after a lost
	 * response finds the shipment already at `to` and replays as success instead of
	 * advancing one more step; any other status is a stale 409.
	 */
	expectedFrom?: ShipmentStatus;
	/** retry key recorded on the transition event, unique per shipment */
	idempotencyKey?: string | null;
};

export async function transitionShipment(db: Db, input: TransitionInput): Promise<Shipment> {
	const shipment = await getShipmentById(db, input.shipmentId);
	if (!shipment) throw new ServiceError('الشحنة غير موجودة', 'not_found', 404);

	const idempotencyKey = input.idempotencyKey?.trim() || null;
	if (idempotencyKey) {
		const [prior] = await db
			.select()
			.from(shipmentEvents)
			.where(
				and(
					eq(shipmentEvents.shipmentId, shipment.id),
					eq(shipmentEvents.idempotencyKey, idempotencyKey)
				)
			)
			.limit(1);
		if (prior) {
			if (prior.toStatus !== input.to) {
				throw new ServiceError(
					'مفتاح عدم التكرار مستخدم بالفعل لانتقال مختلف',
					'idempotency_conflict',
					409
				);
			}
			return shipment; // replay of an applied scan: no second step, no second posting
		}
	}
	if (input.expectedFrom && shipment.status !== input.expectedFrom) {
		if (shipment.status === input.to) return shipment; // already applied; retry replays
		throw new ServiceError(
			`الشحنة ${shipment.code} حالتها الآن «${statusLabel(shipment.status)}» لا «${statusLabel(input.expectedFrom)}»، أعد التحميل`,
			'stale_state',
			409
		);
	}

	const from = shipment.status as ShipmentStatus;
	const to = input.to;
	// Throws TransitionError (409 + allowed statuses) when the move is not allowed.
	assertTransition(shipment.code, from, to);

	const now = input.at ?? Date.now();
	const updates: Partial<Shipment> = {
		status: to,
		statusChangedAt: now,
		updatedAt: now
	};

	const courierId = input.courierId ?? shipment.assignedCourierId ?? null;
	if (to === 'out_for_delivery') {
		if (!courierId) {
			throw new ServiceError(
				'يجب تحديد المندوب قبل نقل الشحنة إلى «مع المندوب»',
				'not_assigned',
				422
			);
		}
		const [courier] = await db.select().from(couriers).where(eq(couriers.id, courierId)).limit(1);
		if (!courier) throw new ServiceError('المندوب غير موجود', 'courier_not_found', 404);
		updates.assignedCourierId = courierId;
	}
	if (to === 'picked_up' && shipment.pickedUpAt == null) updates.pickedUpAt = now;
	if (to === 'delivered') {
		if (!shipment.assignedCourierId) {
			throw new ServiceError('الشحنة غير مسندة إلى مندوب', 'not_assigned', 422);
		}
		updates.deliveredAt = now;
		updates.failureReason = null;
	}
	if (to === 'failed_delivery') {
		updates.attempts = shipment.attempts + 1;
		updates.failureReason = input.failureReason?.trim() || 'تعذر التسليم';
	}

	const updated: Shipment = { ...shipment, ...updates, version: shipment.version + 1 };
	const courierActorId = courierId ?? null;
	const eventId = randomId('evt', 10);

	const journal =
		to === 'delivered'
			? {
					entryId: `je_${crypto.randomUUID()}`,
					description: `تسليم الشحنة ${shipment.code} — ${shipment.recipientName}`,
					refType: 'shipment_delivery',
					refId: shipment.id,
					branchId: shipment.destBranchId,
					postedBy: input.actor.name,
					lines: buildDeliveryLines({
						cod: shipment.codAmount,
						deliveryFee: shipment.deliveryFee,
						codFee: shipment.codFee,
						courierFee: courierFeeForBranch(shipment.destBranchId),
						merchantId: shipment.merchantId,
						courierId: shipment.assignedCourierId!,
						branchId: shipment.destBranchId,
						code: shipment.code
					})
				}
			: to === 'returned'
				? (() => {
						const lines = buildReturnLines({
							returnFee: shipment.returnFee,
							merchantId: shipment.merchantId,
							branchId: shipment.destBranchId,
							code: shipment.code
						});
						return lines.length
							? {
									entryId: `je_${crypto.randomUUID()}`,
									description: `أجرة إرجاع الشحنة ${shipment.code}`,
									refType: 'shipment_return',
									refId: shipment.id,
									branchId: shipment.destBranchId,
									postedBy: input.actor.name,
									lines
								}
							: undefined;
					})()
				: undefined;

	const webhookEvent =
		to === 'delivered'
			? {
					type: 'shipment.delivered',
					payload: {
						shipmentCode: shipment.code,
						status: 'delivered',
						codAmount: shipment.codAmount
					}
				}
			: to === 'returned'
				? {
						type: 'shipment.returned',
						payload: { shipmentCode: shipment.code, status: 'returned' }
					}
				: to === 'failed_delivery'
					? {
							type: 'shipment.failed',
							payload: {
								shipmentCode: shipment.code,
								status: 'failed_delivery',
								reason: updated.failureReason ?? ''
							}
						}
					: null;

	// One batch: the claim, the event, the journal when the move carries money, the outbox row,
	// and the audit row. A racing request loses at the claim and writes nothing else - the audit
	// guard is the event this batch writes, which only exists if the claim landed. Recording the
	// audit after the batch instead would let a delivered COD posting land with no row naming
	// who delivered it if the audit insert failed; in the batch, that failure rolls the whole
	// move back and the operator retries (see auditStatement).
	const failed = to === 'failed_delivery';
	const { statement: audit } = auditStatement(
		db,
		{
			category: 'shipment',
			title: `نقل الشحنة ${shipment.code} إلى «${statusLabel(to)}»`,
			pill: to === 'delivered' ? 'success' : failed ? 'failed' : 'change',
			actor: input.actor,
			note: input.note ?? `الشحنة ${shipment.code} — ${shipment.recipientName}`,
			before: { status: from },
			after: { status: to }
		},
		{ guard: 'EXISTS (SELECT 1 FROM shipment_events WHERE id = ?)', guardParams: [eventId] }
	);
	const { moved } = await postShipmentTransition(db, {
		shipmentId: shipment.id,
		from,
		to,
		at: now,
		expected: {
			version: shipment.version,
			statusChangedAt: shipment.statusChangedAt,
			assignedCourierId: shipment.assignedCourierId
		},
		set: {
			assignedCourierId: updates.assignedCourierId,
			pickedUpAt: updates.pickedUpAt ?? undefined,
			deliveredAt: updates.deliveredAt ?? undefined,
			failureReason: updates.failureReason,
			incrementAttempts: to === 'failed_delivery'
		},
		event: {
			id: eventId,
			idempotencyKey,
			payload: idempotencyKey ? { idempotencyKey, to } : null,
			type: to,
			actorId: input.actor.id ?? null,
			actorName: input.actor.name,
			actorRole: input.actor.role,
			branchId:
				to === 'delivered' || to === 'failed_delivery' ? shipment.destBranchId : shipment.branchId,
			courierId: courierActorId,
			note: input.note ?? (to === 'failed_delivery' ? (updated.failureReason ?? '') : '')
		},
		journal,
		outbox: {
			id: randomId('obx', 12),
			eventType: webhookEvent?.type ?? `shipment.${to}`,
			shipmentCode: shipment.code,
			payload: webhookEvent?.payload ?? { shipmentCode: shipment.code, status: to }
		},
		audit
	});
	if (!moved) {
		// A concurrent retry with the same key (or the same expectation) lost the claim
		// to its own twin: that is a replay of an applied move, not a conflict.
		if (idempotencyKey || input.expectedFrom) {
			const fresh = await getShipmentById(db, shipment.id);
			if (fresh && fresh.status === to) {
				if (idempotencyKey) {
					const [prior] = await db
						.select()
						.from(shipmentEvents)
						.where(
							and(
								eq(shipmentEvents.shipmentId, shipment.id),
								eq(shipmentEvents.idempotencyKey, idempotencyKey)
							)
						)
						.limit(1);
					if (prior?.toStatus === to) return fresh;
				} else if (input.expectedFrom && input.expectedFrom !== to) {
					return fresh;
				}
			}
		}
		throw new ServiceError(
			`الشحنة ${shipment.code} تغيّرت حالتها قبل هذا الطلب، أعد تحميل الصفحة`,
			'stale_state',
			409
		);
	}

	await notifyForStatus(db, updated, to);

	return updated;
}

/** Assigns a courier and moves the shipment to «مع المندوب». */
export async function assignCourierToShipment(
	db: Db,
	shipmentId: string,
	courierId: string,
	actor: Actor
): Promise<Shipment> {
	return transitionShipment(db, {
		shipmentId,
		to: 'out_for_delivery',
		actor,
		courierId,
		note: 'توزيع على المندوب'
	});
}

export async function courierDeliver(
	db: Db,
	shipmentId: string,
	courier: { id: string; name: string },
	actor: Actor,
	note = ''
): Promise<Shipment> {
	const shipment = await getShipmentById(db, shipmentId);
	if (!shipment) throw new ServiceError('الشحنة غير موجودة', 'not_found', 404);
	if (shipment.assignedCourierId !== courier.id) {
		throw new ServiceError('الشحنة غير مسندة إلى هذا المندوب', 'not_assigned', 403);
	}
	return transitionShipment(db, {
		shipmentId,
		to: 'delivered',
		actor: { ...actor, courierId: courier.id, name: actor.name || courier.name },
		// the courier collected the parcel; collecting the cash is a separate claim
		note: note || 'تم تسليم الشحنة'
	});
}

export async function courierFailDelivery(
	db: Db,
	shipmentId: string,
	courier: { id: string; name: string },
	reason: string,
	actor: Actor
): Promise<Shipment> {
	const shipment = await getShipmentById(db, shipmentId);
	if (!shipment) throw new ServiceError('الشحنة غير موجودة', 'not_found', 404);
	if (shipment.assignedCourierId !== courier.id) {
		throw new ServiceError('الشحنة غير مسندة إلى هذا المندوب', 'not_assigned', 403);
	}
	const cleanReason = reason.trim();
	if (cleanReason.length < 2) {
		throw new ServiceError('سبب تعذر التسليم مطلوب', 'validation_error', 422);
	}
	return transitionShipment(db, {
		shipmentId,
		to: 'failed_delivery',
		actor: { ...actor, courierId: courier.id, name: actor.name || courier.name },
		note: cleanReason,
		failureReason: cleanReason
	});
}

/** Courier hands collected cash over to their branch; posts the ledger entry. */
export async function courierHandover(
	db: Db,
	input: { courierId: string; amount: number; idempotencyKey?: string | null },
	actor: Actor
): Promise<{ entryNo: string; amount: number; replayed?: boolean }> {
	const amount = Math.round(Number(input.amount));
	if (!Number.isFinite(amount) || amount <= 0) {
		throw new ServiceError('مبلغ التوريد يجب أن يكون أكبر من صفر', 'validation_error', 422);
	}
	const [courier] = await db
		.select()
		.from(couriers)
		.where(eq(couriers.id, input.courierId))
		.limit(1);
	if (!courier) throw new ServiceError('المندوب غير موجود', 'not_found', 404);
	const idempotencyKey = input.idempotencyKey?.trim() || null;
	// A handover whose response was lost replays its original entry — checked before the
	// custody balance, which the first posting already reduced. Same key, different
	// amount is a 409, never a second posting and never silent success.
	const priorHandover = async () => {
		if (!idempotencyKey) return null;
		const [entry] = await db
			.select()
			.from(journalEntries)
			.where(
				and(
					eq(journalEntries.refType, 'courier_handover'),
					eq(journalEntries.refId, courier.id),
					eq(journalEntries.idempotencyKey, idempotencyKey)
				)
			)
			.limit(1);
		if (!entry) return null;
		const lines = await db.select().from(journalLines).where(eq(journalLines.entryId, entry.id));
		const postedAmount = lines.reduce((sum, line) => sum + line.debit, 0);
		if (postedAmount !== amount) {
			throw new ServiceError(
				'مفتاح عدم التكرار مستخدم بالفعل لتوريد بمبلغ مختلف',
				'idempotency_conflict',
				409
			);
		}
		return { entryNo: entry.entryNo, amount, replayed: true as const };
	};
	const replay = await priorHandover();
	if (replay) return replay;
	const custody = await getCourierCustody(db);
	const held = custody.get(courier.id) ?? 0;
	if (amount > held) {
		throw new ServiceError(
			`المبلغ أكبر من العهدة الحالية (${held} ج.م)`,
			'insufficient_custody',
			422
		);
	}
	const entryId = `je_${crypto.randomUUID()}`;
	// The audit rides in the handover batch, guarded on the entry this batch writes: the loser
	// of a custody race writes no entry and no audit row, and an audit failure rolls the
	// handover back rather than leaving cash moved with nobody named (see auditStatement). The
	// entry number is allocated inside the batch, so the note/meta read it back in-statement.
	const { statement: audit } = auditStatement(
		db,
		{
			category: 'money',
			title: `توريد عهدة من المندوب ${courier.name}`,
			pill: 'sensitive',
			actor
		},
		{
			guard: 'EXISTS (SELECT 1 FROM journal_entries WHERE id = ?)',
			guardParams: [entryId],
			sqlFields: {
				note: {
					sql: '? || (SELECT entry_no FROM journal_entries WHERE id = ?)',
					params: [`مبلغ ${amount} ج.م — قيد `, entryId]
				},
				meta: {
					sql: "json_object('courierId', ?, 'amount', ?, 'entryNo', (SELECT entry_no FROM journal_entries WHERE id = ?))",
					params: [courier.id, amount, entryId]
				}
			}
		}
	);
	// The guard is inside the statement: the entry only lands if the courier is holding the amount
	// at the instant it runs, so two handovers racing cannot spend the same custody twice.
	const posted = await postCourierHandover(db, {
		entryId,
		description: `توريد عهدة نقدية من المندوب ${courier.name}`,
		courierId: courier.id,
		branchId: courier.branchId,
		postedBy: actor.name,
		postedAt: Date.now(),
		amount,
		toAccount: '1010',
		fromAccount: '1020',
		audit,
		idempotencyKey
	});
	if (!posted.posted) {
		// Lost a same-key race: the winner's entry is the answer, not an error.
		const winner = await priorHandover();
		if (winner) return winner;
		const nowHeld = (await getCourierCustody(db)).get(courier.id) ?? 0;
		throw new ServiceError(
			`المبلغ أكبر من العهدة الحالية (${nowHeld} ج.م)`,
			'insufficient_custody',
			422
		);
	}
	return { entryNo: posted.entryNo, amount };
}

export async function updateCourierPosition(
	db: Db,
	input: { courierId: string; lat: number; lng: number }
): Promise<void> {
	const lat = Number(input.lat);
	const lng = Number(input.lng);
	if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
		throw new ServiceError('خط العرض غير صالح', 'validation_error', 422);
	}
	if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
		throw new ServiceError('خط الطول غير صالح', 'validation_error', 422);
	}
	const [courier] = await db
		.select()
		.from(couriers)
		.where(eq(couriers.id, input.courierId))
		.limit(1);
	if (!courier) throw new ServiceError('المندوب غير موجود', 'not_found', 404);
	await db
		.update(couriers)
		.set({ lat, lng, lastPingAt: Date.now() })
		.where(eq(couriers.id, courier.id));
}

export async function getShipmentTimeline(db: Db, shipmentId: string): Promise<ShipmentEvent[]> {
	return db
		.select()
		.from(shipmentEvents)
		.where(eq(shipmentEvents.shipmentId, shipmentId))
		.orderBy(desc(shipmentEvents.createdAt));
}

/** Older than this with no movement = stale for the dashboard's attention list. */
export const STALE_HOURS = 48;
export const STALE_MS = STALE_HOURS * HOUR_MS;

export type ShipmentDetail = {
	shipment: Shipment;
	merchant: typeof merchants.$inferSelect | null;
	area: typeof areas.$inferSelect | null;
	originBranch: typeof branches.$inferSelect | null;
	destBranch: typeof branches.$inferSelect | null;
	courier: typeof couriers.$inferSelect | null;
	events: ShipmentEvent[];
};

export async function getShipmentDetail(db: Db, idOrCode: string): Promise<ShipmentDetail | null> {
	const shipment = await findShipment(db, idOrCode);
	if (!shipment) return null;
	const [[merchant], [area], [originBranch], [destBranch], [courier], events] = await Promise.all([
		db.select().from(merchants).where(eq(merchants.id, shipment.merchantId)).limit(1),
		db.select().from(areas).where(eq(areas.id, shipment.areaId)).limit(1),
		db.select().from(branches).where(eq(branches.id, shipment.branchId)).limit(1),
		db.select().from(branches).where(eq(branches.id, shipment.destBranchId)).limit(1),
		shipment.assignedCourierId
			? db.select().from(couriers).where(eq(couriers.id, shipment.assignedCourierId)).limit(1)
			: Promise.resolve([]),
		getShipmentTimeline(db, shipment.id)
	]);
	return {
		shipment,
		merchant: merchant ?? null,
		area: area ?? null,
		originBranch: originBranch ?? null,
		destBranch: destBranch ?? null,
		courier: courier ?? null,
		events
	};
}
