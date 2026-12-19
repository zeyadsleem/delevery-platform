import { getEnv } from '#lib/server/cf-env.ts';
import { betterAuth } from 'better-auth/minimal';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { getRequestEvent } from '$app/server';
import { getDb } from '#lib/server/db/index.ts';

// Read ORIGIN/secret lazily via getEnv(), not $app/env/private: the worker
// entry imports this module before SvelteKit's set_env(env) runs, so the
// $app/env/private consts capture `undefined` in a deployed worker.
export const createAuth = (d1: D1Database = getEnv().DB) => {
	const env = getEnv();
	return betterAuth({
		baseURL: env.ORIGIN,
		secret: env.BETTER_AUTH_SECRET,
		emailAndPassword: { enabled: true },
		plugins: [
			sveltekitCookies(getRequestEvent) // make sure this is the last plugin in the array
		],
		database: drizzleAdapter(getDb(d1), { provider: 'sqlite' })
	});
};

/**
 * DO NOT USE!
 *
 * This instance is used by the `auth` CLI for schema generation ONLY.
 * To access `auth` at runtime, use `event.locals.auth`.
 */
export const auth = createAuth(null!);
