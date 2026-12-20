import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getEnv } from '#lib/server/cf-env.ts';
import { getDb } from '#lib/server/db/index.ts';
import { webhookEndpoints } from '#lib/server/db/schema.ts';
import { signWebhook } from '#lib/server/services/webhook-send.ts';

/**
 * A real receiver, on this machine, for the seeded test endpoints.
 *
 * It answers 200 for `/ok` and 500 for `/fail`, and it verifies the signature before answering:
 * the request carries `x-wasl-timestamp` and `x-wasl-signature`, and the signature has to match
 * HMAC(secret, timestamp + "." + body) for one of the endpoints whose URL points here. A request
 * that does not verify is refused with 401, which is how the signature stops being decorative.
 */
const handle: RequestHandler = async ({ request, params }) => {
	const mode = params.mode;
	if (mode !== 'ok' && mode !== 'fail') {
		return json({ error: 'unknown echo mode' }, { status: 404 });
	}
	const body = await request.text();
	const timestamp =
		request.headers.get('x-wasl-timestamp') ?? request.headers.get('x-nour-timestamp') ?? '';
	const signature =
		request.headers.get('x-wasl-signature') ?? request.headers.get('x-nour-signature') ?? '';
	if (!timestamp || !signature) {
		return json({ error: 'missing signature headers' }, { status: 401 });
	}

	const db = getDb(getEnv().DB);
	const endpoints = await db.select().from(webhookEndpoints);
	const here = endpoints.filter((ep) => ep.url.endsWith(`/api/webhooks/echo/${mode}`));
	let verified = false;
	for (const endpoint of here) {
		if ((await signWebhook(endpoint.secret, timestamp, body)) === signature) verified = true;
	}
	if (!verified) {
		return json({ error: 'signature does not match any endpoint pointed here' }, { status: 401 });
	}

	if (mode === 'fail') {
		return json({ error: 'this endpoint fails on purpose' }, { status: 500 });
	}
	return json({ received: true, timestamp, bytes: body.length });
};

export const POST = handle;
