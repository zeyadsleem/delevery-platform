<script lang="ts">
	import AppShell from '#lib/components/AppShell.svelte';
	import MoneyBoard from '#lib/components/MoneyBoard.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<svelte:head>
	<title>اليوم في الشبكة · وصل</title>
</svelte:head>

<AppShell title="الرئيسية" active="dashboard">
	<MoneyBoard
		data={data.money}
		title="الرئيسية"
		subtitle=""
		basePath="/admin"
		rangeLabels={{ today: 'اليوم', week: 'هذا الأسبوع', month: 'هذا الشهر' }}
	/>
</AppShell>
