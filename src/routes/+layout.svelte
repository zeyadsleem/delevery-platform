<script lang="ts">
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
