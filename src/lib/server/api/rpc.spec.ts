import { call } from '@orpc/server';
import { describe, expect, it } from 'vitest';
import type { Db } from '../db/index';
import { waslRpcRouter } from './rpc';

// No db is touched on these paths (health is static; quote refuses before
// querying when the caller has no API key), so a stub context is honest.
const anon = { db: null as unknown as Db, apiKey: null };

describe('wasl oRPC router', () => {
	it('health answers the typed contract', async () => {
		const out = await call(waslRpcRouter.health, {}, { context: anon });
		expect(out.ok).toBe(true);
		expect(out.service).toBe('wasl-delivery');
	});

	it('quote refuses anonymous callers (quotes:read scope, same as REST)', async () => {
		await expect(
			call(waslRpcRouter.quote, { areaId: 'area-1' }, { context: anon })
		).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
	});

	it('quote input is validated by the shared Zod schema', async () => {
		await expect(
			call(waslRpcRouter.quote, { areaId: 'area-1', codAmount: -5 }, { context: anon })
		).rejects.toBeTruthy();
	});
});
