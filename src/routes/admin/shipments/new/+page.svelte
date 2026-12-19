<script lang="ts">
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';
	import AppShell from '#lib/components/AppShell.svelte';
	import { formatMoney } from '#lib/format.ts';
	import { press } from '#lib/motion.ts';

	type Verdict = {
		matched: boolean;
		hit: string | null;
		unknown: string[];
		areaName: string;
		known: string[];
	};
	type FormState = {
		error?: string;
		code?: string;
		verdict?: Verdict;
		quote?: {
			lines: { key: string; label: string; amount: number }[];
			totalFee: number;
			codAmount: number;
		};
	} | null;

	let { data, form }: Omit<PageProps, 'form'> & { form: FormState } = $props();

	const f = $derived(form);

	let merchantId = $state('');
	let areaId = $state('');
	let recipientName = $state('');
	let recipientPhone = $state('');
	let recipientAddress = $state('');
	let codAmount = $state('0');
	let weightKg = $state('0.5');
	let orderRef = $state('');
	type Quote = NonNullable<NonNullable<FormState>['quote']>;
	let quote = $state<Quote | null>(null);

	let qForm: HTMLFormElement | undefined = $state();
	let qTimer: ReturnType<typeof setTimeout> | undefined;

	/** what the chosen area's list says about the typed address, asked before the save */
	let verdict = $state<Verdict | null>(null);
	let streetName = $state('');
	let streetKind = $state<'street' | 'landmark'>('street');
	let overrideReason = $state('');
	let notice = $state('');

	let cForm: HTMLFormElement | undefined = $state();

	function askAboutAddress() {
		if (!areaId || recipientAddress.trim().length < 3) {
			verdict = null;
			return;
		}
		cForm?.requestSubmit();
	}

	const onCheck =
		() =>
		({ result }: { result: { type: string; data?: unknown } }) => {
			if (result.type === 'success' && result.data && typeof result.data === 'object') {
				const payload = result.data as { verdict?: Verdict | null };
				verdict = payload.verdict ?? null;
			}
		};

	const onAddStreet =
		() =>
		({ result }: { result: { type: string; data?: unknown } }) => {
			if (result.type !== 'success' || !result.data || typeof result.data !== 'object') {
				notice = '';
				return;
			}
			const payload = result.data as { verdict?: Verdict | null; notice?: string };
			verdict = payload.verdict ?? verdict;
			notice = payload.notice ?? '';
			streetName = '';
		};

	/** A refusal keeps the operator's typing on screen and shows the verdict that caused it. */
	const onCreate =
		() =>
		({ result }: { result: { type: string; data?: unknown } }) => {
			if (result.type !== 'failure' || !result.data || typeof result.data !== 'object') return;
			const payload = result.data as { verdict?: Verdict };
			if (payload.verdict) verdict = payload.verdict;
		};

	/**
	 * Ask for the fee whenever the three things that change it change, including while the operator
	 * is still typing: waiting for blur meant the box could show the price of the previous weight.
	 */
	function requote() {
		if (!areaId) {
			quote = null;
			return;
		}
		clearTimeout(qTimer);
		qTimer = setTimeout(() => qForm?.requestSubmit(), 300);
	}

	const onQuote =
		() =>
		({ result }: { result: { type: string; data?: unknown } }) => {
			if (result.type === 'success' && result.data && typeof result.data === 'object') {
				const payload = result.data as { quote?: Quote };
				quote = payload.quote ?? null;
			} else {
				quote = null;
			}
		};
</script>

<AppShell title="شحنة جديدة" crumb="التشغيل · الشحنات · جديدة" active="shipments">
	<div class="n-page">
		<div class="n-head">
			<h2>شحنة جديدة</h2>
			<span class="n-sub">تُسجَّل باسم فرع المنطقة، وتُطبع بوليصة الشحنة بعد الحفظ</span>
			<a class="n-back" href={resolve('/admin/shipments')} use:press>إلى قائمة الشحنات</a>
		</div>

		{#if f?.error}
			<div class="n-banner" role="alert">{f.error}</div>
		{/if}

		<div class="n-cols">
			<form method="POST" action="?/create" class="n-form">
				<div class="n-h2">بيانات الشحنة</div>

				<label class="n-f">
					<span>التاجر</span>
					<select name="merchantId" bind:value={merchantId} required>
						<option value="" disabled>اختر التاجر</option>
						{#each data.merchants as m (m.id)}
							<option value={m.id}>{m.name} · {m.code}</option>
						{/each}
					</select>
				</label>

				<label class="n-f">
					<span>المنطقة</span>
					<select name="areaId" bind:value={areaId} required onchange={requote}>
						<option value="" disabled>اختر المنطقة</option>
						{#each data.areas as a (a.id)}
							<option value={a.id}>{a.name}</option>
						{/each}
					</select>
				</label>

				<div class="n-row">
					<label class="n-f">
						<span>اسم المستلم</span>
						<input name="recipientName" bind:value={recipientName} required minlength="2" />
					</label>
					<label class="n-f">
						<span>الهاتف</span>
						<input
							name="recipientPhone"
							bind:value={recipientPhone}
							required
							inputmode="tel"
							placeholder="01xxxxxxxxx"
						/>
					</label>
				</div>

				<label class="n-f">
					<span>العنوان</span>
					<input name="recipientAddress" bind:value={recipientAddress} required minlength="3" />
				</label>

				<div class="n-row">
					<label class="n-f">
						<span>مبلغ التحصيل (ج.م)</span>
						<input name="codAmount" bind:value={codAmount} inputmode="numeric" onchange={requote} />
					</label>
					<label class="n-f">
						<span>الوزن (كجم)</span>
						<input name="weightKg" bind:value={weightKg} inputmode="decimal" onchange={requote} />
					</label>
				</div>

				<label class="n-f">
					<span>مرجع التاجر</span>
					<input name="orderRef" bind:value={orderRef} placeholder="RH-00000" />
				</label>

				<div class="n-submit">
					<button class="n-btn n-a" type="submit" use:press>حفظ وطباعة البوليصة</button>
					<a class="n-btn" href={resolve('/admin/shipments')}>إلغاء</a>
				</div>
			</form>

			<aside class="n-side">
				<div class="n-h2">السعر قبل الحفظ</div>
				<form method="POST" action="?/quote" bind:this={qForm} use:enhance={onQuote} hidden>
					<input type="hidden" name="areaId" value={areaId} />
					<input type="hidden" name="codAmount" value={codAmount} />
					<input type="hidden" name="weightKg" value={weightKg} />
				</form>
				{#if quote}
					<dl class="n-q">
						{#each quote.lines as line (line.key)}
							<div>
								<dt>{line.label}</dt>
								<dd><bdi>{formatMoney(line.amount)}</bdi></dd>
							</div>
						{/each}
						<div class="n-total">
							<dt>إجمالي الرسوم</dt>
							<dd><bdi>{formatMoney(quote.totalFee)}</bdi></dd>
						</div>
					</dl>
					<p class="n-note">
						الرسوم محسوبة من تعريفة المنطقة الحالية. البوليصة تحمل لقطة السعر، فلا يتغير مبلغ الشحنة
						إذا تغيرت التعريفة بعدها.
					</p>
				{:else}
					<p class="n-note">اختر المنطقة لعرض الرسوم. لا تُحفظ شحنة بلا تعريفة.</p>
				{/if}
			</aside>
		</div>
	</div>
</AppShell>

<style>
	.n-page {
		flex: 1;
		min-height: 0;
		overflow: auto;
		padding: 0 0 24px;
	}
	.n-head {
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 12px 20px 11px;
		border-bottom: 1px solid var(--line-1);
	}
	.n-head h2 {
		font-size: var(--fs-h1);
		font-weight: 500;
		margin: 0;
	}
	.n-sub {
		font-size: var(--fs-meta);
		color: var(--tx-3);
	}
	.n-back {
		margin-inline-start: auto;
		font-size: var(--fs-meta);
		color: var(--tx-3);
		text-decoration: none;
		border-bottom: 1px solid transparent;
	}
	.n-back:hover {
		color: var(--tx-1);
		border-bottom-color: var(--line-3);
	}
	.n-banner {
		margin: 12px 20px 0;
		padding: 8px 12px;
		border: 1px solid var(--st-fail);
		color: var(--st-fail-tx);
		font-size: var(--fs-meta);
	}
	.n-cols {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 320px;
		gap: 20px;
		padding: 16px 20px 0;
	}
	.n-form {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.n-h2 {
		font-size: var(--fs-meta);
		color: var(--tx-3);
		padding-bottom: 6px;
		border-bottom: 1px solid var(--line-1);
	}
	.n-row {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 12px;
	}
	.n-f {
		display: flex;
		flex-direction: column;
		gap: 5px;
	}
	.n-f span {
		font-size: var(--fs-meta);
		color: var(--tx-3);
	}
	.n-f input,
	.n-f select {
		font: inherit;
		font-size: var(--fs-body);
		background: none;
		color: var(--tx-1);
		border: 1px solid var(--line-2);
		padding: 7px 9px;
	}
	.n-f input:focus,
	.n-f select:focus {
		outline: 1px solid var(--accent);
		outline-offset: -1px;
	}
	.n-submit {
		display: flex;
		gap: 8px;
		padding-top: 6px;
	}
	.n-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font: inherit;
		font-size: var(--fs-meta);
		padding: 7px 12px;
		border: 1px solid var(--line-2);
		background: none;
		color: var(--tx-2);
		text-decoration: none;
		cursor: pointer;
	}
	.n-btn:hover {
		color: var(--tx-1);
		border-color: var(--line-3);
	}
	.n-a {
		color: var(--accent-ink);
		background: var(--accent);
		border-color: var(--accent);
	}
	.n-side {
		border: 1px solid var(--line-1);
		padding: 12px;
		align-self: start;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.n-q {
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.n-q div {
		display: flex;
		justify-content: space-between;
		gap: 10px;
		font-size: var(--fs-meta);
	}
	.n-q dt {
		color: var(--tx-3);
	}
	.n-q dd {
		margin: 0;
		font-family: var(--f-mono);
		color: var(--tx-1);
	}
	.n-total {
		border-top: 1px solid var(--line-1);
		padding-top: 6px;
	}
	.n-total dt {
		color: var(--tx-1);
	}
	.n-note {
		margin: 0;
		font-size: 11px;
		line-height: 1.7;
		color: var(--tx-3);
	}
	@media (max-width: 900px) {
		.n-cols {
			grid-template-columns: 1fr;
			padding: 12px;
		}
		.n-row {
			grid-template-columns: 1fr;
		}
	}
</style>
