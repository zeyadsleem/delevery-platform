<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { resolve } from '$app/paths';
	import { SvelteMap } from 'svelte/reactivity';
	import type { PageProps } from './$types';
	import MerchantShell from '#lib/features/shell/MerchantShell.svelte';
	import { formatDateTime, formatNumber } from '#lib/format.ts';
	import type { RateCardView } from '#lib/server/services/tariffs.ts';

	let { data }: PageProps = $props();
	const cards = $derived(data.cards);
	const groups = $derived.by(() => {
		const map = new SvelteMap<string, RateCardView[]>();
		for (const c of cards) {
			const list = map.get(c.city) ?? [];
			list.push(c);
			map.set(c.city, list);
		}
		return [...map.entries()].map(([city, items]) => ({ city, items }));
	});
	const pct = (bps: number) => `${(bps / 100).toFixed(2)}%`;
</script>

<svelte:head>
	<title>التعريفة · وصل</title>
</svelte:head>

<MerchantShell merchantName={data.merchantName} active="rates">
	<div class="page">
		<div class="phead">
			<div>
				<h2>تعريفة التوصيل</h2>
				<div class="sub">لكل منطقة</div>
			</div>
			<div class="act">
				<Button href={resolve('/merchant/quote')} variant="default">حاسبة السعر</Button>
			</div>
		</div>

		<div class="banner info" style="margin-bottom:12px">
			<div>تسري على الشحنات الجديدة فقط.</div>
		</div>

		{#each groups as g (g.city)}
			<Card.Root style="margin-bottom:12px">
				<Card.Header>
					<h3>{g.city}</h3>
					<div class="r"><span class="tag">{formatNumber(g.items.length)} منطقة</span></div>
				</Card.Header>
				<Card.Content class="p-0">
					<Table.Root>
						<Table.Header>
							<Table.Row>
								<Table.Head>المنطقة</Table.Head>
								<Table.Head>الفرع</Table.Head>
								<Table.Head class="ta-end">الأساسية</Table.Head>
								<Table.Head class="ta-end">عمولة COD</Table.Head>
								<Table.Head class="ta-end">الإرجاع</Table.Head>
								<Table.Head class="ta-end">الوزن المشمول</Table.Head>
								<Table.Head class="ta-end">الكيلو الإضافي</Table.Head>
								<Table.Head>آخر تحديث</Table.Head>
							</Table.Row>
						</Table.Header>
						<Table.Body>
							{#each g.items as c (c.areaId)}
								<Table.Row>
									<Table.Cell class="b">{c.areaName}</Table.Cell>
									<Table.Cell>{c.branchName || '—'}</Table.Cell>
									<Table.Cell class="ta-end">{formatNumber(c.baseFee)} ج.م</Table.Cell>
									<Table.Cell class="ta-end">{pct(c.codFeeBps)}</Table.Cell>
									<Table.Cell class="ta-end">{formatNumber(c.returnFee)} ج.م</Table.Cell>
									<Table.Cell class="ta-end">{formatNumber(c.weightIncludedG)} غ</Table.Cell>
									<Table.Cell class="ta-end">{formatNumber(c.extraKgFee)} ج.م</Table.Cell>
									<Table.Cell>{c.updatedAt ? formatDateTime(c.updatedAt) : '—'}</Table.Cell>
								</Table.Row>
							{/each}
						</Table.Body>
					</Table.Root>
				</Card.Content>
			</Card.Root>
		{:else}
			<Card.Root>
				<Card.Content><div class="empty">لا توجد تعريفات مسجلة بعد.</div></Card.Content>
			</Card.Root>
		{/each}
	</div>
</MerchantShell>
