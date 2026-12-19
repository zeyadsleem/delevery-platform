import type { RequestHandler } from './$types';
import { getEnv } from '#lib/server/cf-env.ts';
import { createApiApp } from '#lib/server/api/app.ts';
import { getDb } from '#lib/server/db/index.ts';

const handle: RequestHandler = async ({ request }) => {
	const app = createApiApp(getDb(getEnv().DB));
	return app.fetch(request);
};

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
export const OPTIONS = handle;
