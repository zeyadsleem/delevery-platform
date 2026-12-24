import { sequence, type Handle } from '@sveltejs/kit/hooks';
import { redirect } from '@sveltejs/kit';
import { building } from '$app/env';
import { env } from 'cloudflare:workers';
import { eq } from 'drizzle-orm';
import { svelteKitHandler } from 'better-auth/svelte-kit';
import { createAuth } from '#lib/server/auth.ts';
import { getEnv, registerEnv } from '#lib/server/cf-env.ts';
import { shouldSeedDemoData } from '#lib/domain/bootstrap.ts';
import { ensureBootstrapped } from '#lib/server/db/bootstrap.ts';
import { getDb } from '#lib/server/db/index.ts';
import { profiles } from '#lib/server/db/schema.ts';
import { sessionOtpVerified } from '#lib/server/services/login-guard.ts';
import { roleHome } from '#lib/server/domain/roles.ts';

// SvelteKit 3 + adapter-cloudflare 10: bindings come from
// `cloudflare:workers` (stubbed by the adapter in `vite dev`, real in
// workerd). This is the only module that imports it — Alchemy's route
// analysis loads route/lib modules in plain Node, where the `cloudflare:`
// scheme is unsupported. Register the bindings once so the rest of the
// server code can read them via getEnv() (src/lib/server/cf-env.ts).
registerEnv(env);

const STAFF_ROLES = new Set(['admin', 'dispatcher', 'branch']);

const handleBetterAuth: Handle = async ({ event, resolve }) => {
	if (building) return resolve(event);

	// The better-auth HTTP API is not a public surface: nothing in the client
	// calls /api/auth/* (sign-in happens server-side in the login action,
	// sign-out in /logout). Left open, POST /api/auth/sign-in/email would mint
	// a session from the password alone and skip the OTP challenge entirely,
	// and /api/auth/sign-up/email would let anyone create accounts. 404 the
	// whole subtree; auth.ts also disables those paths as a second lock.
	if (event.url.pathname.startsWith('/api/auth')) {
		return new Response(JSON.stringify({ error: 'not_found' }), {
			status: 404,
			headers: { 'content-type': 'application/json' }
		});
	}

	// Demo seeding is opt-in: an empty database must not publish the demo accounts.
	// Read via getEnv(): $app/env/private consts capture `undefined` in a
	// deployed worker (the entry imports hooks before set_env(env) runs).
	const vars = getEnv();
	await ensureBootstrapped(env.DB, {
		seedDemoData: shouldSeedDemoData(vars.SEED_DEMO_DATA),
		origin: vars.ORIGIN
	});

	event.locals.auth = createAuth();

	const { auth } = event.locals;
	const session = await auth.api.getSession({ headers: event.request.headers });

	if (session) {
		const db = getDb(env.DB);
		// Fail closed: a password-step session is not authenticated until a verified OTP
		// challenge bound to this exact auth session exists server-side. Deleting the
		// challenge cookie, letting it expire, or a DB error here must never promote the
		// session — locals simply stay empty and route protection below redirects.
		let otpVerified = false;
		try {
			otpVerified = await sessionOtpVerified(db, session.session.id);
		} catch (error) {
			console.error('hooks: OTP session check failed, denying session', error);
			otpVerified = false;
		}
		if (otpVerified) {
			event.locals.session = session.session;
			event.locals.user = session.user;
			const [profile] = await db
				.select()
				.from(profiles)
				.where(eq(profiles.userId, session.user.id))
				.limit(1);
			if (profile?.isActive) {
				event.locals.profile = profile;
			}
		}
	}

	const { pathname } = event.url;
	const isApi = pathname.startsWith('/api/auth') || pathname.startsWith('/v1');
	const isPublic =
		pathname === '/login' || pathname.startsWith('/t/') || pathname.startsWith('/track');

	if (!isApi && !isPublic && pathname !== '/') {
		const profile = event.locals.profile;
		if (!profile) {
			if (
				pathname.startsWith('/admin') ||
				pathname.startsWith('/merchant') ||
				pathname.startsWith('/courier') ||
				pathname.startsWith('/shipment') ||
				pathname.startsWith('/settlement')
			) {
				redirect(303, `/login?next=${encodeURIComponent(pathname + event.url.search)}`);
			}
		} else {
			const home = roleHome(profile.role);
			if (pathname.startsWith('/admin') && !STAFF_ROLES.has(profile.role)) redirect(303, home);
			if (pathname.startsWith('/merchant') && profile.role !== 'merchant') redirect(303, home);
			if (pathname.startsWith('/courier') && profile.role !== 'courier') redirect(303, home);
			if (pathname.startsWith('/shipment') && !STAFF_ROLES.has(profile.role)) redirect(303, home);
			if (
				pathname.startsWith('/settlement') &&
				profile.role !== 'merchant' &&
				!STAFF_ROLES.has(profile.role)
			) {
				redirect(303, home);
			}
		}
	}

	if (pathname === '/login' && event.locals.profile) {
		redirect(303, roleHome(event.locals.profile.role));
	}

	return svelteKitHandler({ event, resolve, auth, building });
};

// Security headers on every response (pages, API, redirects via setHeaders).
// CSP is enforcing (2026-12-22): an audit found no cross-origin subresources
// at all — fonts are local Fontsource, every fetch is same-origin (/api/pulse,
// /v1/...), there are no map tiles/iframes/websockets in src — so connect-src
// and img-src no longer need https:/wss:. 'unsafe-inline' stays for scripts
// (SvelteKit hydration + the pre-paint theme script) and styles (inline style
// attributes); dropping it needs SvelteKit nonce mode, a separate change.
const CONTENT_SECURITY_POLICY = [
	"default-src 'self'",
	"script-src 'self' 'unsafe-inline'",
	"style-src 'self' 'unsafe-inline'",
	"img-src 'self' data: blob:",
	"font-src 'self' data:",
	"connect-src 'self'",
	"worker-src 'self' blob:",
	"manifest-src 'self'",
	"media-src 'self' blob:",
	"frame-src 'none'",
	"frame-ancestors 'none'",
	"base-uri 'self'",
	"form-action 'self'",
	"object-src 'none'"
].join('; ');

const SECURITY_HEADERS: Record<string, string> = {
	'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
	'X-Content-Type-Options': 'nosniff',
	'X-Frame-Options': 'DENY',
	'Referrer-Policy': 'strict-origin-when-cross-origin',
	// Courier screens use geolocation (and camera for QR handover); everything
	// else stays off.
	'Permissions-Policy': 'camera=(self), geolocation=(self), microphone=(), payment=()',
	'Cross-Origin-Opener-Policy': 'same-origin',
	// credentialless (not require-corp): no cross-origin subresources exist to
	// break, and any future no-cors embed still loads without credentials.
	'Cross-Origin-Embedder-Policy': 'credentialless',
	'Cross-Origin-Resource-Policy': 'same-origin',
	'X-Permitted-Cross-Domain-Policies': 'none',
	'Content-Security-Policy': CONTENT_SECURITY_POLICY
};

const handleSecurityHeaders: Handle = async ({ event, resolve }) => {
	// setHeaders also covers responses the auth handle short-circuits with a
	// thrown redirect; the post-resolve pass covers API/PWA responses.
	event.setHeaders(SECURITY_HEADERS);
	// SEO: وصل is a login app; only /track is indexable. The header mirrors
	// the MetaTags robots prop (layout) and also covers API/redirect
	// responses that carry no HTML head.
	const indexable = event.url.pathname === '/track';
	if (!indexable) event.setHeaders({ 'X-Robots-Tag': 'noindex, nofollow' });
	const response = await resolve(event);
	for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
		if (!response.headers.has(name)) response.headers.set(name, value);
	}
	if (!indexable && !response.headers.has('X-Robots-Tag')) {
		response.headers.set('X-Robots-Tag', 'noindex, nofollow');
	}
	return response;
};

export const handle: Handle = sequence(handleSecurityHeaders, handleBetterAuth);
