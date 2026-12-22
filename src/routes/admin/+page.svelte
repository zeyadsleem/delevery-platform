<script lang="ts">
	import AppShell from '#lib/features/shell/AppShell.svelte';
	import MoneyBoard from '#lib/features/money/MoneyBoard.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<AppShell title="الرئيسية" active="dashboard">
	<MoneyBoard
		data={data.money}
		title="اليوم في الشبكة"
		subtitle=""
		basePath="/admin"
		rangeLabels={{ today: 'اليوم', week: 'هذا الأسبوع', month: 'هذا الشهر' }}
	/>
</AppShell>
