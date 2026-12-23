import { oc } from '@orpc/contract';
import { z } from 'zod';

/**
 * وصل — typed oRPC contract (shared Zod schemas, single source of truth).
 *
 * Mounted inside the existing Hono app at `/v1/rpc/*`
 * (src/lib/server/api/app.ts + rpc.ts). The plain REST surface under `/v1`
 * stays exactly as it was for external API-key clients; these procedures are
 * the typed twin for first-party callers (WebMCP today). Read-only only:
 * no money, shipment-creation, or settlement procedure exists here.
 */

export const healthOutputSchema = z.object({
	ok: z.literal(true),
	service: z.literal('wasl-delivery'),
	time: z.string()
});

export const publicTrackingInputSchema = z.object({
	code: z.string().trim().min(1).max(64)
});

export const publicTrackingSchema = z.object({
	token: z.string(),
	code: z.string(),
	status: z.string(),
	statusLabel: z.string(),
	tone: z.string(),
	createdAt: z.number(),
	deliveredAt: z.number().nullable(),
	areaLabel: z.string(),
	codAmount: z.number(),
	merchantName: z.string(),
	orderRef: z.string(),
	timeline: z.array(
		z.object({
			status: z.string(),
			label: z.string(),
			at: z.number(),
			note: z.string()
		})
	)
});

export const publicTrackingOutputSchema = z.object({
	tracking: publicTrackingSchema.nullable()
});

export const quoteInputSchema = z.object({
	areaId: z.string().trim().min(1),
	// Same bounds the REST /v1/quotes handler enforced by hand.
	codAmount: z.number().min(0).max(50_000_000).default(0),
	weightGrams: z.number().min(1).max(100_000).default(500)
});

export const quoteOutputSchema = z.object({
	currency: z.literal('EGP'),
	area: z.object({ id: z.string(), name: z.string(), city: z.string() }),
	rate: z.object({
		baseFee: z.number(),
		codFeeBps: z.number(),
		returnFee: z.number(),
		weightIncludedG: z.number(),
		extraKgFee: z.number()
	}),
	quote: z.object({
		codAmount: z.number(),
		weightGrams: z.number(),
		baseFee: z.number(),
		weightFee: z.number(),
		codFee: z.number(),
		returnFee: z.number(),
		extraKg: z.number(),
		totalFee: z.number(),
		lines: z.array(z.object({ key: z.string(), label: z.string(), amount: z.number() }))
	})
});

export const waslContract = oc
	.errors({
		UNAUTHORIZED: { message: 'مطلوب مفتاح API صالح' },
		FORBIDDEN: { message: 'المفتاح لا يملك الصلاحية المطلوبة' },
		NOT_FOUND: { message: 'المنطقة غير موجودة' }
	})
	.router({
		health: oc.input(z.object({})).output(healthOutputSchema),
		publicTrack: oc.input(publicTrackingInputSchema).output(publicTrackingOutputSchema),
		quote: oc.input(quoteInputSchema).output(quoteOutputSchema)
	});

export type WaslContract = typeof waslContract;
