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
	// Secure cookies whenever the deployment origin is https (production);
	// plain-http local dev keeps working. Flags are explicit rather than
	// inherited defaults so a better-auth upgrade cannot silently relax them.
	const secureCookies = env.ORIGIN?.startsWith('https://') ?? false;
	return betterAuth({
		baseURL: env.ORIGIN,
		secret: env.BETTER_AUTH_SECRET,
		// Accounts are provisioned by staff, never self-service. Sign-in only
		// happens server-side inside the login action (password + OTP); the
		// HTTP endpoints are disabled here and 404ed in hooks.server.ts, so
		// the password alone can never mint a session.
		emailAndPassword: { enabled: true, disableSignUp: true },
		disabledPaths: [
			'/sign-in/email',
			'/sign-up/email',
			'/forget-password',
			'/reset-password',
			'/send-verification-email',
			'/verify-email',
			'/change-password',
			'/change-email',
			'/update-user',
			'/delete-user'
		],
		// Defense in depth if a path is ever re-enabled: better-auth's limiter
		// is production-only by default and generous; pin it on and tight.
		rateLimit: {
			enabled: true,
			window: 60,
			max: 30,
			customRules: {
				'/sign-in/email': { window: 60, max: 5 },
				'/sign-up/email': { window: 60, max: 5 }
			}
		},
		advanced: {
			useSecureCookies: secureCookies,
			defaultCookieAttributes: {
				httpOnly: true,
				sameSite: 'lax',
				secure: secureCookies,
				path: '/'
			}
		},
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
