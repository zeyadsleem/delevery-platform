<script lang="ts">
	import { Label } from '#lib/components/ui/label/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import MerchantShell from '#lib/features/shell/MerchantShell.svelte';
	import { formatNumber } from '#lib/format.ts';
	import type { Quote, RateCardInput } from '#lib/server/domain/pricing.ts';

	let { data, form }: PageProps = $props();
	type QuoteSuccess = {
		ok: true;
		quote: Quote;
		areaId: string;
		areaName: string;
		city: string;
		rate: RateCardInput;
		codAmount: number;
		weightGrams: number;
	};
	type FormState = ({ error: string; code?: string; ok?: false } | QuoteSuccess) | null;
	const f = $derived(form as FormState);

	const areas = $derived(data.areas);
	const success = $derived(f && f.ok ? f : null);

	let areaId = $state('');
	let codAmount = $state<number | string>('');
	let weightGrams = $state<number | string>(500);

	const selectedArea = $derived(areas.find((a) => a.areaId === areaId) ?? null);

	const pct = (bps: number) => `${(bps / 100).toFixed(2)}%`;
</script>

<svelte:head>
	<title>حاسبة السعر · وصل</title>
</svelte:head>

<MerchantShell merchantName={data.merchantName} active="quote">
	<div class="page">
		<div class="phead">
			<div>
				<h2>حاسبة تكلفة التوصيل</h2>
				<div class="sub">وفق التعريفة الحالية</div>
			</div>
			<div class="act">
				<Button href={resolve('/merchant/rates')} variant="outline">عرض التعريفة</Button>
			</div>
		</div>

		{#if f && !f.ok}
			<div class="banner danger" role="alert" style="margin-bottom:12px">
				<div>{f.error}</div>
			</div>
		{/if}

		<div class="split" style="align-items:start">
			<Card.Root>
				<Card.Header>
					<h3>بيانات الشحنة</h3>
				</Card.Header>
				<Card.Content>
					<form method="POST" action="?/quote" use:enhance>
						<div class="form-grid">
							<div class="field full">
								<Label for="q-area" class="mb-1.5">منطقة التوصيل</Label>
								<div class="input">
									<select id="q-area" name="areaId" bind:value={areaId} required>
										<option value="">اختر المنطقة</option>
										{#each areas as a (a.areaId)}
											<option value={a.areaId} disabled={!a.hasCard}>
												{a.areaName} · {a.city}{a.hasCard ? '' : ' (بلا تعريفة)'}
											</option>
										{/each}
									</select>
								</div>
								{#if selectedArea}
									<div class="hint">
										{#if selectedArea.hasCard}
											الأجرة الأساسية لهذه المنطقة {formatNumber(selectedArea.baseFee)} ج.م.
										{:else}
											لا توجد تعريفة لهذه المنطقة بعد — اختر منطقة أخرى.
										{/if}
									</div>
								{/if}
							</div>
							<div class="field">
								<Label for="q-cod" class="mb-1.5">مبلغ التحصيل عند الاستلام (ج.م)</Label>
								<div class="input">
									<Input
										id="q-cod"
										name="codAmount"
										type="number"
										min={0}
										max={100000000}
										step={1}
										placeholder="0"
										bind:value={codAmount}
										required
										dir="ltr"
									/>
								</div>
								<div class="hint">0 إذا كانت الشحنة بلا تحصيل.</div>
							</div>
							<div class="field">
								<Label for="q-weight" class="mb-1.5">وزن الشحنة (غرام)</Label>
								<div class="input">
									<Input
										id="q-weight"
										name="weightGrams"
										type="number"
										min={1}
										max={100000}
										step={1}
										bind:value={weightGrams}
										required
										dir="ltr"
									/>
								</div>
								<div class="hint">مثال: 500 غرام.</div>
							</div>
						</div>
						<div class="modal-ft" style="padding:14px 0 0;border-top:0">
							<Button type="submit" variant="default">احسب التكلفة</Button>
						</div>
					</form>
				</Card.Content>
			</Card.Root>

			<Card.Root>
				<Card.Header>
					<h3>النتيجة</h3>
					{#if success}
						<div class="r"><span class="tag">{success.areaName} · {success.city}</span></div>
					{/if}
				</Card.Header>
				<Card.Content>
					{#if success}
						<div class="kv" style="border-bottom:0">
							<dt>التعريفة</dt>
							<dd>أساسية {formatNumber(success.rate.baseFee)} ج.م</dd>
						</div>
						<div class="kv">
							<dt>الوزن المشمول</dt>
							<dd>{formatNumber(success.rate.weightIncludedG)} غ</dd>
						</div>
						<div class="kv">
							<dt>الكيلو الإضافي</dt>
							<dd>{formatNumber(success.rate.extraKgFee)} ج.م</dd>
						</div>
						<div class="kv">
							<dt>عمولة التحصيل</dt>
							<dd>{pct(success.rate.codFeeBps)}</dd>
						</div>
						<div class="kv">
							<dt>مبلغ التحصيل</dt>
							<dd>{formatNumber(success.codAmount)} ج.م</dd>
						</div>
						<div class="kv" style="border-bottom:0">
							<dt>الوزن المدخل</dt>
							<dd>{formatNumber(success.weightGrams)} غ</dd>
						</div>

						<Table.Root style="margin-top:10px">
							<Table.Body>
								{#each success.quote.lines as line (line.key)}
									<Table.Row>
										<Table.Cell>{line.label}</Table.Cell>
										<Table.Cell class="ta-end">{formatNumber(line.amount)} ج.م</Table.Cell>
									</Table.Row>
								{/each}
							</Table.Body>
						</Table.Root>

						<div
							class="banner ok"
							style="margin-top:12px;display:flex;justify-content:space-between;align-items:center"
						>
							<div class="b">إجمالي أجرة التوصيل</div>
							<div class="b">
								{formatNumber(success.quote.totalFee)}
								<span style="font-size: 13.5px;font-weight:400">ج.م</span>
							</div>
						</div>
						<div class="hint" style="margin-top:10px">
							أجرة الإرجاع عند تعذر التسليم: {formatNumber(success.quote.returnFee)} ج.م (لا تدخل ضمن
							الأجرة الأساسية). يتم حفظ هذه القيم كلقطة سعر عند إنشاء الشحنة.
						</div>
					{:else}
						<div class="empty">اختر المنطقة وأدخل التحصيل والوزن.</div>
					{/if}
				</Card.Content>
			</Card.Root>
		</div>
	</div>
</MerchantShell>
