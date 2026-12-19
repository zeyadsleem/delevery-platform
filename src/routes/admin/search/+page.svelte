<script lang="ts" module>
	function formatCount(n: number): string {
		return new Intl.NumberFormat('en-US').format(n);
	}
</script>

<script lang="ts">
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import AppShell from '#lib/components/AppShell.svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { formatDateTime, formatMoney } from '#lib/format.ts';

	let { data }: PageProps = $props();
	const results = $derived(data.results);
	const q = $derived(data.q);
</script>

<svelte:head>
	<title>البحث · شركة النور للتوصيل</title>
</svelte:head>

<AppShell title="البحث" crumb="النظام · البحث" active="">
	<div class="page">
		<div class="phead">
			<div>
				<h2>البحث السريع</h2>
				<div class="sub">ابحث بكود الشحنة، رمز المتابعة، رقم هاتف المستلم، أو اسمه</div>
			</div>
		</div>

		<section class="card" style="margin-bottom:12px">
			<div class="card-bd">
				<form method="GET" action="/admin/search" style="display:flex;gap:8px;flex-wrap:wrap">
					<label class="field" style="flex:1;min-width:240px;margin:0">
						<span class="lb">عبارة البحث</span>
						<div class="input">
							<input
								type="search"
								name="q"
								value={q}
								placeholder="مثال: EG-000214 أو 0100 659 7087"
								autocomplete="off"
							/>
						</div>
					</label>
					<button type="submit" class="btn pri" style="align-self:flex-end">بحث</button>
				</form>
				<div class="tiny muted" style="margin-top:8px">
					الكود الكامل أو رقم الهاتف المطابق لشحنة واحدة ينقلك مباشرة إلى ملف الشحنة.
				</div>
			</div>
		</section>

		{#if q}
			<section class="card">
				<div class="card-hd">
					<h3>نتائج البحث عن «{q}»</h3>
					<div class="r">
						<span class="tag">
							يعرض {formatCount(results.length)}{results.length >= 40
								? ' (الحد الأقصى للعرض، ضيّق البحث)'
								: ''}
						</span>
					</div>
				</div>
				<div class="card-bd" style="padding:0;overflow-x:auto">
					{#if results.length === 0}
						<div class="empty" style="padding:26px 16px;text-align:center">
							لا توجد شحنات مطابقة. جرب كود الشحنة كاملا، أو جزءا من رقم الهاتف، أو اسم المستلم.
						</div>
					{:else}
						<table class="tbl">
							<thead>
								<tr>
									<th class="w-code">الكود</th>
									<th>المستلم</th>
									<th>الهاتف</th>
									<th>المنطقة</th>
									<th>الحالة</th>
									<th class="ta-end">التحصيل</th>
									<th>التسجيل</th>
								</tr>
							</thead>
							<tbody>
								{#each results as r (r.id)}
									<tr>
										<td>
											<a class="code" href={resolve('/shipment/[code]', { code: r.code })}>
												{r.code}
											</a>
										</td>
										<td>{r.recipientName}</td>
										<td class="mono" dir="ltr">{r.recipientPhone}</td>
										<td>{r.areaName ?? '—'}</td>
										<td><StatusPill status={r.status} label={r.statusLabel} /></td>
										<td class="ta-end">{formatMoney(r.codAmount)}</td>
										<td class="muted">{formatDateTime(r.createdAt)}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					{/if}
				</div>
			</section>
		{:else}
			<section class="card">
				<div class="card-bd">
					<div class="empty" style="padding:22px 12px;text-align:center">
						اكتب كود الشحنة أو رقم هاتف المستلم في الأعلى ثم اضغط «بحث».
					</div>
				</div>
			</section>
		{/if}
	</div>
</AppShell>

<style>
	/* at 390 the result table is wider than the screen; it scrolls inside its card
	   instead of running off the edge with the status column cut in half */
	.card-bd {
		-webkit-overflow-scrolling: touch;
	}
	:global(.tbl) {
		min-width: 0;
	}
	@media (max-width: 900px) {
		/* the status is the column a person came for; area, collection and the
		   timestamp are the ones that can wait for the shipment page */
		:global(.tbl thead th:nth-child(4)),
		:global(.tbl tbody td:nth-child(4)),
		:global(.tbl thead th:nth-child(6)),
		:global(.tbl tbody td:nth-child(6)),
		:global(.tbl thead th:nth-child(7)),
		:global(.tbl tbody td:nth-child(7)) {
			display: none;
		}
	}
</style>
