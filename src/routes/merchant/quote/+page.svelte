<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import MerchantShell from '#lib/components/MerchantShell.svelte';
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
	<title>حاسبة السعر · شركة النور للتوصيل</title>
</svelte:head>

<MerchantShell merchantName={data.merchantName} active="quote">
	<div class="page">
		<div class="phead">
			<div>
				<h2>حاسبة تكلفة التوصيل</h2>
				<div class="sub">
					قدّر أجرة الشحن قبل إنشائه وفق التعريفة الحالية: أجرة الأساس + الوزن الإضافي + عمولة
					التحصيل.
				</div>
			</div>
			<div class="act">
				<a class="btn" href={resolve('/merchant/rates')}>عرض التعريفة</a>
			</div>
		</div>

		{#if f && !f.ok}
			<div class="banner danger" role="alert" style="margin-bottom:12px">
				<div>{f.error}</div>
			</div>
		{/if}

		<div class="split" style="align-items:start">
			<section class="card">
				<div class="card-hd">
					<h3>بيانات الشحنة</h3>
				</div>
				<div class="card-bd">
					<form method="POST" action="?/quote" use:enhance>
						<div class="form-grid">
							<div class="field full">
								<label class="lb" for="q-area">منطقة التوصيل</label>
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
											الأجرة الأساسية لهذه المنطقة {formatNumber(selectedArea.baseFee)} د.ع.
										{:else}
											لم تُحدَّد تعريفة لهذه المنطقة بعد — اختر منطقة أخرى.
										{/if}
									</div>
								{/if}
							</div>
							<div class="field">
								<label class="lb" for="q-cod">مبلغ التحصيل عند الاستلام (د.ع)</label>
								<div class="input">
									<input
										id="q-cod"
										name="codAmount"
										type="number"
										min="0"
										max="100000000"
										step="1"
										placeholder="0"
										bind:value={codAmount}
										required
										dir="ltr"
									/>
								</div>
								<div class="hint">0 إذا كانت الشحنة بلا تحصيل.</div>
							</div>
							<div class="field">
								<label class="lb" for="q-weight">وزن الشحنة (غرام)</label>
								<div class="input">
									<input
										id="q-weight"
										name="weightGrams"
										type="number"
										min="1"
										max="100000"
										step="1"
										bind:value={weightGrams}
										required
										dir="ltr"
									/>
								</div>
								<div class="hint">مثال: 500 غرام.</div>
							</div>
						</div>
						<div class="modal-ft" style="padding:14px 0 0;border-top:0">
							<button class="btn pri" type="submit">احسب التكلفة</button>
						</div>
					</form>
				</div>
			</section>

			<section class="card">
				<div class="card-hd">
					<h3>النتيجة</h3>
					{#if success}
						<div class="r"><span class="tag">{success.areaName} · {success.city}</span></div>
					{/if}
				</div>
				<div class="card-bd">
					{#if success}
						<div class="kv" style="border-bottom:0">
							<dt>التعريفة</dt>
							<dd>أساسية {formatNumber(success.rate.baseFee)} د.ع</dd>
						</div>
						<div class="kv">
							<dt>الوزن المشمول</dt>
							<dd>{formatNumber(success.rate.weightIncludedG)} غ</dd>
						</div>
						<div class="kv">
							<dt>الكيلو الإضافي</dt>
							<dd>{formatNumber(success.rate.extraKgFee)} د.ع</dd>
						</div>
						<div class="kv">
							<dt>عمولة التحصيل</dt>
							<dd>{pct(success.rate.codFeeBps)}</dd>
						</div>
						<div class="kv">
							<dt>مبلغ التحصيل</dt>
							<dd>{formatNumber(success.codAmount)} د.ع</dd>
						</div>
						<div class="kv" style="border-bottom:0">
							<dt>الوزن المُدخل</dt>
							<dd>{formatNumber(success.weightGrams)} غ</dd>
						</div>

						<table class="tbl" style="margin-top:10px">
							<tbody>
								{#each success.quote.lines as line (line.key)}
									<tr>
										<td>{line.label}</td>
										<td class="ta-end">{formatNumber(line.amount)} د.ع</td>
									</tr>
								{/each}
							</tbody>
						</table>

						<div
							class="banner ok"
							style="margin-top:12px;display:flex;justify-content:space-between;align-items:center"
						>
							<div class="b">إجمالي أجرة التوصيل</div>
							<div class="b">
								{formatNumber(success.quote.totalFee)}
								<span style="font-size:11px;font-weight:400">د.ع</span>
							</div>
						</div>
						<div class="hint" style="margin-top:10px">
							أجرة الإرجاع عند تعذر التسليم: {formatNumber(success.quote.returnFee)} د.ع (لا تدخل ضمن
							الأجرة الأساسية). تُحفظ هذه القيم كلقطة سعر عند إنشاء الشحنة.
						</div>
					{:else}
						<div class="empty">
							اختر المنطقة وأدخل مبلغ التحصيل والوزن ثم اضغط «احسب التكلفة» لعرض التفصيل.
						</div>
					{/if}
				</div>
			</section>
		</div>
	</div>
</MerchantShell>
