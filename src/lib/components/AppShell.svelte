<script lang="ts">
	import Sidebar from './Sidebar.svelte';
	import Topbar from './Topbar.svelte';
	import type { Snippet } from 'svelte';

	type Props = {
		title: string;
		crumb?: string;
		active?: string;
		children: Snippet;
	};

	let { title, crumb = '', active = '', children }: Props = $props();
</script>

<div class="shell">
	<Sidebar {active} />
	<div class="main">
		<Topbar {title} {crumb} />
		{@render children()}
	</div>
</div>
