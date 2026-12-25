import { Hono, type MiddlewareHandler } from 'hono';
import { RPCHandler } from '@orpc/server/fetch';
import { asc, eq, or } from 'drizzle-orm';
import type { Db } from '../db/index';
import { areas, couriers, merchants, notifications, rateCards } from '../db/schema';
import { calculateQuote } from '../domain/pricing';
import {
	SHIPMENT_STATUSES,
	allowedTransitions,
	isShipmentStatus,
	statusLabel,
	TransitionError,
	type ShipmentStatus
} from '#lib/domain/state-machine.ts';
import { keyHasScope, verifyApiKey, type ApiKeyRow } from '../services/apikeys';
import { resendNotification } from '../services/notifications';
import { createShipment, getShipmentDetail, transitionShipment } from '../services/shipments';
import { getPublicTracking } from '../services/tracking';
import { ServiceError, type Actor } from '../services/types';
import { listWebhookDeliveries } from '../services/webhooks';
import { clientIp, createFixedWindowLimiter } from './rate-limit';
import { waslRpcRouter } from './rpc';

type ApiVariables = {
	key: ApiKeyRow;
	actor: Actor;
};

type ApiEnv = { Variables: ApiVariables };

function errorBody(code: string, message: string, extra: Record<string, unknown> = {}) {
	return { error: { code, message, ...extra } };
}

function jsonBody(body: unknown): Record<string, unknown> {
	if (!body || typeof body !== 'object' || Array.isArray(body)) {
		throw new ServiceError('جسم الطلب يجب أن يكون كائن JSON', 'invalid_json', 400);
	}
	return body as Record<string, unknown>;
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
	let parsed: unknown;
	try {
		parsed = await request.json();
	} catch {
		throw new ServiceError('تعذر قراءة جسم الطلب بصيغة JSON', 'invalid_json', 400);
	}
	return jsonBody(parsed);
}

function requireString(body: Record<string, unknown>, field: string, label: string): string {
	const value = body[field];
	if (typeof value !== 'string' || value.trim().length === 0) {
		throw new ServiceError(`${label} مطلوب`, 'validation_error', 422, { field });
	}
	return value.trim();
}

function optionalString(body: Record<string, unknown>, field: string): string | undefined {
	const value = body[field];
	return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function optionalNumber(
	body: Record<string, unknown>,
	field: string,
	label: string
): number | undefined {
	const raw = body[field];
	if (raw === undefined || raw === null || raw === '') return undefined;
	const value = Number(raw);
	if (!Number.isFinite(value)) {
		throw new ServiceError(`${label} يجب أن يكون رقما`, 'validation_error', 422, { field });
	}
	return value;
}

async function resolveMerchant(db: Db, idOrCode: string) {
	const value = idOrCode.trim();
	const [row] = await db
		.select()
		.from(merchants)
		.where(or(eq(merchants.id, value), eq(merchants.code, value.toUpperCase())))
		.limit(1);
	if (!row) throw new ServiceError('التاجر غير موجود', 'merchant_not_found', 404);
	return row;
}

const NEXT_SCAN_STATUS: Partial<Record<ShipmentStatus, ShipmentStatus>> = {
	registered: 'picked_up',
	picked_up: 'at_branch',
	at_branch: 'in_transit',
	in_transit: 'arrived_branch',
	arrived_branch: 'out_for_delivery',
	out_for_delivery: 'delivered',
	failed_delivery: 'out_for_delivery',
	returned_to_branch: 'out_for_return',
	out_for_return: 'returned'
};

function shipmentResponse(detail: NonNullable<Awaited<ReturnType<typeof getShipmentDetail>>>) {
	const s = detail.shipment;
	return {
		id: s.id,
		code: s.code,
		trackingToken: s.trackingToken,
		status: s.status,
		statusLabel: statusLabel(s.status),
		allowedStatuses: isShipmentStatus(s.status) ? [...allowedTransitions(s.status)] : [],
		merchant: detail.merchant
			? { id: detail.merchant.id, code: detail.merchant.code, name: detail.merchant.name }
			: null,
		area: detail.area
			? { id: detail.area.id, name: detail.area.name, city: detail.area.city }
			: null,
		destBranch: detail.destBranch
			? { id: detail.destBranch.id, name: detail.destBranch.name, city: detail.destBranch.city }
			: null,
		courier: detail.courier
			? { id: detail.courier.id, code: detail.courier.code, name: detail.courier.name }
			: null,
		recipient: {
			name: s.recipientName,
			phone: s.recipientPhone,
			address: s.recipientAddress
		},
		codAmount: s.codAmount,
		deliveryFee: s.deliveryFee,
		codFee: s.codFee,
		returnFee: s.returnFee,
		totalFee: s.totalFee,
		weightGrams: s.weightGrams,
		orderRef: s.orderRef,
		attempts: s.attempts,
		failureReason: s.failureReason,
		createdAt: s.createdAt,
		pickedUpAt: s.pickedUpAt,
		deliveredAt: s.deliveredAt,
		statusChangedAt: s.statusChangedAt,
		events: detail.events.map((e) => ({
			type: e.type,
			fromStatus: e.fromStatus,
			toStatus: e.toStatus,
			actorName: e.actorName,
			actorRole: e.actorRole,
			note: e.note,
			createdAt: e.createdAt
		}))
	};
}

const publicLimiter = createFixedWindowLimiter({ limit: 60, windowMs: 60_000 });
const apiLimiter = createFixedWindowLimiter({ limit: 240, windowMs: 60_000 });

export function createApiApp(db: Db): Hono<ApiEnv> {
	const app = new Hono<ApiEnv>();

	app.onError((error, c) => {
		if (error instanceof TransitionError) {
			return c.json(
				errorBody(error.code, error.message, {
					shipmentCode: error.shipmentCode,
					from: error.from,
					to: error.to,
					allowed: error.allowed,
					allowedLabels: error.allowed.map((s) => statusLabel(s))
				}),
				409
			);
		}
		if (error instanceof ServiceError) {
			return c.json(errorBody(error.code, error.message, error.extra), error.status as 400);
		}
		const ledger = error as { code?: string; status?: number };
		if (error instanceof Error && ledger.code === 'ledger_error') {
			return c.json(errorBody(ledger.code, error.message), (ledger.status ?? 422) as 422);
		}
		console.error('[api] unhandled error', error);
		return c.json(errorBody('internal_error', 'حدث خطأ داخلي في الخادم'), 500);
	});

	app.notFound((c) =>
		c.json(errorBody('not_found', 'المسار المطلوب غير موجود في الواجهة البرمجية'), 404)
	);

	// Rate limiting (per isolate, see rate-limit.ts): public tracking is the
	// enumeration surface, so it gets the tight bucket; everything else under
	// /v1 — including failed API-key attempts, counted before auth — shares a
	// generous per-IP bucket.
	app.use('/v1/*', async (c, next) => {
		const isPublic =
			c.req.path.startsWith('/v1/public/') ||
			c.req.path === '/v1/rpc/publicTrack' ||
			c.req.path === '/v1/rpc/health';
		const result = (isPublic ? publicLimiter : apiLimiter).hit(clientIp(c.req.raw.headers));
		c.header('RateLimit-Limit', String(result.limit));
		c.header('RateLimit-Remaining', String(result.remaining));
		if (!result.allowed) {
			c.header('Retry-After', String(result.retryAfterSec));
			return c.json(errorBody('rate_limited', 'طلبات كثيرة جدا، حاول مرة أخرى بعد قليل'), 429);
		}
		await next();
	});

	app.get('/v1/health', (c) =>
		c.json({ ok: true, service: 'wasl-delivery', time: new Date().toISOString() })
	);

	app.get('/v1/public/track/:code', async (c) => {
		const tracking = await getPublicTracking(db, c.req.param('code'));
		if (!tracking) {
			return c.json(errorBody('not_found', 'لم نعثر على شحنة بهذا الرمز'), 404);
		}
		return c.json({ tracking });
	});

	// Typed oRPC twin (contract: src/lib/contracts/wasl-api.ts), mounted
	// inside this Hono app. health/publicTrack are public; quote enforces the
	// quotes:read scope in the procedure, so the key is resolved optionally
	// here instead of through the hard auth wall below. REST routes are
	// unchanged for external API-key clients.
	const rpcHandler = new RPCHandler(waslRpcRouter);
	app.use('/v1/rpc/*', async (c) => {
		const header = c.req.header('authorization') ?? '';
		const match = /^Bearer\s+(.+)$/i.exec(header.trim());
		const apiKey = match ? await verifyApiKey(db, match[1].trim()) : null;
		const { matched, response } = await rpcHandler.handle(c.req.raw, {
			prefix: '/v1/rpc',
			context: { db, apiKey }
		});
		if (matched && response) return response;
		return c.json(errorBody('not_found', 'المسار المطلوب غير موجود في الواجهة البرمجية'), 404);
	});

	// API key authentication for everything else under /v1.
	app.use('/v1/*', async (c, next) => {
		const header = c.req.header('authorization') ?? '';
		const match = /^Bearer\s+(.+)$/i.exec(header.trim());
		if (!match) {
			return c.json(
				errorBody('unauthorized', 'مطلوب مفتاح API في ترويسة Authorization: Bearer'),
				401
			);
		}
		const key = await verifyApiKey(db, match[1].trim());
		if (!key) {
			return c.json(errorBody('invalid_api_key', 'مفتاح API غير صالح أو معطل'), 401);
		}
		c.set('key', key);
		c.set('actor', {
			id: key.id,
			name: `API · ${key.name}`,
			role: 'api'
		});
		await next();
	});

	const requireScope =
		(scope: string): MiddlewareHandler<ApiEnv> =>
		async (c, next) => {
			const key = c.get('key');
			if (!keyHasScope(key, scope)) {
				return c.json(
					errorBody('insufficient_scope', `المفتاح لا يملك الصلاحية المطلوبة: ${scope}`, {
						requiredScope: scope
					}),
					403
				);
			}
			await next();
		};

	/* ---------------------------- Pricing ---------------------------- */

	app.get('/v1/pricing/rate-card', requireScope('quotes:read'), async (c) => {
		const rows = await db
			.select({
				areaId: areas.id,
				areaName: areas.name,
				city: areas.city,
				branchId: areas.branchId,
				baseFee: rateCards.baseFee,
				codFeeBps: rateCards.codFeeBps,
				returnFee: rateCards.returnFee,
				weightIncludedG: rateCards.weightIncludedG,
				extraKgFee: rateCards.extraKgFee,
				updatedAt: rateCards.updatedAt
			})
			.from(areas)
			.innerJoin(rateCards, eq(rateCards.areaId, areas.id))
			.orderBy(asc(areas.id));
		return c.json({ currency: 'EGP', areas: rows });
	});

	app.post('/v1/quotes', requireScope('quotes:read'), async (c) => {
		const body = await readJson(c.req.raw);
		const areaId = requireString(body, 'areaId', 'المنطقة');
		const codAmount = optionalNumber(body, 'codAmount', 'مبلغ التحصيل') ?? 0;
		const weightGrams = optionalNumber(body, 'weightGrams', 'الوزن') ?? 500;
		if (codAmount < 0 || codAmount > 50_000_000) {
			throw new ServiceError('مبلغ التحصيل غير صالح', 'validation_error', 422, {
				field: 'codAmount'
			});
		}
		if (weightGrams < 1 || weightGrams > 100_000) {
			throw new ServiceError('الوزن غير صالح', 'validation_error', 422, { field: 'weightGrams' });
		}
		const [row] = await db
			.select({
				area: areas,
				rate: rateCards
			})
			.from(areas)
			.innerJoin(rateCards, eq(rateCards.areaId, areas.id))
			.where(eq(areas.id, areaId))
			.limit(1);
		if (!row) throw new ServiceError('المنطقة غير موجودة', 'area_not_found', 404);
		const quote = calculateQuote({ rate: row.rate, codAmount, weightGrams });
		return c.json({
			currency: 'EGP',
			area: { id: row.area.id, name: row.area.name, city: row.area.city },
			rate: {
				baseFee: row.rate.baseFee,
				codFeeBps: row.rate.codFeeBps,
				returnFee: row.rate.returnFee,
				weightIncludedG: row.rate.weightIncludedG,
				extraKgFee: row.rate.extraKgFee
			},
			quote
		});
	});

	/* ----------------------------- Orders ---------------------------- */

	app.post('/v1/orders', requireScope('orders:write'), async (c) => {
		const body = await readJson(c.req.raw);
		const merchantIdRaw = requireString(body, 'merchantId', 'التاجر');
		const areaId = requireString(body, 'areaId', 'المنطقة');
		const recipientName = requireString(body, 'recipientName', 'اسم المستلم');
		const recipientPhone = requireString(body, 'recipientPhone', 'هاتف المستلم');
		const recipientAddress = requireString(body, 'recipientAddress', 'عنوان المستلم');
		const codAmount = optionalNumber(body, 'codAmount', 'مبلغ التحصيل') ?? 0;
		const weightGrams = optionalNumber(body, 'weightGrams', 'الوزن') ?? 500;
		const orderRef = optionalString(body, 'orderRef') ?? '';
		// Required only when the address is outside the chosen area's street list;
		// without it createShipment refuses with 422 address_mismatch.
		const addressOverride = optionalString(body, 'addressOverride') ?? '';
		const idempotencyKey =
			c.req.header('idempotency-key')?.trim() || optionalString(body, 'idempotencyKey') || null;

		const merchant = await resolveMerchant(db, merchantIdRaw);
		const actor = c.get('actor');
		const { shipment, created } = await createShipment(
			db,
			{
				merchantId: merchant.id,
				areaId,
				recipientName,
				recipientPhone,
				recipientAddress,
				codAmount,
				weightGrams,
				orderRef,
				idempotencyKey,
				addressOverride
			},
			actor
		);

		return c.json(
			{
				created,
				id: shipment.id,
				code: shipment.code,
				trackingToken: shipment.trackingToken,
				trackingPath: `/t/${shipment.trackingToken}`,
				status: shipment.status,
				statusLabel: statusLabel(shipment.status),
				codAmount: shipment.codAmount,
				deliveryFee: shipment.deliveryFee,
				codFee: shipment.codFee,
				returnFee: shipment.returnFee,
				totalFee: shipment.totalFee,
				weightGrams: shipment.weightGrams,
				orderRef: shipment.orderRef,
				createdAt: shipment.createdAt
			},
			created ? 201 : 200
		);
	});

	/* --------------------------- Shipments --------------------------- */

	app.get('/v1/shipments/:id', requireScope('shipments:read'), async (c) => {
		const detail = await getShipmentDetail(db, c.req.param('id'));
		if (!detail) throw new ServiceError('الشحنة غير موجودة', 'not_found', 404);
		return c.json({ shipment: shipmentResponse(detail) });
	});

	app.post('/v1/shipments/:id/scan', requireScope('shipments:write'), async (c) => {
		const raw = await c.req.text();
		let body: Record<string, unknown> = {};
		if (raw.trim().length > 0) {
			try {
				body = jsonBody(JSON.parse(raw));
			} catch (error) {
				if (error instanceof ServiceError) throw error;
				throw new ServiceError('تعذر قراءة جسم الطلب بصيغة JSON', 'invalid_json', 400);
			}
		}
		// A scan must say what it expects or carry a retry key. Deriving the target from
		// whatever the current status happens to be made a lost response + retry advance
		// the shipment one more step — at out_for_delivery that meant delivered + COD
		// posted with no delivery confirmation. No expectation, no scan.
		const expectedRaw =
			optionalString(body, 'expectedStatus') ?? optionalString(body, 'expectedFrom');
		const idempotencyKey =
			c.req.header('idempotency-key')?.trim() || optionalString(body, 'idempotencyKey') || null;
		if (!expectedRaw && !idempotencyKey) {
			throw new ServiceError(
				'المسح يتطلب expectedStatus (الحالة التي رأيتها) أو ترويسة Idempotency-Key حتى لا تتقدم الشحنة خطوة إضافية عند إعادة الطلب',
				'validation_error',
				422,
				{ field: 'expectedStatus' }
			);
		}
		if (expectedRaw && !isShipmentStatus(expectedRaw)) {
			throw new ServiceError('الحالة المتوقعة غير معروفة', 'validation_error', 422, {
				field: 'expectedStatus',
				allowed: [...SHIPMENT_STATUSES]
			});
		}
		const detail = await getShipmentDetail(db, c.req.param('id'));
		if (!detail) throw new ServiceError('الشحنة غير موجودة', 'not_found', 404);
		const current = detail.shipment.status;
		if (!isShipmentStatus(current)) {
			throw new ServiceError('حالة الشحنة الحالية غير معروفة', 'invalid_transition', 409);
		}
		const expected = expectedRaw as ShipmentStatus | undefined;

		let target: ShipmentStatus;
		const requested = optionalString(body, 'status');
		if (requested) {
			if (!isShipmentStatus(requested)) {
				throw new ServiceError('الحالة المطلوبة غير معروفة', 'validation_error', 422, {
					field: 'status',
					allowed: [...SHIPMENT_STATUSES]
				});
			}
			target = requested;
		} else {
			// The next step is computed from the EXPECTED status, never the live one, so a
			// retry recomputes the same target and replays instead of advancing again.
			const base = expected ?? current;
			const next = NEXT_SCAN_STATUS[base];
			if (!next) {
				throw new TransitionError(detail.shipment.code, base, base);
			}
			target = next;
		}

		const courierId = optionalString(body, 'courierId') ?? null;
		const note = optionalString(body, 'note');
		const failureReason = optionalString(body, 'failureReason');
		const actor = c.get('actor');

		let updated;
		try {
			updated = await transitionShipment(db, {
				shipmentId: detail.shipment.id,
				to: target,
				actor,
				note,
				courierId,
				failureReason,
				expectedFrom: expected,
				idempotencyKey
			});
		} catch (error) {
			// Concurrent same-key scans: the loser of the claim replays the winner's move
			// instead of erroring — the event row proves the key already landed.
			if (idempotencyKey && error instanceof ServiceError && error.code === 'stale_state') {
				const fresh = await getShipmentDetail(db, detail.shipment.id);
				if (fresh) {
					updated = await transitionShipment(db, {
						shipmentId: detail.shipment.id,
						to: target,
						actor,
						note,
						courierId,
						failureReason,
						idempotencyKey
					});
				} else throw error;
			} else throw error;
		}

		return c.json({
			id: updated.id,
			code: updated.code,
			trackingToken: updated.trackingToken,
			from: expected ?? current,
			status: updated.status,
			statusLabel: statusLabel(updated.status),
			replayed: updated.status === current && expected !== undefined && current !== expected,
			allowedStatuses: isShipmentStatus(updated.status)
				? [...allowedTransitions(updated.status)]
				: [],
			courierId: updated.assignedCourierId,
			attempts: updated.attempts,
			failureReason: updated.failureReason,
			statusChangedAt: updated.statusChangedAt
		});
	});

	/* ---------------------------- Courier ---------------------------- */

	app.post('/v1/courier/position', requireScope('courier:position'), async (c) => {
		const body = await readJson(c.req.raw);
		const courierRef = optionalString(body, 'courierId') ?? optionalString(body, 'courierCode');
		if (!courierRef) {
			throw new ServiceError('معرف المندوب مطلوب', 'validation_error', 422, { field: 'courierId' });
		}
		const lat = optionalNumber(body, 'lat', 'خط العرض');
		const lng = optionalNumber(body, 'lng', 'خط الطول');
		if (lat === undefined || lat < -90 || lat > 90) {
			throw new ServiceError('خط العرض غير صالح', 'validation_error', 422, { field: 'lat' });
		}
		if (lng === undefined || lng < -180 || lng > 180) {
			throw new ServiceError('خط الطول غير صالح', 'validation_error', 422, { field: 'lng' });
		}
		const [courier] = await db
			.select()
			.from(couriers)
			.where(or(eq(couriers.id, courierRef), eq(couriers.code, courierRef.toUpperCase())))
			.limit(1);
		if (!courier) throw new ServiceError('المندوب غير موجود', 'not_found', 404);
		const now = Date.now();
		await db.update(couriers).set({ lat, lng, lastPingAt: now }).where(eq(couriers.id, courier.id));
		return c.json({
			ok: true,
			courier: { id: courier.id, code: courier.code, name: courier.name },
			lat,
			lng,
			lastPingAt: now
		});
	});

	/* --------------------------- Webhooks ---------------------------- */

	app.get('/v1/webhook-deliveries', requireScope('webhooks:read'), async (c) => {
		const status = c.req.query('status');
		const endpointId = c.req.query('endpointId');
		const limitRaw = Number(c.req.query('limit') ?? 50);
		const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.trunc(limitRaw), 1), 200) : 50;
		const rows = await listWebhookDeliveries(db, {
			status: status || undefined,
			endpointId: endpointId || undefined,
			limit
		});
		return c.json({
			count: rows.length,
			deliveries: rows.map((d) => ({
				id: d.id,
				deliveryId: d.deliveryId,
				endpointId: d.endpointId,
				eventType: d.eventType,
				shipmentCode: d.shipmentCode,
				status: d.status,
				responseCode: d.responseCode,
				durationMs: d.durationMs,
				note: d.note,
				attempt: d.attempt,
				payload: d.payload,
				createdAt: d.createdAt
			}))
		});
	});

	/* ------------------------- Notifications ------------------------- */

	app.post('/v1/notifications/:id/resend', requireScope('notifications:write'), async (c) => {
		const ref = c.req.param('id');
		const [row] = await db
			.select()
			.from(notifications)
			.where(or(eq(notifications.id, ref), eq(notifications.msgId, ref)))
			.limit(1);
		if (!row) throw new ServiceError('الإشعار غير موجود', 'not_found', 404);
		const updated = await resendNotification(db, row.id);
		return c.json({
			id: updated.id,
			msgId: updated.msgId,
			channel: updated.channel,
			status: updated.status,
			attempts: updated.attempts,
			lastError: updated.lastError,
			sentAt: updated.sentAt
		});
	});

	return app;
}
