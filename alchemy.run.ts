import * as Alchemy from 'alchemy';
import * as Cloudflare from '@alchemy.run/cloudflare';
import * as Effect from 'effect/Effect';
import * as Config from 'effect/Config';

/**
 * Delevery Platform infrastructure as code (Alchemy v2, exact-pinned beta —
 * same proven setup as Mawid).
 *
 * Provisions on Cloudflare's free tier:
 * - a D1 database (no `migrations` option: the app bootstrap in
 *   src/lib/server/db/bootstrap.ts applies the DDL and, when SEED_DEMO_DATA
 *   is "true", seeds the demo dataset on first request against a fresh D1)
 * - the SvelteKit app as a Worker (static assets + SSR) with bindings:
 *   DB (D1), ORIGIN / SEED_DEMO_DATA (plain),
 *   BETTER_AUTH_SECRET / WEBHOOK_DISPATCH_TOKEN (secrets)
 *
 * Usage (values come from .env, which stays git-excluded):
 *   ALCHEMY_DEPLOY=1 CI=true alchemy deploy --stage prod
 *   ALCHEMY_DEPLOY=1 CI=true alchemy destroy --stage prod
 *
 * ALCHEMY_DEPLOY=1 makes vite.config.ts skip adapter-cloudflare and
 * externalize `cloudflare:workers` (see the comments there). ORIGIN must be
 * the deployed workers.dev URL before the final deploy — Better Auth uses it
 * as baseURL.
 */
export const Database = Cloudflare.D1.Database('Database', {});

export const Site = Cloudflare.Website.SvelteKit('Site', {
	name: 'delivery',
	env: {
		DB: Database,
		ORIGIN: Config.String('ORIGIN'),
		BETTER_AUTH_SECRET: Config.Redacted('BETTER_AUTH_SECRET'),
		// Bearer token the /api/webhooks/dispatch route requires; unset means
		// the route refuses (503) rather than running open, so it is required.
		WEBHOOK_DISPATCH_TOKEN: Config.Redacted('WEBHOOK_DISPATCH_TOKEN'),
		// 'true' seeds the demo dataset (216 shipments + demo accounts) into an
		// empty database on first request (portfolio demo). The seed creates
		// known logins with one shared password — set SEED_DEMO_DATA=false for
		// a real production workspace.
		SEED_DEMO_DATA: Config.String('SEED_DEMO_DATA').pipe(Config.withDefault('true'))
	}
});

export default Alchemy.Stack(
	'DeleveryPlatform',
	// Local state: Cloudflare.state() needs a Secrets Store permission on the
	// deploy token; local state keeps deploys working with a Workers+D1 token.
	{ providers: Cloudflare.providers(), state: Alchemy.localState() },
	Effect.gen(function* () {
		const site = yield* Site;
		const database = yield* Database;
		return { url: site.url, databaseId: database.databaseId };
	})
);
