import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite-plus';
import { visualizer } from 'rollup-plugin-visualizer';
import adapter from '@sveltejs/adapter-cloudflare';
import { withPwa } from '@vite-pwa/sveltekit';

// SvelteKit 3: configuration lives in the Vite plugin (no svelte.config.js).
// Alchemy (alchemy.run.ts) provisions the same Worker + D1 as code for deploys;
// adapter-cloudflare + cloudflare.config.ts keep `vite dev/build` and
// `cf deploy` working as the manual path.
const ALCHEMY =
	Boolean(process.env.ALCHEMY_DEPLOY) || process.argv.some((a) => a.includes('alchemy'));

export default defineConfig({
	plugins: [
		tailwindcss(),
		withPwa(
			{
				compilerOptions: {
					// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
					runes: ({ filename }) =>
						filename.split(/[/\\]/).includes('node_modules') ? undefined : true
				},
				// Alchemy replaces the adapter with its own deploy target; declaring
				// adapter-cloudflare during an Alchemy deploy rewrites the
				// `cloudflare:workers` import to a virtual file its bundler cannot
				// load. Set ALCHEMY_DEPLOY=1 for `alchemy deploy`.
				adapter: ALCHEMY ? undefined : adapter()
			},
			{
				strategies: 'generateSW',
				registerType: 'autoUpdate',
				injectRegister: 'auto',
				manifest: {
					name: 'وصل',
					short_name: 'وصل',
					description: 'لوحة التشغيل والتوزيع والتوصيل',
					lang: 'ar',
					dir: 'rtl',
					start_url: '/',
					scope: '/',
					display: 'standalone',
					orientation: 'portrait-primary',
					theme_color: '#16324b',
					background_color: '#f0ebe1',
					icons: [
						{
							src: '/icons/icon-192.png',
							sizes: '192x192',
							type: 'image/png',
							purpose: 'any'
						},
						{
							src: '/icons/icon-512.png',
							sizes: '512x512',
							type: 'image/png',
							purpose: 'any'
						},
						{
							src: '/icons/icon-512.png',
							sizes: '512x512',
							type: 'image/png',
							purpose: 'maskable'
						}
					],
					shortcuts: [
						{
							name: 'تطبيق المندوب',
							short_name: 'المندوب',
							url: '/courier',
							icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }]
						}
					]
				},
				generateSW: {
					globPatterns: ['client/**/*.{js,css,html,ico,png,svg,webp,woff,woff2,webmanifest}'],
					globIgnores: ['prerendered/**'],
					globStrict: false,
					// Offline navigations land on a cached page that says so, instead of the
					// browser error or a stale copy of an authenticated screen. API paths
					// are never answered by the fallback.
					navigateFallback: '/offline.html',
					navigateFallbackDenylist: [/^\/api\//, /^\/v1\//]
				},
				devOptions: {
					enabled: false
				},
				kit: {
					includeVersionFile: true
				}
			}
		),
		// Bundle analysis is opt-in (pnpm analyze): writes stats.html, which
		// scripts/bundle-budget.mjs pairs with a gzip budget gate.
		...(process.env.ANALYZE
			? [
					visualizer({
						filename: 'stats.html',
						template: 'treemap',
						gzipSize: true,
						brotliSize: true
					})
				]
			: [])
	],
	// Vite+ tooling blocks: oxlint + oxfmt are the only linter/formatter
	// (eslint/prettier removed 2026-12-21; see docs/tooling-vite-plus.md for
	// the coverage gaps vs eslint-plugin-svelte). Style mirrors the old
	// prettier.config.js exactly: tabs, single quotes, no trailing commas,
	// printWidth 100, Svelte files, Tailwind class sorting against the
	// app stylesheet (oxfmt uses the prettier-plugin-tailwindcss algorithm).
	lint: {
		ignorePatterns: [
			'dist/**',
			'.svelte-kit/**',
			'.cloudflare/**',
			'.alchemy/**',
			'screens/**',
			'designs/**',
			'graphify-out/**',
			'test-results/**',
			'coverage/**',
			'static/**'
		],
		categories: { correctness: 'error' },
		// typeAware only: typeCheck (tsrs) cannot resolve .svelte module
		// exports and flags e2e files outside the app tsconfig, so
		// svelte-check stays the type gate (pnpm check).
		options: { typeAware: true },
		rules: {
			// typescript-eslint recommended + recommendedTypeChecked rules that
			// oxlint ships but does not enable by default. The rest of those
			// presets (no-floating-promises, await-thenable, unbound-method,
			// restrict-template-expressions, ...) are already in oxlint's
			// correctness category, raised to error above.
			'typescript/ban-ts-comment': 'error',
			'typescript/no-empty-object-type': 'error',
			'typescript/no-explicit-any': 'error',
			'typescript/no-misused-promises': 'error',
			'typescript/no-namespace': 'error',
			'typescript/no-unnecessary-type-assertion': 'error',
			'typescript/no-unsafe-argument': 'error',
			'typescript/no-unsafe-assignment': 'error',
			'typescript/no-unsafe-call': 'error',
			'typescript/no-unsafe-function-type': 'error',
			'typescript/no-unsafe-member-access': 'error',
			'typescript/no-unsafe-return': 'error',
			'typescript/only-throw-error': 'error',
			'typescript/prefer-promise-reject-errors': 'error',
			'typescript/require-await': 'error',
			'typescript/restrict-plus-operands': 'error'
		},
		overrides: [
			{
				// shadcn-svelte components are vendored generated code with
				// intentionally loose props (same carve-out eslint had).
				files: ['src/lib/components/ui/**/*.svelte'],
				rules: {
					'typescript/no-unsafe-argument': 'off',
					'typescript/no-unsafe-assignment': 'off',
					'typescript/no-unsafe-call': 'off',
					'typescript/no-unsafe-member-access': 'off',
					'typescript/no-unsafe-return': 'off'
				}
			},
			{
				// e2e specs, the Alchemy entry and node scripts sit outside the
				// app tsconfig project; eslint linted them without type info.
				files: ['e2e/**/*.ts', 'alchemy.run.ts', 'scripts/**/*.mjs'],
				rules: {
					'typescript/no-misused-promises': 'off',
					'typescript/no-unnecessary-type-assertion': 'off',
					'typescript/no-unsafe-argument': 'off',
					'typescript/no-unsafe-assignment': 'off',
					'typescript/no-unsafe-call': 'off',
					'typescript/no-unsafe-member-access': 'off',
					'typescript/no-unsafe-return': 'off',
					'typescript/only-throw-error': 'off',
					'typescript/prefer-promise-reject-errors': 'off',
					'typescript/require-await': 'off',
					'typescript/restrict-plus-operands': 'off'
				}
			}
		]
	},
	fmt: {
		useTabs: true,
		singleQuote: true,
		trailingComma: 'none',
		printWidth: 100,
		sortPackageJson: false,
		svelte: true,
		sortTailwindcss: {
			stylesheet: './src/routes/layout.css',
			functions: ['cn', 'clsx', 'cva', 'tv', 'twMerge']
		},
		ignorePatterns: [
			'pnpm-lock.yaml',
			'package-lock.json',
			'yarn.lock',
			'bun.lock',
			'bun.lockb',
			'static/**',
			'drizzle/**',
			'DESIGN.md',
			'PLAN.md',
			'designs/**',
			'screens/**',
			'graphify-out/**',
			'dist/**',
			'.svelte-kit/**',
			'stats.html',
			// Folded in from the old .prettierignore: pre-existing unformatted
			// files, several on money paths that must not be reformatted in a
			// tooling change. Format them in a dedicated commit and drop them.
			'docs/BASELINE-9535d03.md',
			'e2e/helpers.ts',
			'e2e/saved-views.e2e.ts',
			'e2e/transition-pair.e2e.ts',
			'src/lib/domain/clock.ts',
			'src/lib/server/cf-env.ts',
			'src/lib/server/db/seed.ts',
			'src/lib/server/domain/guarded-posts.ts',
			'src/lib/server/domain/reversal.spec.ts',
			'src/lib/server/domain/transition-guard.spec.ts',
			'src/lib/server/services/audit-number.spec.ts',
			'src/lib/server/services/reports-truth.spec.ts',
			'src/lib/server/services/reports.ts',
			'src/lib/server/services/saved-views.ts',
			'src/lib/server/services/settlement-generate.spec.ts',
			'src/lib/server/services/webhook-dispatcher.ts',
			'src/lib/server/services/webhook-send.ts',
			'src/lib/server/services/webhooks.ts',
			'src/routes/admin/settlements/+page.svelte',
			'src/routes/api/webhooks/dispatch/+server.ts',
			'src/routes/login/+page.server.ts',
			'src/routes/merchant/+page.svelte',
			'src/routes/shipment/[[]code[]]/+page.svelte'
		]
	},
	staged: {
		'*.{js,ts,mjs,svelte}': 'vp check --fix'
	},
	// workerd provides `cloudflare:workers` at runtime; externalize it for
	// Alchemy deploys (adapter-cloudflare stubs it for dev/manual builds).
	build: ALCHEMY ? { rolldownOptions: { external: ['cloudflare:workers'] } } : undefined,
	ssr: ALCHEMY ? { external: ['cloudflare:workers'] } : undefined,
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
