import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { ContractRouterClient } from '@orpc/contract';
import { waslContract } from './contracts/wasl-api.ts';

/**
 * Typed oRPC client for وصل's own API (Hono app, `/v1/rpc`).
 * RPCLink builds `new URL(url)`, so the base must be absolute — a relative
 * path throws "Invalid URL" in the browser.
 */
const link = new RPCLink({
	url: `${globalThis.location?.origin ?? 'http://localhost'}/v1/rpc`,
	// Resolve fetch at call time, not link-construction time (RPCLink
	// otherwise captures globalThis.fetch once, which also breaks tests
	// that stub fetch after import).
	fetch: (request) => globalThis.fetch(request)
});

export const waslClient: ContractRouterClient<typeof waslContract> = createORPCClient(link);
