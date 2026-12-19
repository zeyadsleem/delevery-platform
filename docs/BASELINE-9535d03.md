# Baseline: old `9535d03` vs new head `2d1042d` + gates

Run 2026-12-19 (Africa/Cairo) following HANDOVER.md §5 order: old first, then new,
then gates, then manual money-path probes. No app code/design was changed; this
file is the only intended change. Exact numbers below are what actually ran.

## Environment / setup notes (deviations, all test-env only)

- Node v24.22.1, npm 10.9.4. `pnpm` was not on PATH; installed pnpm **10.34.10**
  under `/tmp/pnpm-global` (`npm i -g --prefix /tmp/pnpm-global pnpm@10`).
- README says "pnpm 12, lockfile is pnpm 12", but both lockfiles (old and new)
  are `lockfileVersion: '9.0'`. pnpm 10 installed both with
  `pnpm install --frozen-lockfile` and **did not mutate either lockfile**
  (`git status` clean after each install; no checkout of the lockfile needed).
- `/tmp` is a 512 MB tmpfs (476 MB free), too small for a worktree +
  `node_modules`, so the old worktree went to
  `~/workspace/projects/delevery-old-baseline` (detached `9535d03`) instead of
  `/tmp/delevery-old`. pnpm store: `~/workspace/.pnpm-store`.
- Playwright `channel: 'chrome'` requires `/opt/google/chrome/chrome`; no system
  Chrome and no `~/.cache/ms-playwright`. Symlinked `/opt/google/chrome` →
  existing `~/workspace/.cache/chrome-linux64` (Google Chrome for Testing
  159.0.8154.112). No config change.
- Both dev servers print, on every start:
  `Missing required secrets: ORIGIN, BETTER_AUTH_SECRET` even though `.env`
  defines both (the Cloudflare plugin reads process env). Login/auth still
  worked in both versions; noted as an observation, not a functional failure
  in dev.
- Old `.env`: `ORIGIN=http://localhost:5174`, generated 64-hex secret,
  `SEED_DEMO_DATA=true` (old code has no such flag — seed runs unconditionally
  on an empty DB; harmless). New `.env`: `ORIGIN=http://localhost:5173`,
  generated secret, `SEED_DEMO_DATA="true"`,
  `WEBHOOK_DISPATCH_TOKEN="dev-dispatch-token"`. Secrets are not recorded here.

## 1. Old baseline — `9535d03` (port 5174)

Install: frozen lockfile, 77.3 s, clean. First `GET /login` **200 in 73.6 s**
(seed on first request: `[seed] inserting 1250 shipment events`).
Seeded DB: **216 shipments, 5 users/profiles, 12 areas, 8 couriers, 4 merchants**.
Status distribution: delivered 140, out_for_delivery 18, at_branch 8,
in_transit 8, returned 8, failed_delivery 7, arrived_branch 6, registered 5,
cancelled 4, out_for_return 4, picked_up 4, returned_to_branch 4.

Demo accounts (from old `seed.ts`): `zeyad@` (admin), `dispatcher@`,
`mariam@` (branch), `ahmed@` (courier `cr_ahmed`), `rahma@` (merchant
`m_rahma`), all `@alnour.iq`, one shared demo password, then a 30 s dev OTP
returned in the action response (`devCode`).

Probed with a Python HTTP script (cookie jar, form actions, no browser):

- **Login flow works** for dispatcher/merchant/courier:
  `POST /login?/credentials` 200 with OTP in response →
  `POST /login?/verify` 200, sets `better-auth.session_token`; subsequent
  authenticated GETs succeed.
- **Routes, unauthenticated:** `/` 307→`/admin`; `/login` 200; `/track` 200;
  `/v1/health` 200; all 18 protected routes (`/admin` + 12 admin subroutes,
  `/merchant`, `/merchant/quote`, `/merchant/rates`, `/courier`)
  303→`/login?next=…`.
- **Routes, as dispatcher:** all 13 admin screens 200 (dispatch, live, money,
  reports, settlements, branch, linehaul, tariffs, notifications, webhooks,
  api-keys, audit, search); `/` 307→`/admin`; `/login` 303→`/admin`;
  `/merchant*` and `/courier` 303→`/admin` (role guard); `/track` 200;
  `/v1/health` 200.
- **Detail/export:** `/shipment/BGD-000309` 200, `/t/<token>` 200,
  `/track?code=BGD-000309` 200, `/settlement/stl_0001` 200
  (STL-000001), `/admin/export` 200 (9,888 B), `/admin/money/export` 200
  (9,888 B), `/admin/audit/export` 200 (6,554 B). **Reports page
  `/admin/reports` 200.**
- **Create shipment** (merchant `rahma@`, `POST /merchant?/createShipment`,
  COD 25,000, 800 g): 200, created **`BGD-000317`** (216 shipments before).
- **Delivery transition** (courier `ahmed@`, `POST /courier?/deliver` on
  `sh_0141`/`BGD-000241`, `out_for_delivery`, COD 170,000): 200; DB status
  `delivered`. Second deliver of the same shipment: **409
  `invalid_transition`** with Arabic message naming from/to `delivered`.

Old verdict: login, every screen, create, deliver, double-deliver guard,
reports, exports, public tracking all actually worked.

## 2. New head — `2d1042d` (port 5173)

Fresh `.env`, `pnpm install --frozen-lockfile` 39.8 s, clean. Dev once to
seed (`[seed] inserting 1228 shipment events`), stopped, `pnpm demo:freshen`
(re-stamped CR-01…CR-15, CR-08 "no position"), dev again. First boot from a
fresh checkout worked first time (HANDOVER §5.2 satisfied).

Seeded DB: **216 shipments, 5 users, 12 areas, 15 couriers (was 8),
4 merchants**; shipment status distribution **identical to old**, count for
count. Shipment codes now `EG-…` (was `BGD-…`); same seed row `sh_0141` is
`EG-000241` with COD **2,900** (was 170,000 — currency/scale change, EGP).

Same probe script, same checks:

- **Login:** identical flow, works for dispatcher/merchant/courier.
- **Routes:** every old route returns the **same status/redirect** as old,
  unauthenticated and as dispatcher. New routes also work:
  `/admin/shipments` 200, `/admin/shipments/new` 200 (both 303→login when
  unauthenticated). Page titles changed on some screens (e.g. `/admin` now
  «اليوم في الشبكة», was «الفلوس والقيود»; `/admin/settlements` now
  «إقفال الورديات والتسويات») — content/design change, not a break.
- **Detail/export:** `/shipment/EG-000310` 200, `/t/<token>` 200,
  `/track?code=EG-000310` 200, `/settlement/stl_0001` 200,
  `/admin/export` 200 (12,328 B), `/admin/money/export` 200 (12,328 B),
  `/admin/audit/export` 200 (5,661 B). **`/admin/reports` 200.**
- **Create shipment** (same payload): 200, created **`EG-000317`**.
- **Delivery** (`sh_0141`/`EG-000241`): 200 → DB `delivered`; repeat deliver
  **409 `invalid_transition`**, same message shape.

### Old vs new comparison

| Check | Old `9535d03` | New `2d1042d` | Regression? |
|---|---|---|---|
| Fresh install (frozen) | 77.3 s, clean | 39.8 s, clean | No |
| Seed on first request | 216 shipments, 1,250 events, 8 couriers | 216 shipments, 1,228 events, 15 couriers | No (intended data change) |
| Login + dev OTP (3 roles) | Works | Works, same flow | No |
| 22 probed routes unauth | 307/200/303 as listed | Identical statuses | No |
| 13 admin screens as dispatcher | All 200 | All 200 (+2 new screens 200) | No |
| Role guards (dispatcher→merchant/courier) | 303→`/admin` | 303→`/admin` | No |
| Shipment/settlement detail, tracking token | 200 | 200 | No |
| Reports page | 200 | 200 | No |
| Exports (admin/money/audit) | 200/200/200 | 200/200/200 | No |
| Create shipment (merchant) | 200 `BGD-000317` | 200 `EG-000317` | No |
| Deliver (courier) | 200 → `delivered` | 200 → `delivered` | No |
| Double-deliver | 409 `invalid_transition` | 409 `invalid_transition` | No |

**No old-works/new-broken regressions found in the probed surface.** The
defects below are in new-only surface or gates, not regressions of old
behaviour.

## 3. Gates on current head

| Gate | Command | Result |
|---|---|---|
| Unit | `pnpm exec vitest run` | **PASS 33/33 tests, 8/8 files** (4.60 s) — matches HANDOVER |
| Svelte check | `pnpm check` | **PASS 0 errors, 0 warnings** |
| TypeScript | `pnpm exec tsc --noEmit` | **PASS, clean** |
| ESLint full tree | `pnpm exec eslint .` | **FAIL — 4 errors, 0 warnings** (76 s, no OOM on this machine) |
| Playwright e2e, single run | `pnpm exec playwright test` | **FAIL — 53 passed, 1 failed** (54 incl. setup, 17 files, 5.1 min, one process) |

ESLint exact failures (all `@typescript-eslint/no-unused-vars`):

- `src/lib/server/services/shipments.ts:19:2` — `'postJournal' is defined but never used`
- `src/routes/login/+page.server.ts:11:2` — `'couriers' is defined but never used`
- `src/routes/login/+page.server.ts:15:2` — `'shipments' is defined but never used`
- `src/routes/login/+page.server.ts:18:10` — `'startOfBaghdadDay' is defined but never used`

So HANDOVER's unproven item is now proven in the other direction: full-tree
eslint **does run** here, and it is **red**. (The login-page unused imports
also explain the old login stats query disappearing without its imports.)

Playwright exact failure (deterministic — reproduced alone afterwards:
setup passed, this test failed again with identical numbers):

- `e2e/console-create.e2e.ts:12` "the fee shown on the create form is the fee
  the shipment is charged": **form showed 45, shipment charged 85**
  (`Expected: 45, Received: 85`). DB row for the created shipment
  (`EG-000326`, `m_zainab`, `ar_mns`, COD 4,000, 1,000 g):
  `delivery_fee=45, cod_fee=40, total_fee=85`. The quote panel total appears
  to omit the COD fee. This is exactly HANDOVER §5.5's defect class: a screen
  stating a number the data does not support. HANDOVER's claim of 53/53 e2e
  does **not** hold on this head/DB: 52 chromium + setup passed, 1 failed.

Note: the e2e run regenerated tracked `screens/*.png` (44 files); they were
restored with `git checkout -- screens/` and 3 new untracked screenshots
removed, so this doc is the only change.

## 4. Manual money-path probes (new head, post-e2e DB, real HTTP, parallel)

Two independent logged-in sessions per probe, fired simultaneously
(thread barrier), against the running dev server:

1. **Concurrent deliveries, same shipment** (`EG-000242`, COD 1,400):
   statuses **[200, 409]**; DB `delivered`, exactly **1** `delivered` event.
   Guard holds.
2. **Concurrent remittances** (courier handover, custody balance
   account 1020/`cr_ahmed` = **6,400** at probe time; both POST amount 6,400):
   statuses **[200, 422]** — winner `JE-000198`, loser
   `insufficient_custody` («المبلغ أكبر من العهدة الحالية (0 ج.م)»).
   Balance after: **0**. Guard holds, loser writes nothing.
3. **Concurrent settlement generation** (same merchant `m_rahma`, 90 days,
   two dispatcher sessions): statuses **[200, 400]** — winner created
   `STL-000003` (24 shipments, net 53,665); settlements count 2→3 (no
   double-create, no double-payable). **But** the loser is a generic 400
   «حدث خطأ غير متوقع» caused by an unhandled
   `UNIQUE constraint failed: settlements.code` at
   `services/settlements.ts:250` (server log). Settlement code allocation is
   apparently not in-statement like entry numbers/audit codes, so the race
   surfaces as a 400 instead of a clean conflict/retry. Money-safe,
   UX/log-noise defect.
4. **Reversing a reversal:** not reachable over HTTP — `postReversal` exists
   only in `src/lib/server/domain/guarded-posts.ts` + `reversal.spec.ts`
   (3 unit tests, all passing, incl. "refuses to reverse a reversal" and
   "only one of two concurrent reversals lands"). No route/action exposes it
   (grep of `src/routes` + API: no matches), consistent with HANDOVER §2
   "reversal has no screen". DB has `journal_entries.reverses_entry_id`;
   0 reversal rows exist. So this probe is unit-test-only today.

## 5. Defects list (for coordinator; none fixed here, per task)

1. **E2E red / quote-vs-charged fee mismatch** — create form shows 45,
   charges 85 (COD fee 40 omitted from shown total). Deterministic.
   `e2e/console-create.e2e.ts:12`.
2. **ESLint full tree red** — 4 unused-var errors listed above.
3. **Concurrent settlement generate** — loser gets generic 400 from
   `UNIQUE constraint failed: settlements.code`
   (`services/settlements.ts:250`); no double settlement created.
4. Observation: dev server warns `Missing required secrets: ORIGIN,
   BETTER_AUTH_SECRET` despite `.env` (both versions); README's "pnpm 12
   lockfile" claim vs actual `lockfileVersion: '9.0'`.

## Verdict

Old baseline fully worked; new head preserves every probed old behaviour
(no regressions in routes/login/create/deliver/reports/exports) and adds
working shipments screens. But "green" as HANDOVER defines it does **not**
hold on `2d1042d`: vitest 33/33 ✓, `pnpm check` 0/0 ✓, `tsc` clean ✓,
eslint ✗ (4 errors), Playwright single-run 53 passed / 1 failed ✗.
Money guards for concurrent delivery and remittance hold exactly as
designed; concurrent settlement generation is money-safe but errors ugly.
