# Tooling: Vite+ (vp), hooks, CI, Renovate, bundle budget

Adopted 2026-12-20 (stack upgrade plan). Design and money code untouched.

## Vite+ 1.11.1

- `vite-plus` is exact-pinned in devDependencies. Scripts run through `vp`:
  `pnpm dev` (`vp dev`), `pnpm build` (`vp build`), `pnpm preview`,
  `pnpm test:unit` (`vp test`), `pnpm lint` (`vp check`), `pnpm format` (`vp fmt`).
- `vite.config.ts` imports `defineConfig` from `vite-plus` and carries the
  `lint` (oxlint), `fmt` (oxfmt) and `staged` blocks.
- pnpm overrides in `pnpm-workspace.yaml` alias every `vite` peer to
  `@voidzero-dev/vite-plus-core@8.4.4001` (encodes Vite 8.4.4) and pin
  `vitest` to the bundled 5.1.2, so SvelteKit/Alchemy/plugins and `vp` share
  one copy. **Bump the three pins together** (`vite-plus`, core alias,
  vitest) — Renovate groups them; check `vp toolchain` after upgrading.
- Alchemy stays exact-pinned `2.0.0-beta.88` (latest published, deploy
  critical). Deploy is unchanged: `ALCHEMY_DEPLOY=1 CI=true alchemy deploy
  --stage prod` (see `alchemy.run.ts`).

## Lint/format: oxlint + oxfmt only (eslint/prettier removed 2026-12-21)

`pnpm lint` = `svelte-kit sync && vp check` (oxfmt format check + oxlint,
type-aware); `pnpm format` = `vp fmt`. Config lives in the `lint`/`fmt`
blocks of `vite.config.ts`; there is no eslint/prettier config or dependency
left (`eslint.config.js`, `prettier.config.js`, `.prettierignore` are stubs
only because the GitHub snapshot push cannot delete files — delete them in
the repo UI when convenient; `.prettierignore` entries moved to
`fmt.ignorePatterns`, including the money-path files that must not be
reformatted in a tooling change).

Format style mirrors the old `prettier.config.js` exactly: tabs,
singleQuote, trailingComma none, printWidth 100, `svelte: true` (oxfmt
formats `.svelte` via its bundled prettier-plugin-svelte; needs the project's
`svelte` package, already present), and `sortTailwindcss` against
`./src/routes/layout.css` with `cn`/`clsx`/`cva`/`tv`/`twMerge` as sortable
functions (same algorithm as prettier-plugin-tailwindcss).

Lint coverage vs the old eslint setup, honestly:

- Covered: `@eslint/js` recommended (oxlint correctness category, raised to
  error) and most of typescript-eslint recommended + recommendedTypeChecked.
  Rules oxlint ships but does not enable by default are turned on explicitly
  in `vite.config.ts` (no-explicit-any, no-unsafe-_, no-misused-promises,
  require-await, only-throw-error, restrict-plus-operands, ban-ts-comment,
  ...); the rest (no-floating-promises, await-thenable, unbound-method,
  restrict-template-expressions, ...) are already in correctness. The old
  carve-outs are kept as overrides: vendored `src/lib/components/ui/**`
  unsafe-_ off, e2e/alchemy/scripts type-checked rules off.
- NOT covered: `eslint-plugin-svelte` rules have no oxlint equivalent yet
  (e.g. `svelte/no-navigation-without-resolve`, `svelte/no-at-html-tags`,
  a11y/template rules). Oxlint does parse `.svelte` files and lints their
  script blocks, and svelte-check (`pnpm check`) covers Svelte compile/type
  errors and a11y warnings, but template-level lint rules are a real gap
  until oxlint ships a Svelte plugin. The old eslint-disable comments for
  those rules became plain explanatory comments.
- `lint.options.typeCheck` stays off: tsrs cannot resolve `.svelte` module
  exports and flags e2e files outside the app tsconfig (13 false errors when
  tried). svelte-check remains the type gate; `pnpm typecheck` is an alias
  of `pnpm check`.

## Vite+ tool matrix (audited 2026-12-21)

| vp tool                              | Used here | Notes                                                                                                     |
| ------------------------------------ | --------- | --------------------------------------------------------------------------------------------------------- |
| `vp dev` / `vp build` / `vp preview` | yes       | `pnpm dev/build/preview`; build via rolldown + adapter-cloudflare (Alchemy deploy bypasses adapter)       |
| `vp test`                            | yes       | `pnpm test:unit`, vitest config in `vite.config.ts` test block                                            |
| `vp lint` / `vp fmt` / `vp check`    | yes       | sole linter/formatter, see above                                                                          |
| `vp staged` + hooks (`vp config`)    | yes       | `.vite-hooks/pre-commit` = `vp staged`, pre-push = unit tests; prepare script re-enables                  |
| `vp toolchain`                       | CI        | version report step in ci.yml                                                                             |
| `vp install` / package manager       | no        | pnpm stays (packageManager pin, workspace overrides, CI setup-vp cache); vp would delegate to pnpm anyway |
| `vp run` / `vp exec` / `vpr` / `vpx` | no        | pnpm scripts + node_modules/.bin cover it; no task-cache need yet                                         |
| `vp pack`                            | no        | app, not a library; nothing to publish as a package                                                       |
| `vp create` / `vp migrate`           | no        | existing project; migration done manually to control churn                                                |
| `vp cache`                           | no        | only relevant with `vp run` task caching                                                                  |

Non-Vite+ tools that stay because Vite+ has no equivalent: svelte-check
(Svelte types), Playwright (e2e, `channel: chrome`), drizzle-kit (D1 schema
tooling), Alchemy (Cloudflare deploy), shadcn-svelte CLI (vendored UI),
rollup-plugin-visualizer + `scripts/bundle-budget.mjs` (bundle budget),
Renovate, desloppify CI scan.

## Git hooks (vp hooks)

`.vite-hooks/pre-commit` runs `vp staged` (lint/fmt fixes on staged files,
see the `staged` block in `vite.config.ts`); `.vite-hooks/pre-push` runs the
unit suite. `pnpm install` re-enables them via the `prepare` script
(`vp config`). Hooks only fire on real local commits — snapshot/web pushes
bypass them, which is why CI repeats every gate.

## CI

`.github/workflows/ci.yml`: `voidzero-dev/setup-vp` (exact tag, Node 24,
dependency cache) then two jobs — gates (lint, svelte-check, tsc, vitest,
build + bundle budget, stats artifact) and Playwright (Chrome channel,
browser cache, demo-seeded dev server with CI-only throwaway env).

## Renovate

`renovate.json`: weekly (Mon, Africa/Cairo), grouped Vite+ toolchain /
Alchemy / SvelteKit stack / runtime deps, automerge only for patch
devDependencies once CI is green. A custom regex manager keeps the
`pnpm-workspace.yaml` override pins visible to Renovate. The Renovate
GitHub App still needs to be enabled on the repo for PRs to appear.

## Bundle analysis

`pnpm analyze` = `ANALYZE=1 vp build` (rollup-plugin-visualizer writes
`stats.html`, git-ignored, uploaded as a CI artifact) +
`scripts/bundle-budget.mjs`, which prints the largest client JS/CSS assets
(gzip) and fails over budget. Raise the budget in the same commit that
grows the bundle.

## Security headers / CSP

`src/hooks.server.ts` sets HSTS, nosniff, `X-Frame-Options: DENY`,
referrer/permissions policies and a **report-only** CSP on every response.
After a release cycle with clean reports, rename
`Content-Security-Policy-Report-Only` to `Content-Security-Policy` to
enforce (watch MapLibre tile hosts and PWA service-worker scope first).
