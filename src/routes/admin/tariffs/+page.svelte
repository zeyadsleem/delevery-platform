<script lang="ts">
	import { Label } from '#lib/components/ui/label/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { SvelteMap } from 'svelte/reactivity';
	import type { PageProps } from './$types';
	import AppShell from '#lib/features/shell/AppShell.svelte';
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
	<title>التعريفات · وصل</title>
</svelte:head>

<AppShell title="التعريفات" crumb="المال · التعريفات" active="tariffs">
	<div class="page">
		<div class="phead">
			<div>
				<h2>تعريفات التوصيل</h2>
				<div class="sub">التعديل يسري على الشحنات الجديدة فقط</div>
			</div>
			<div class="act">
				<Button href={resolve('/admin/money')} variant="outline">الفلوس والقيود</Button>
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
				<Card.Root>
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
									<Table.Head>إجراء</Table.Head>
								</Table.Row>
							</Table.Header>
							<Table.Body>
								{#each g.items as c (c.areaId)}
									<Table.Row class={f?.ok && f?.updatedAreaId === c.areaId ? 'selected' : ''}>
										<Table.Cell class="b">{c.areaName}</Table.Cell>
										<Table.Cell>{c.branchName || '—'}</Table.Cell>
										<Table.Cell class="ta-end">{formatNumber(c.baseFee)} ج.م</Table.Cell>
										<Table.Cell class="ta-end">{pct(c.codFeeBps)}</Table.Cell>
										<Table.Cell class="ta-end">{formatNumber(c.returnFee)} ج.م</Table.Cell>
										<Table.Cell class="ta-end">{formatNumber(c.weightIncludedG)} غ</Table.Cell>
										<Table.Cell class="ta-end">{formatNumber(c.extraKgFee)} ج.م</Table.Cell>
										<Table.Cell>{c.updatedAt ? formatDateTime(c.updatedAt) : '—'}</Table.Cell>
										<Table.Cell>
											<Button
												type="button"
												onclick={() => (editCard = c)}
												variant="outline"
												size="sm"
											>
												تعديل
											</Button>
										</Table.Cell>
									</Table.Row>
								{/each}
							</Table.Body>
						</Table.Root>
					</Card.Content>
				</Card.Root>
			{:else}
				<Card.Root>
					<Card.Content><div class="empty">لا توجد مناطق مسجلة بعد.</div></Card.Content>
				</Card.Root>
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
					<Button type="button" onclick={() => (editCard = null)} variant="outline" size="sm">
						إغلاق
					</Button>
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
								<Label for="tf-base" class="mb-1.5">أجرة التوصيل الأساسية (ج.م)</Label>
								<div class="input">
									<Input
										id="tf-base"
										name="baseFee"
										type="number"
										min={0}
										max={1000000}
										step={1}
										value={editCard.baseFee}
										required
										dir="ltr"
									/>
								</div>
							</div>
							<div class="field">
								<Label for="tf-cod" class="mb-1.5">عمولة التحصيل COD (%)</Label>
								<div class="input">
									<Input
										id="tf-cod"
										name="codFeePct"
										type="number"
										min={0}
										max={100}
										step={0.01}
										value={editCard.codFeeBps / 100}
										required
										dir="ltr"
									/>
								</div>
								<div class="hint">يتم احتسابها كنسبة من مبلغ التحصيل عند الاستلام.</div>
							</div>
							<div class="field">
								<Label for="tf-return" class="mb-1.5">أجرة الإرجاع (ج.م)</Label>
								<div class="input">
									<Input
										id="tf-return"
										name="returnFee"
										type="number"
										min={0}
										max={1000000}
										step={1}
										value={editCard.returnFee}
										required
										dir="ltr"
									/>
								</div>
							</div>
							<div class="field">
								<Label for="tf-weight" class="mb-1.5">الوزن المشمول (غرام)</Label>
								<div class="input">
									<Input
										id="tf-weight"
										name="weightIncludedG"
										type="number"
										min={0}
										max={100000}
										step={1}
										value={editCard.weightIncludedG}
										required
										dir="ltr"
									/>
								</div>
							</div>
							<div class="field full">
								<Label for="tf-extra" class="mb-1.5">أجرة الكيلو الإضافي (ج.م)</Label>
								<div class="input">
									<Input
										id="tf-extra"
										name="extraKgFee"
										type="number"
										min={0}
										max={1000000}
										step={1}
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
						<Button type="button" onclick={() => (editCard = null)} variant="outline">إلغاء</Button>
						<Button type="submit" variant="default">حفظ التعريفة</Button>
					</div>
				</form>
			</div>
		</div>
	{/if}
</AppShell>
