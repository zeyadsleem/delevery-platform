<script lang="ts">
	import AppShell from '#lib/components/AppShell.svelte';
	import MoneyBoard from '#lib/components/MoneyBoard.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<svelte:head>
	<title>اليوم في الشبكة · شركة النور للتوصيل</title>
</svelte:head>

<AppShell title="اليوم في الشبكة" crumb="المال · الدفتر" active="dashboard">
	<MoneyBoard
		data={data.money}
		title="اليوم في الشبكة"
		subtitle="نظرة عامة على حركة الشبكة والقيود المحاسبية"
		basePath="/admin"
		rangeLabels={{ today: 'اليوم', week: 'هذا الأسبوع', month: 'هذا الشهر' }}
	/>
</AppShell>
