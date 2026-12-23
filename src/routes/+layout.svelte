<script lang="ts">
	// UI SDK cascade layer first, so وصل's own styles win over its behavior CSS.
	// (@ui-sdk/core/web.css, the optional default look, is intentionally not imported.)
	import '@ui-sdk/core/layer.css';
	// Self-hosted Fontsource fonts, bundled by Vite (no Google Fonts).
	// Only the subsets the console renders: Arabic + Latin text, Latin mono
	// for codes/amounts. Fontsource declares font-display: swap; the
	// metric-matched fallbacks live in layout.css, and the critical faces
	// are preloaded below so the swap lands before/at first paint (no CLS).
	import '@fontsource/ibm-plex-sans-arabic/arabic-400.css';
	import '@fontsource/ibm-plex-sans-arabic/arabic-500.css';
	import '@fontsource/ibm-plex-sans-arabic/arabic-600.css';
	import '@fontsource/ibm-plex-sans-arabic/arabic-700.css';
	import '@fontsource/ibm-plex-sans-arabic/latin-400.css';
	import '@fontsource/ibm-plex-sans-arabic/latin-500.css';
	import '@fontsource/ibm-plex-sans-arabic/latin-600.css';
	import '@fontsource/ibm-plex-sans-arabic/latin-700.css';
	import '@fontsource/ibm-plex-mono/latin-400.css';
	import '@fontsource/ibm-plex-mono/latin-500.css';
	import '@fontsource/ibm-plex-mono/latin-600.css';
	import plexArabic400 from '@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-400-normal.woff2?url';
	import plexArabic600 from '@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-600-normal.woff2?url';
	import plexMono400 from '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2?url';
	import './layout.css';
	import { onMount } from 'svelte';
	import { Toaster } from 'svelte-sonner';
	import { QueryClient, QueryClientProvider } from '@tanstack/svelte-query';
	import { onNavigate } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import { MetaTags } from 'svelte-meta-tags';
	import { registerWebMcpTools } from '#lib/webmcp.ts';
	import type { LayoutProps } from './$types';

	// the head script avoids the flash; this makes the stored choice authoritative after
	// hydration too, including on a client-side navigation
	const queryClient = new QueryClient({
		defaultOptions: { queries: { staleTime: 10_000, refetchOnWindowFocus: true } }
	});

	// SPA feel: client-side routing with a fast, direction-aware view
	// transition (280ms, see layout.css), no full reloads. Deeper route =
	// forward push, shallower/popstate = back, same depth = fade-through.
	// Search/hash-only changes and reduced-motion stay instant.
	onNavigate((navigation) => {
		const from = navigation.from?.url;
		const to = navigation.to?.url;
		if (!from || !to || from.pathname === to.pathname) return;
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		const depth = (url: URL) => url.pathname.split('/').filter(Boolean).length;
		const dir =
			depth(to) > depth(from)
				? 'forward'
				: depth(to) < depth(from) || navigation.type === 'popstate'
					? 'back'
					: 'lateral';
		const root = document.documentElement;
		if (!document.startViewTransition) {
			// Fallback: same entrance motion, applied once the page lands.
			navigation.complete
				.then(() => {
					root.dataset.pageEnter = dir;
					window.setTimeout(() => {
						if (root.dataset.pageEnter === dir) delete root.dataset.pageEnter;
					}, 320);
				})
				.catch(() => {});
			return;
		}
		root.dataset.navDir = dir;
		return new Promise((resolve) => {
			const transition = document.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
			// A rapid second navigation skips the transition; that is fine.
			transition.ready.catch(() => {});
			transition.finished
				.catch(() => {})
				.finally(() => {
					if (root.dataset.navDir === dir) delete root.dataset.navDir;
				});
		});
	});

	onMount(() => {
		// WebMCP: safe read-only tools for AI agents (no-op without support).
		const unregisterWebMcp = registerWebMcpTools();
		if ('serviceWorker' in navigator) {
			navigator.serviceWorker.register('/sw').catch(() => {});
		}
		try {
			const saved = localStorage.getItem('theme');
			document.documentElement.dataset.theme = saved === 'dark' ? 'dark' : 'light';
		} catch {
			/* private mode */
		}
		return unregisterWebMcp;
	});

	let { children }: LayoutProps = $props();

	// SEO (svelte-meta-tags): وصل is a login app — the only indexable surface
	// is the public tracking entry /track. Everything else (login, admin,
	// merchant, courier, token tracking, waybills) is noindex,nofollow, and
	// hooks.server.ts mirrors that with an X-Robots-Tag header.
	const isIndexable = $derived(page.url.pathname === '/track');
	const seoDescription =
		'وصل — منصة تشغيل توصيل عربية: تتبع شحنتك برمز المتابعة لمعرفة حالتها ومرحلتها الحالية.';
</script>

<MetaTags
	robots={isIndexable ? 'index,follow' : 'noindex,nofollow'}
	description={seoDescription}
	canonical={isIndexable ? `${page.url.origin}/track` : undefined}
	openGraph={{
		type: 'website',
		locale: 'ar_EG',
		siteName: 'وصل',
		title: 'وصل — تتبع شحنتك',
		description: seoDescription,
		url: isIndexable ? `${page.url.origin}/track` : undefined
	}}
	twitter={{ cardType: 'summary', title: 'وصل — تتبع شحنتك', description: seoDescription }}
/>

<svelte:head>
	<link rel="icon" type="image/svg+xml" href="/icons/icon.svg" />
	<link rel="preload" href={plexArabic400} as="font" type="font/woff2" crossorigin="anonymous" />
	<link rel="preload" href={plexArabic600} as="font" type="font/woff2" crossorigin="anonymous" />
	<link rel="preload" href={plexMono400} as="font" type="font/woff2" crossorigin="anonymous" />
	<script>
		// before first paint, so a dark-theme visit never flashes light
		try {
			const saved = localStorage.getItem('theme');
			// light-first: dark only when the person chose it here
			document.documentElement.dataset.theme = saved === 'dark' ? 'dark' : 'light';
		} catch {
			document.documentElement.dataset.theme = 'light';
		}
	</script>
</svelte:head>

{#if navigating.to}<div class="nav-progress" role="progressbar" aria-label="جار التحميل"></div>{/if}
<QueryClientProvider client={queryClient}>{@render children()}</QueryClientProvider>
<Toaster
	position="bottom-center"
	dir="rtl"
	toastOptions={{
		unstyled: true,
		classes: { toast: 'k-toast', error: 'k-toast-err', success: 'k-toast-ok' }
	}}
/>
