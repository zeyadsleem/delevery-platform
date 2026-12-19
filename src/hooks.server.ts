import type { Handle } from '@sveltejs/kit/hooks';
import { redirect } from '@sveltejs/kit';
import { building } from '$app/env';
import { env } from 'cloudflare:workers';
import { ORIGIN, SEED_DEMO_DATA } from '$app/env/private';
import { eq } from 'drizzle-orm';
import { svelteKitHandler } from 'better-auth/svelte-kit';
import { createAuth } from '#lib/server/auth.ts';
import { ensureBootstrapped } from '#lib/server/db/bootstrap.ts';
import { getDb } from '#lib/server/db/index.ts';
import { loginChallenges, profiles } from '#lib/server/db/schema.ts';
import { roleHome } from '#lib/server/domain/roles.ts';

const STAFF_ROLES = new Set(['admin', 'dispatcher', 'branch']);

const handleBetterAuth: Handle = async ({ event, resolve }) => {
	if (building) return resolve(event);

	// Demo seeding is opt-in: an empty database must not publish the demo accounts.
	// Read through src/env.ts: the worker binding set only carries what
	// cloudflare.config.ts declares, so a plain .env entry never reaches `env` here.
	await ensureBootstrapped(env.DB, { seedDemoData: SEED_DEMO_DATA, origin: ORIGIN });

	event.locals.auth = createAuth();

	const { auth } = event.locals;
	const session = await auth.api.getSession({ headers: event.request.headers });

	if (session) {
		const db = getDb(env.DB);

		// A session created at the password step is not usable until the code step completes it.
		const pendingId = event.cookies.get('login_challenge');
		try {
			if (pendingId) {
				const [pending] = await db
					.select({
						verifiedAt: loginChallenges.verifiedAt,
						expiresAt: loginChallenges.expiresAt
					})
					.from(loginChallenges)
					.where(eq(loginChallenges.sessionId, pendingId))
					.limit(1);
				if (pending && !pending.verifiedAt && pending.expiresAt > Date.now()) {
					return resolve(event);
				}
			}
		} catch (error) {
			console.error('hooks: pending-challenge check failed', error);
		}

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

export const handle: Handle = handleBetterAuth;
