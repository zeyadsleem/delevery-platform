<script lang="ts">
	import { resolve } from '$app/paths';
	import { SvelteMap } from 'svelte/reactivity';
	import type { PageProps } from './$types';
	import MerchantShell from '#lib/components/MerchantShell.svelte';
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
	<title>التعريفة · شركة النور للتوصيل</title>
</svelte:head>

<MerchantShell merchantName={data.merchantName} active="rates">
	<div class="page">
		<div class="phead">
			<div>
				<h2>تعريفة التوصيل</h2>
				<div class="sub">
					الأسعار المعتمدة لكل منطقة. يتم احتساب أجرة كل شحنة وفق التعريفة وقت تسجيلها وتحتفظ الشحنة
					بلقطة سعرها.
				</div>
			</div>
			<div class="act">
				<a class="btn pri" href={resolve('/merchant/quote')}>حاسبة السعر</a>
			</div>
		</div>

		<div class="banner info" style="margin-bottom:12px">
			<div>
				تسري التعريفة المعروضة على الشحنات الجديدة فقط. أي تعديل من الشركة لا يغير أسعار الشحنات
				المسجلة مسبقا.
			</div>
		</div>

		{#each groups as g (g.city)}
			<section class="card" style="margin-bottom:12px">
				<div class="card-hd">
					<h3>{g.city}</h3>
					<div class="r"><span class="tag">{formatNumber(g.items.length)} منطقة</span></div>
				</div>
				<div class="card-bd flush">
					<table class="tbl">
						<thead>
							<tr>
								<th>المنطقة</th>
								<th>الفرع</th>
								<th class="ta-end">الأساسية</th>
								<th class="ta-end">عمولة COD</th>
								<th class="ta-end">الإرجاع</th>
								<th class="ta-end">الوزن المشمول</th>
								<th class="ta-end">الكيلو الإضافي</th>
								<th>آخر تحديث</th>
							</tr>
						</thead>
						<tbody>
							{#each g.items as c (c.areaId)}
								<tr>
									<td class="b">{c.areaName}</td>
									<td>{c.branchName || '—'}</td>
									<td class="ta-end">{formatNumber(c.baseFee)} ج.م</td>
									<td class="ta-end">{pct(c.codFeeBps)}</td>
									<td class="ta-end">{formatNumber(c.returnFee)} ج.م</td>
									<td class="ta-end">{formatNumber(c.weightIncludedG)} غ</td>
									<td class="ta-end">{formatNumber(c.extraKgFee)} ج.م</td>
									<td>{c.updatedAt ? formatDateTime(c.updatedAt) : '—'}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</section>
		{:else}
			<section class="card">
				<div class="card-bd"><div class="empty">لا توجد تعريفات مسجلة بعد.</div></div>
			</section>
		{/each}
	</div>
</MerchantShell>
