<script lang="ts">
	import './layout.css';
	import type { LayoutProps } from './$types';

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
