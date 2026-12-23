import { implement } from '@orpc/server';
import { eq } from 'drizzle-orm';
import { waslContract } from '#lib/contracts/wasl-api.ts';
import type { Db } from '../db/index';
import { areas, rateCards } from '../db/schema';
import { calculateQuote } from '../domain/pricing';
import { keyHasScope, type ApiKeyRow } from '../services/apikeys';
import { getPublicTracking } from '../services/tracking';

/**
 * oRPC implementation of the shared contract, mounted by the Hono app at
 * `/v1/rpc/*`. Context carries the db and the API key the Hono layer already
 * resolved from the Authorization header (null for anonymous callers):
 * health + public tracking are public, quote requires the same
 * `quotes:read` scope as REST POST /v1/quotes.
 */
export type RpcContext = {
	db: Db;
	apiKey: ApiKeyRow | null;
};

const os = implement(waslContract).$context<RpcContext>();

export const waslRpcRouter = os.router({
	health: os.health.handler(() => ({
		ok: true as const,
		service: 'wasl-delivery' as const,
		time: new Date().toISOString()
	})),
	publicTrack: os.publicTrack.handler(async ({ input, context }) => ({
		tracking: await getPublicTracking(context.db, input.code)
	})),
	quote: os.quote.handler(async ({ input, context, errors }) => {
		if (!context.apiKey) throw errors.UNAUTHORIZED();
		if (!keyHasScope(context.apiKey, 'quotes:read')) throw errors.FORBIDDEN();
		const [row] = await context.db
			.select({ area: areas, rate: rateCards })
			.from(areas)
			.innerJoin(rateCards, eq(rateCards.areaId, areas.id))
			.where(eq(areas.id, input.areaId))
			.limit(1);
		if (!row) throw errors.NOT_FOUND();
		return {
			currency: 'EGP' as const,
			area: { id: row.area.id, name: row.area.name, city: row.area.city },
			rate: {
				baseFee: row.rate.baseFee,
				codFeeBps: row.rate.codFeeBps,
				returnFee: row.rate.returnFee,
				weightIncludedG: row.rate.weightIncludedG,
				extraKgFee: row.rate.extraKgFee
			},
			quote: calculateQuote({
				rate: row.rate,
				codAmount: input.codAmount,
				weightGrams: input.weightGrams
			})
		};
	})
});
