# وصل — delivery operations platform

An Arabic, right-to-left operations console for a courier company: shipments through a 12-stage
state machine, a double-entry ledger with branch cash custody, a courier app, a merchant surface,
public shipment tracking, webhooks and API keys.

The interface is being rebuilt to the approved design on the `rebuild/console-ui` branch. `main`
still carries the earlier build.

**Status: deployed.** Live via Alchemy on Cloudflare:
https://delivery.zeyadsleem1.workers.dev
Demo accounts are in [HANDOVER.md](HANDOVER.md). Gates at deploy: vitest 75/75,
Playwright 59/59, svelte-check 0/0, tsc clean; lint/format are oxlint/oxfmt via Vite+ (`pnpm lint` = `vp check`, `pnpm format` = `vp fmt`; see docs/tooling-vite-plus.md). See HANDOVER.md §٦ for
what was completed and the verdict; remaining known gaps are listed there.

## Stack

| Layer     | Choice                                                                                                                                                                                                                         |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Framework | SvelteKit 3 with Svelte 5 (runes), TypeScript in strict mode                                                                                                                                                                   |
| Styling   | Tailwind 4 plus design tokens; UI SDK + shadcn-svelte (bits-ui only in 5 direct-use files); LayerChart reports, TanStack Virtual audit list, svelte-meta-tags SEO (only `/track` indexable); IBM Plex Sans Arabic, self-hosted |
| Data      | Cloudflare D1 through drizzle-orm; schema in `src/lib/server/db/schema.ts`                                                                                                                                                     |
| Auth      | better-auth (email + password) with a per-request code step, sessions in D1                                                                                                                                                    |
| Runtime   | `@sveltejs/adapter-cloudflare` (Workers), `vite-plugin-pwa` for the courier app                                                                                                                                                |
| API       | Hono under `/v1` (API-key REST, unchanged) + typed oRPC contract (shared Zod, `src/lib/contracts/wasl-api.ts`) mounted inside the same Hono app at `/v1/rpc`; read-only procedures only                                        |
| Tests     | Vitest for units, Playwright for e2e                                                                                                                                                                                           |

## Local setup

Requires Node 22 and pnpm 12 (`pnpm --version`; the lockfile is pnpm 12).

```sh
git clone https://github.com/zeyadsleem/delevery-platform
cd delevery-platform
git checkout rebuild/console-ui
pnpm install
cp .env.example .env
pnpm dev
```

Then open <http://localhost:5173/login>.

`ORIGIN` and `BETTER_AUTH_SECRET` are required. `ORIGIN` must be the exact URL you open the app on
(`http://localhost:5173` for `pnpm dev`), and `BETTER_AUTH_SECRET` must be at least 32 characters.
If either is empty, the app refuses to start and every page answers `500 env_invalid`; that is the
validator in `src/env.ts`, not a bug.

`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_DATABASE_ID` and `CLOUDFLARE_D1_TOKEN` in `.env.example` are
only used by the drizzle-kit commands that talk to a remote D1. Local development does not need them.

### The local database

There is no migration step to run locally. The first request creates the schema:
`src/hooks.server.ts` calls `ensureBootstrapped()` in `src/lib/server/db/bootstrap.ts`.

The demo dataset is opt-in. Put `SEED_DEMO_DATA="true"` in `.env` and the first request also loads it,
which on a clean database produces 32 tables, 216 shipments, 190 journal entries and 5 staff and
merchant accounts, and takes a few seconds. Without the flag the tables are created and stay empty,
which is what a deployment should do. Verified from a clean copy with no `.cloudflare/state`: with
the flag the database ends up with 216 shipments and 5 profiles, without it 0 and 0.

The flag has to be declared in `src/env.ts` to be readable: the Worker binding set only carries what
`cloudflare.config.ts` declares, so a plain `.env` or `.dev.vars` entry does not reach the Worker's
`env` on its own.

The seed defines one demo password for all five accounts (`DEMO_PASSWORD` in
`src/lib/server/db/seed.ts`). Those accounts are demo data. Do not let them reach a public
deployment; see [Deployment prerequisites](#deployment-prerequisites-not-done).

Miniflare keeps the local D1 state under `.cloudflare/state/v3/d1/`. To start from an empty
database again, stop the dev server and delete `.cloudflare/state/`.

### Freshening the demo before a walkthrough

The demo couriers' last positions are stored timestamps, so they age like real ones. Before showing
the map to someone, stop the dev server and run:

```sh
pnpm demo:freshen
```

It re-stamps every demo courier's `last_ping_at` to the offsets the seed writes, and leaves the two
states that are worth seeing alone: CR-07 stays eight hours old and CR-08 stays without a position.
It writes to the local database rather than papering over the age at read time, so the map keeps
telling the truth about how old each signal is.

### A note on the local gate

Lint/format run through Vite+ (`vp check` = oxfmt check + oxlint, type-aware). The old
eslint/prettier setup was removed on 2026-12-21; oxlint has no eslint-plugin-svelte equivalent
yet, so Svelte-specific rules are covered only by svelte-check — gaps are documented in
docs/tooling-vite-plus.md.

Note that `drizzle.local.config.ts` points at `./.cloudflare/local-dev.sqlite`, which is **not**
the file the dev server uses. `pnpm db:push` therefore does not modify the database your dev server
is reading. Treat the dev server's own bootstrap as the source of the local schema.

## Commands

Verified on `rebuild/console-ui` at commit `d759877`, Node 22.24.0, pnpm 12.30.1:

| Command                          | Result                                                                                                              |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile` | passes                                                                                                              |
| `pnpm run check`                 | passes, 0 errors, 0 warnings                                                                                        |
| `pnpm run test:unit -- --run`    | passes, 19 tests in 4 files                                                                                         |
| `pnpm run build`                 | passes with `ORIGIN` and `BETTER_AUTH_SECRET` set; fails `env_invalid` without them                                 |
| `pnpm format` (`vp fmt`)         | oxfmt, tabs/singleQuote/printWidth 100, Svelte + Tailwind class sort                                                |
| `pnpm run lint`                  | `vp check`: oxfmt check + oxlint (type-aware), 0 warnings/errors                                                    |
| `pnpm test:e2e`                  | not verified here; needs Google Chrome (Playwright is configured with `channel: 'chrome'`) and a running dev server |

`pnpm run build` writes a Worker to `.svelte-kit/cloudflare/`.

## CI

`.github/workflows/ci.yml` runs on every push, every pull request, and on demand. It installs with
`--frozen-lockfile`, then runs `check`, `test:unit -- --run` and `build`. Permissions are
`contents: read` and the checkout does not persist credentials. It deploys nothing and uses no
repository secrets: `ORIGIN` and `BETTER_AUTH_SECRET` are inline placeholders that exist only so the
build-time validator passes.

CI does not run the Playwright suite. Those tests drive a real Chrome channel against a dev server
and the auth flow depends on the seeded database; wiring them into CI needs a stable local database
and Chrome provisioning first.

## Deployment prerequisites (not done)

Nothing in this repository deploys today. Before it can run on Cloudflare:

- **Create the D1 database and name it.** `cloudflare.config.ts` binds `DB: bindings.d1()` with no
  database name, so the generated `.svelte-kit/cloudflare/wrangler.json` carries a binding with no
  `database_id`. Create the database and wire its id before deploying.
- **Set the real `ORIGIN`** to the public HTTPS URL. Tracking links, the waybill QR code and
  better-auth's callbacks all read it.
- **Set a real `BETTER_AUTH_SECRET`**, 32+ random characters, as a Worker secret rather than in
  the repository.
- **Decide how the schema reaches production.** Today it is created by runtime DDL behind
  `SCHEMA_VERSION` in `src/lib/server/db/bootstrap.ts`, and there is no `drizzle/` migration
  directory, so `pnpm db:migrate` has nothing to apply. Any schema change means bumping that
  constant, and existing databases will not receive new columns.
- **Keep `SEED_DEMO_DATA` unset in production.** The demo dataset, including the five demo accounts
  with one shared password, is now written only when that variable is exactly `true`
  (`src/lib/domain/bootstrap.ts`). DDL still runs automatically, so a fresh deployment creates an
  empty schema and no logins. Note the other half of the problem: there is no operator path to
  create the first real staff account yet, so an empty production database is safe but not usable
  until that exists.
- **Add a deploy step.** There is no `deploy` script in `package.json` and no CI deploy job.

## Known gaps

These are read from the code at `d759877`, not guesses:

- **Messaging and webhooks are simulated.** SMS and WhatsApp are marked sent by a local simulator
  (`src/lib/server/services/notifications.ts`) and webhook deliveries are recorded without any
  network call (`simulateEndpoint` in `src/lib/server/services/webhooks.ts`). Nothing leaves the
  process. The retry timestamps are written but no worker reads them, and there is no cron trigger.
- **No rate limiting** on `/v1` or on public tracking. `/v1/public/track/:code` accepts the
  sequential shipment code as well as the random token.
- **No shift model.** The approved header carries a shift («الوردية ب · 22:00–14:00») and the
  treasury screen closes a shift with its differences, but the app has no shift table and no shift
  on a session: the header has a person and a clock and nothing between them. A shift label has not
  been faked onto it. The map's demo script re-stamps courier pings only, because that is the only
  time-based demo state the app actually stores.
- **Shipments are not plotted on the map.** The approved map draws shipments; a shipment in this
  schema carries an area, not a coordinate, so a dot for it would be a district centroid presented
  as a position. The map plots couriers, which do carry coordinates.
- **A settlement cannot be negative.** If a merchant's fees exceed their collections they owe the
  platform money, and `generateSettlement` refuses the period with «صافي التسوية سالب — الرسوم تتجاوز
  التحصيل» instead of producing a negative net. That refusal is the honest behaviour while the case
  is unbuilt; a settlement screen that can express a debit balance is the missing piece, not a seed
  value. The demo data is shaped so every seeded merchant is payable, which is why the refusal is
  not seen on a fresh database.
- **No correction flow for a posted entry.** A wrong posting is meant to be reversed by a reversal
  entry, and the document index is shaped so a reversal can sit beside the original, but nothing
  builds one yet.
- **No password change or reset flow.** "Forgot password" on the login page is a mailto link.
- **No migrations, no backups, no observability** beyond `console.error`, and no licence file (see
  below).
- **Money paths are not transactional.** Journal entries are numbered from `count(*) + 1` and the
  header and lines are inserted separately, so concurrent writes can collide or leave an unbalanced
  header. See `postJournal` in `src/lib/server/services/ledger.ts`.

## State of the rebuild

Rebuilt against the approved design on `rebuild/console-ui`: the app shell (rail, topbar, status
bar, light and dark), the dispatch board, the shipment detail page with real transition actions, and
the printable A4 waybill with QR. The shared console classes mean every other route already sits
inside the new shell. Type-check, unit tests and the production build pass at the head of that
branch.

Not yet rebuilt to the reference layouts: the operations dashboard, money and reports, branch,
linehaul, merchant surface, courier app, notifications, webhooks, API keys, audit, settlements and
tariffs. `PLAN.md` holds the ordering and the remaining steps.

## Design pack

`designs/` holds the static design pack (fifteen screens plus `assets/app.css`), `screens/` holds
one PNG per screen, and `DESIGN.md` documents the tokens, the component provenance and the RTL
rules. The pack is a reference: it is not built or served by the app.

## Licence

No licence has been chosen and there is no `LICENSE` file. Until one is added, treat the code as
all rights reserved.
