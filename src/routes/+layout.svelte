<script lang="ts">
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
	import type { LayoutProps } from './$types';

	// the head script avoids the flash; this makes the stored choice authoritative after
	// hydration too, including on a client-side navigation
	onMount(() => {
		try {
			const saved = localStorage.getItem('theme');
			if (saved) document.documentElement.dataset.theme = saved;
		} catch {
			/* private mode */
		}
	});

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png" />
	<link rel="preload" href={plexArabic400} as="font" type="font/woff2" crossorigin="anonymous" />
	<link rel="preload" href={plexArabic600} as="font" type="font/woff2" crossorigin="anonymous" />
	<link rel="preload" href={plexMono400} as="font" type="font/woff2" crossorigin="anonymous" />
	<script>
		// before first paint, so a dark-theme visit never flashes light
		try {
			const saved = localStorage.getItem('theme');
			const wantsDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
			document.documentElement.dataset.theme = saved ?? (wantsDark ? 'dark' : 'light');
		} catch {
			document.documentElement.dataset.theme = 'light';
		}
	</script>
</svelte:head>

{@render children()}
<Toaster
	position="bottom-center"
	dir="rtl"
	toastOptions={{
		unstyled: true,
		classes: { toast: 'k-toast', error: 'k-toast-err', success: 'k-toast-ok' }
	}}
/>
