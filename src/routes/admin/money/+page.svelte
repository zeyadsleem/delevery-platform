<script lang="ts">
	import AppShell from '#lib/components/AppShell.svelte';
	import MoneyBoard from '#lib/components/MoneyBoard.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<svelte:head>
	<title>الفلوس والقيود · شركة النور للتوصيل</title>
</svelte:head>

<AppShell title="الفلوس والقيود" crumb="المال · الدفتر" active="money">
	<MoneyBoard
		data={data.money}
		title="الفلوس والقيود"
		subtitle="كل حركة قيد مزدوج. مجموع المدين يساوي مجموع الدائن، والرصيد لا يتغير بالمرور."
		basePath="/admin/money"
		rangeLabels={{ today: 'اليوم', week: 'هذا الأسبوع', month: 'هذا الشهر' }}
	/>
</AppShell>
