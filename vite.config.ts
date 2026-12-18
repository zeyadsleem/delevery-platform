import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-cloudflare';
import { withPwa } from '@vite-pwa/sveltekit';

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
				adapter: adapter()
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
					navigateFallback: undefined
				},
				devOptions: {
					enabled: false
				},
				kit: {
					includeVersionFile: true
				}
			}
		)
	],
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
