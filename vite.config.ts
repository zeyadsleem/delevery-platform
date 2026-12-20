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
					name: 'شركة النور للتوصيل',
					short_name: 'النور للتوصيل',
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
	// Vite+ tooling blocks. Oxlint runs alongside eslint-plugin-svelte (see
	// eslint.config.js) until oxlint reaches Svelte-rule parity; prettier
	// stays the formatter of record, fmt mirrors its options for staged fixes.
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
		options: { typeAware: true }
	},
	fmt: {
		useTabs: true,
		singleQuote: true,
		trailingComma: 'none',
		printWidth: 100,
		sortPackageJson: false,
		ignorePatterns: [
			'pnpm-lock.yaml',
			'static/**',
			'drizzle/**',
			'DESIGN.md',
			'PLAN.md',
			'designs/**',
			'screens/**',
			'graphify-out/**',
			'dist/**',
			'.svelte-kit/**',
			'stats.html'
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
