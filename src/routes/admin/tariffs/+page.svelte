<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { SvelteMap } from 'svelte/reactivity';
	import type { PageProps } from './$types';
	import AppShell from '#lib/components/AppShell.svelte';
	import { formatDateTime, formatNumber } from '#lib/format.ts';
	import type { RateCardView } from '#lib/server/services/tariffs.ts';

	type FormState = {
		error?: string;
		ok?: boolean;
		message?: string;
		updatedAreaId?: string;
	} | null;
	let { data, form }: Omit<PageProps, 'form'> & { form: FormState } = $props();
	const f = $derived(form);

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

	const summary = $derived({
		areas: cards.length,
		cities: groups.length,
		avgBase: cards.length ? Math.round(cards.reduce((s, c) => s + c.baseFee, 0) / cards.length) : 0,
		avgCodPct: cards.length ? cards.reduce((s, c) => s + c.codFeeBps, 0) / cards.length / 100 : 0
	});

	const pct = (bps: number) => `${(bps / 100).toFixed(2)}%`;

	let editCard = $state<RateCardView | null>(null);

	const closeEdit = () => {
		return async ({
			result,
			update
		}: {
			result: { type: string };
			update: (opts?: { reset?: boolean }) => Promise<void>;
		}) => {
			if (result.type === 'success') editCard = null;
			await update({ reset: false });
		};
	};
</script>

<svelte:head>
	<title>التعريفات · شركة النور للتوصيل</title>
</svelte:head>

<AppShell title="التعريفات" crumb="المال · التعريفات" active="tariffs">
	<div class="page">
		<div class="phead">
			<div>
				<h2>تعريفات التوصيل</h2>
				<div class="sub">
					أجرة الأساس والوزن المشمول وعمولة التحصيل وأجرة الإرجاع لكل منطقة — التعديل يسري على
					الشحنات الجديدة فقط
				</div>
			</div>
			<div class="act">
				<a class="btn" href={resolve('/admin/money')}>الفلوس والقيود</a>
			</div>
		</div>

		{#if f?.error && !editCard}
			<div class="banner danger" role="alert" style="margin-bottom:12px"><div>{f.error}</div></div>
		{:else if f?.ok && f?.message}
			<div class="banner ok" role="status" style="margin-bottom:12px"><div>{f.message}</div></div>
		{/if}

		<div class="g4 grid" style="margin-bottom:12px">
			<div class="kpi">
				<div class="lab">المناطق المسعرة</div>
				<div class="val">{formatNumber(summary.areas)}<span class="u">منطقة</span></div>
			</div>
			<div class="kpi">
				<div class="lab">عدد المدن</div>
				<div class="val">{formatNumber(summary.cities)}<span class="u">مدينة</span></div>
			</div>
			<div class="kpi">
				<div class="lab">متوسط أجرة الأساس</div>
				<div class="val">{formatNumber(summary.avgBase)}<span class="u">ج.م</span></div>
			</div>
			<div class="kpi">
				<div class="lab">متوسط عمولة التحصيل</div>
				<div class="val">{summary.avgCodPct.toFixed(2)}<span class="u">%</span></div>
			</div>
		</div>

		<div class="grid" style="gap:12px">
			{#each groups as g (g.city)}
				<section class="card">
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
									<th>إجراء</th>
								</tr>
							</thead>
							<tbody>
								{#each g.items as c (c.areaId)}
									<tr class={f?.ok && f?.updatedAreaId === c.areaId ? 'selected' : ''}>
										<td class="b">{c.areaName}</td>
										<td>{c.branchName || '—'}</td>
										<td class="ta-end">{formatNumber(c.baseFee)} ج.م</td>
										<td class="ta-end">{pct(c.codFeeBps)}</td>
										<td class="ta-end">{formatNumber(c.returnFee)} ج.م</td>
										<td class="ta-end">{formatNumber(c.weightIncludedG)} غ</td>
										<td class="ta-end">{formatNumber(c.extraKgFee)} ج.م</td>
										<td>{c.updatedAt ? formatDateTime(c.updatedAt) : '—'}</td>
										<td>
											<button class="btn sm" type="button" onclick={() => (editCard = c)}>
												تعديل
											</button>
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</section>
			{:else}
				<section class="card">
					<div class="card-bd"><div class="empty">لا توجد مناطق مسجلة بعد.</div></div>
				</section>
			{/each}
		</div>
	</div>

	{#if editCard}
		<div
			class="modal-backdrop"
			role="presentation"
			onclick={(e) => e.target === e.currentTarget && (editCard = null)}
		>
			<div class="modal" role="dialog" aria-modal="true" aria-label="تعديل تعريفة المنطقة">
				<div class="modal-hd">
					<h3>تعديل تعريفة {editCard.areaName} · {editCard.city}</h3>
					<button class="btn sm" type="button" onclick={() => (editCard = null)}>إغلاق</button>
				</div>
				<form method="POST" action="?/update" use:enhance={closeEdit}>
					<input type="hidden" name="areaId" value={editCard.areaId} />
					<div class="modal-bd">
						{#if f?.error}
							<div class="banner danger" role="alert" style="margin-bottom:12px">
								<div>{f.error}</div>
							</div>
						{/if}
						<div class="form-grid">
							<div class="field">
								<label class="lb" for="tf-base">أجرة التوصيل الأساسية (ج.م)</label>
								<div class="input">
									<input
										id="tf-base"
										name="baseFee"
										type="number"
										min="0"
										max="1000000"
										step="1"
										value={editCard.baseFee}
										required
										dir="ltr"
									/>
								</div>
							</div>
							<div class="field">
								<label class="lb" for="tf-cod">عمولة التحصيل COD (%)</label>
								<div class="input">
									<input
										id="tf-cod"
										name="codFeePct"
										type="number"
										min="0"
										max="100"
										step="0.01"
										value={editCard.codFeeBps / 100}
										required
										dir="ltr"
									/>
								</div>
								<div class="hint">يتم احتسابها كنسبة من مبلغ التحصيل عند الاستلام.</div>
							</div>
							<div class="field">
								<label class="lb" for="tf-return">أجرة الإرجاع (ج.م)</label>
								<div class="input">
									<input
										id="tf-return"
										name="returnFee"
										type="number"
										min="0"
										max="1000000"
										step="1"
										value={editCard.returnFee}
										required
										dir="ltr"
									/>
								</div>
							</div>
							<div class="field">
								<label class="lb" for="tf-weight">الوزن المشمول (غرام)</label>
								<div class="input">
									<input
										id="tf-weight"
										name="weightIncludedG"
										type="number"
										min="0"
										max="100000"
										step="1"
										value={editCard.weightIncludedG}
										required
										dir="ltr"
									/>
								</div>
							</div>
							<div class="field full">
								<label class="lb" for="tf-extra">أجرة الكيلو الإضافي (ج.م)</label>
								<div class="input">
									<input
										id="tf-extra"
										name="extraKgFee"
										type="number"
										min="0"
										max="1000000"
										step="1"
										value={editCard.extraKgFee}
										required
										dir="ltr"
									/>
								</div>
								<div class="hint">
									تسري على كل كيلو أو جزء منه يتجاوز الوزن المشمول. الشحنات المسجلة سابقا تحتفظ
									بلقطة سعرها.
								</div>
							</div>
						</div>
					</div>
					<div class="modal-ft">
						<button class="btn" type="button" onclick={() => (editCard = null)}>إلغاء</button>
						<button class="btn pri" type="submit">حفظ التعريفة</button>
					</div>
				</form>
			</div>
		</div>
	{/if}
</AppShell>
