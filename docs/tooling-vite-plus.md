# Tooling: Vite+ (vp), hooks, CI, Renovate, bundle budget

Adopted 2026-12-20 (stack upgrade plan). Design and money code untouched.

## Vite+ 1.11.1

- `vite-plus` is exact-pinned in devDependencies. Scripts run through `vp`:
  `pnpm dev` (`vp dev`), `pnpm build` (`vp build`), `pnpm preview`,
  `pnpm test:unit` (`vp test`), `pnpm lint:ox` (`vp lint` = oxlint).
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

## Dual lint until oxlint reaches Svelte parity

Oxlint has no equivalent of `eslint-plugin-svelte`'s Svelte rules yet, so
both run: `pnpm lint` = `vp lint` (oxlint, JS/TS) + `prettier --check` +
`eslint .` (type-checked TS + eslint-plugin-svelte). Prettier also stays the
formatter of record (svelte + tailwind plugins); the `fmt` block mirrors its
options for staged-file fixing. Remove eslint/prettier only when oxlint/
oxfmt cover the Svelte rules and formatting — not before.

`pnpm check` remains svelte-check (vp's typecheck is not svelte-check);
`pnpm typecheck` runs plain `tsc --noEmit`.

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
