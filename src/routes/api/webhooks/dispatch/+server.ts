import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { WEBHOOK_DISPATCH_TOKEN } from '$app/env/private';
import { env } from 'cloudflare:workers';
import { getDb } from '#lib/server/db/index.ts';
import { dispatchOutbox } from '#lib/server/services/webhook-dispatcher.ts';

/**
 * One dispatcher pass. Token-guarded, because it sends real requests to real endpoints.
 *
 * `WEBHOOK_DISPATCH_TOKEN` comes from the worker's environment; when it is not configured the route
 * refuses rather than running open, so a deployment cannot end up with an unauthenticated sender.
 */
const handle: RequestHandler = async ({ request }) => {
	// In development an unset token falls back to the documented dev value, so a fresh clone can
	// run the demo without configuring anything. Outside development there is no fallback: an
	// unconfigured deployment refuses rather than sending unauthenticated.
	const expected = WEBHOOK_DISPATCH_TOKEN || (import.meta.env.DEV ? 'dev-dispatch-token' : '');
	if (!expected) {
		return json({ error: 'WEBHOOK_DISPATCH_TOKEN is not configured' }, { status: 503 });
	}
	if (request.headers.get('x-dispatch-token') !== expected) {
		return json({ error: 'unauthorized' }, { status: 401 });
	}
	const done = await dispatchOutbox(getDb(env.DB));
	return json({
		claimed: done.length,
		rows: done.map((row) => ({
			id: row.id,
			event: row.eventType,
			state: row.outcome.state,
			attempts: row.outcome.attempts,
			code: row.outcome.lastResponseCode,
			error: row.outcome.lastError
		}))
	});
};

export const POST = handle;
