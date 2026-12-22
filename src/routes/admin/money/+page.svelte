<script lang="ts">
	import AppShell from '#lib/features/shell/AppShell.svelte';
	import MoneyBoard from '#lib/features/money/MoneyBoard.svelte';
	import type { PageProps } from './$types';

	type FormState = {
		error?: string;
		code?: string;
		ok?: boolean;
		message?: string;
		entryId?: string;
		reversalEntryId?: string;
		reversalEntryNo?: string;
	} | null;

	let { data, form }: Omit<PageProps, 'form'> & { form: FormState } = $props();
</script>

<svelte:head>
	<title>الفلوس والقيود · وصل</title>
</svelte:head>

<AppShell title="الفلوس والقيود" crumb="المال · الدفتر" active="money">
	<MoneyBoard
		data={data.money}
		title="الفلوس والقيود"
		subtitle=""
		basePath="/admin/money"
		rangeLabels={{ today: 'اليوم', week: 'هذا الأسبوع', month: 'هذا الشهر' }}
		canReverse
		{form}
	/>
</AppShell>
