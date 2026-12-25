<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';
	import AppShell from '#lib/features/shell/AppShell.svelte';
	import { formatMoney } from '#lib/format.ts';

	type Verdict = {
		kind: 'match' | 'other_area' | 'unknown' | 'unlisted';
		matched: boolean;
		hit: string | null;
		unknown: string[];
		areaName: string;
		otherArea: { id: string; name: string; hit: string } | null;
		known: string[];
	};
	type FormState = {
		error?: string;
		code?: string;
		verdict?: Verdict | null;
		notice?: string;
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

	/** what the chosen area's street list says about the typed address, asked before the save */
	let verdict = $state<Verdict | null>(null);
	let streetName = $state('');
	let streetKind = $state<'street' | 'landmark'>('street');
	let overrideReason = $state('');
	let notice = $state('');
	let cForm: HTMLFormElement | undefined = $state();

	/** the chosen area's own streets: the address field's suggestions depend on the area */
	const areaStreets = $derived(areaId ? (data.streetsByArea[areaId] ?? []) : []);
	const addressMiss = $derived(verdict?.kind === 'unknown' || verdict?.kind === 'other_area');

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
			if (result.type !== 'success' || !result.data || typeof result.data !== 'object') return;
			const payload = result.data as { verdict?: Verdict | null; notice?: string };
			if (payload.verdict) verdict = payload.verdict;
			notice = payload.notice ?? '';
			streetName = '';
		};

	/**
	 * A refusal keeps the operator's typing on screen and shows the verdict that caused it.
	 * update() still runs, or the redirect to the waybill (and the error banner) never lands.
	 */
	let createKey = '';
	let creating = $state(false);
	const onCreate = ({ formData }: { formData: FormData }) => {
		if (!createKey) createKey = crypto.randomUUID();
		formData.set('idempotencyKey', createKey);
		creating = true;
		return async ({
			result,
			update
		}: {
			result: { type: string; data?: unknown };
			update: () => Promise<void>;
		}) => {
			creating = false;
			if (result.type === 'failure' && result.data && typeof result.data === 'object') {
				const payload = result.data as { verdict?: Verdict };
				if (payload.verdict) verdict = payload.verdict;
			}
			if (result.type === 'success' || result.type === 'redirect') createKey = '';
			await update();
		};
	};

	/**
	 * Ask for the fee whenever the three things that change it change, including while the operator
	 * is still typing: waiting for blur meant the box could show the price of the previous weight.
	 *
	 * The old quote is dropped the moment an input changes, not when the new one lands. The panel
	 * used to keep showing the previous total through the debounce and the request, so an operator
	 * who typed a COD amount and saved at once was shown the delivery fee alone (45) while the
	 * shipment was charged delivery plus the COD fee (85). A panel that shows nothing while it
	 * requotes cannot promise a number the shipment will not be charged.
	 */
	function requote() {
		quote = null;
		clearTimeout(qTimer);
		if (!areaId) return;
		qTimer = setTimeout(() => qForm?.requestSubmit(), 300);
	}

	const onQuote = ({ formData }: { formData: FormData }) => {
		// What this request quoted. If the inputs moved on while it was in flight, its answer
		// describes a shipment the operator is no longer entering, so it is dropped and the
		// requote already queued for the new inputs is the one that fills the panel.
		const field = (key: string) => {
			const value = formData.get(key);
			return typeof value === 'string' ? value : '';
		};
		const asked = `${field('areaId')}|${field('codAmount')}|${field('weightKg')}`;
		return ({ result }: { result: { type: string; data?: unknown } }) => {
			if (asked !== `${areaId}|${codAmount}|${weightKg}`) return;
			if (result.type === 'success' && result.data && typeof result.data === 'object') {
				const payload = result.data as { quote?: Quote };
				quote = payload.quote ?? null;
			} else {
				quote = null;
			}
		};
	};
</script>

<AppShell title="شحنة جديدة" crumb="التشغيل · الشحنات · جديدة" active="shipments">
	<div class="n-page">
		<div class="n-head">
			<h2>شحنة جديدة</h2>
			<span class="n-sub">تُسجَّل باسم فرع المنطقة، وتُطبع بوليصة الشحنة بعد الحفظ</span>
			<a class="n-back" href={resolve('/admin/shipments')}>إلى قائمة الشحنات</a>
		</div>

		{#if f?.error}
			<div class="n-banner" role="alert">{f.error}</div>
		{/if}

		<div class="n-cols">
			<form method="POST" action="?/create" class="n-form" use:enhance={onCreate}>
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
					<select
						name="areaId"
						bind:value={areaId}
						required
						onchange={() => {
							requote();
							askAboutAddress();
						}}
					>
						<option value="" disabled>اختر المنطقة</option>
						{#each data.areas as a (a.id)}
							<option value={a.id}>{a.name}</option>
						{/each}
					</select>
				</label>

				<div class="n-row">
					<label class="n-f">
						<span>اسم المستلم</span>
						<Input name="recipientName" bind:value={recipientName} required minlength={2} />
					</label>
					<label class="n-f">
						<span>الهاتف</span>
						<Input
							name="recipientPhone"
							bind:value={recipientPhone}
							required
							type="tel"
							dir="ltr"
							inputmode="tel"
							placeholder="01xxxxxxxxx"
						/>
					</label>
				</div>

				<label class="n-f">
					<span>العنوان</span>
					<Input
						name="recipientAddress"
						bind:value={recipientAddress}
						required
						minlength={3}
						list="area-streets"
						placeholder={areaId ? 'شارع أو معلم داخل المنطقة المختارة' : 'اختر المنطقة أولًا'}
						onblur={askAboutAddress}
					/>
					<datalist id="area-streets">
						{#each areaStreets as s (s.id)}
							<option value={s.name}></option>
						{/each}
					</datalist>
					{#if areaId && areaStreets.length > 0}
						<small class="n-hint">
							يُتحقق من العنوان مقابل شوارع المنطقة ومعالمها، لأن الرسوم تُحسب من تعريفتها:
							{areaStreets
								.slice(0, 6)
								.map((s) => s.name)
								.join('، ')}…
						</small>
					{:else if areaId}
						<small class="n-hint">
							لا قائمة شوارع لهذه المنطقة بعد، فلا يُتحقق من العنوان مقابلها.
						</small>
					{/if}
				</label>

				{#if addressMiss}
					<label class="n-f n-override">
						<span>سبب قبول العنوان كما هو</span>
						<Input
							name="addressOverride"
							bind:value={overrideReason}
							placeholder="مثال: الشارع جديد ولم يُضف إلى قائمة المنطقة بعد"
						/>
						<small class="n-hint">
							بدون سبب لن تُحفظ الشحنة: إما غيّر المنطقة، أو أضف الشارع إلى قائمتها من اللوحة
							الجانبية، أو اكتب السبب فيُسجَّل على الشحنة ويظهر على البوليصة.
						</small>
					</label>
				{/if}

				<div class="n-row">
					<label class="n-f">
						<span>مبلغ التحصيل (ج.م)</span>
						<Input name="codAmount" bind:value={codAmount} inputmode="numeric" oninput={requote} />
					</label>
					<label class="n-f">
						<span>الوزن (كجم)</span>
						<Input name="weightKg" bind:value={weightKg} inputmode="decimal" oninput={requote} />
					</label>
				</div>

				<label class="n-f">
					<span>مرجع التاجر</span>
					<Input name="orderRef" bind:value={orderRef} placeholder="RH-00000" dir="ltr" />
				</label>

				<div class="n-submit">
					<Button type="submit" variant="default" disabled={creating}>حفظ وطباعة البوليصة</Button>
					<Button href={resolve('/admin/shipments')} variant="outline">إلغاء</Button>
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
				{:else if areaId}
					<p class="n-note">جار حساب الرسوم من تعريفة المنطقة ومبلغ التحصيل والوزن الحاليين…</p>
				{:else}
					<p class="n-note">اختر المنطقة لعرض الرسوم. لا تُحفظ شحنة بلا تعريفة.</p>
				{/if}

				<div class="n-h2">العنوان والمنطقة</div>
				<form method="POST" action="?/checkAddress" bind:this={cForm} use:enhance={onCheck} hidden>
					<input type="hidden" name="areaId" value={areaId} />
					<input type="hidden" name="addressText" value={recipientAddress} />
				</form>
				{#if verdict?.kind === 'match'}
					<p class="n-verdict n-ok" role="status">
						العنوان داخل قائمة {verdict.areaName}{verdict.hit ? ` (${verdict.hit})` : ''}، والرسوم
						من تعريفتها.
					</p>
				{:else if verdict?.kind === 'other_area' && verdict.otherArea}
					<p class="n-verdict n-warn" role="alert">
						العنوان يبدو في {verdict.otherArea.name} ({verdict.otherArea.hit}) لا في
						{verdict.areaName}. غيّر المنطقة حتى تُسعَّر الشحنة بتعريفة مكانها، أو اكتب سبب القبول كما
						هو.
					</p>
				{:else if verdict?.kind === 'unknown'}
					<p class="n-verdict n-warn" role="alert">
						العنوان لا يحتوي شارعًا أو معلمًا في قائمة {verdict.areaName}{verdict.unknown.length
							? ` (غير المعروف: ${verdict.unknown.join('، ')})`
							: ''}. أضف الشارع إلى القائمة إن كان فيها فعلًا، أو اكتب سبب القبول كما هو.
					</p>
				{:else if verdict?.kind === 'unlisted'}
					<p class="n-verdict" role="status">
						لا قائمة شوارع لـ{verdict.areaName} بعد، فالعنوان غير مُتحقق منه مقابل المنطقة.
					</p>
				{:else}
					<p class="n-note">اختر المنطقة واكتب العنوان ليُتحقق منه مقابل شوارعها ومعالمها.</p>
				{/if}
				{#if notice}
					<p class="n-verdict n-ok" role="status">{notice}</p>
				{/if}
				{#if areaId}
					<form method="POST" action="?/addStreet" class="n-add" use:enhance={onAddStreet}>
						<input type="hidden" name="areaId" value={areaId} />
						<input type="hidden" name="addressText" value={recipientAddress} />
						<label class="n-f">
							<span>إضافة شارع أو معلم إلى قائمة المنطقة</span>
							<Input name="streetName" bind:value={streetName} placeholder="اسم الشارع أو المعلم" />
						</label>
						<div class="n-row">
							<select name="streetKind" bind:value={streetKind} aria-label="النوع">
								<option value="street">شارع</option>
								<option value="landmark">معلم</option>
							</select>
							<Button type="submit" variant="outline">إضافة إلى المنطقة</Button>
						</div>
					</form>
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
	/* native select matches the Input fields beside it */
	.n-f select {
		height: var(--field-h);
		font: inherit;
		font-size: 15px;
		background: var(--card);
		color: var(--tx-1);
		border: 1px solid var(--input);
		border-radius: var(--field-radius);
		padding-inline: var(--field-pad);
	}
	.n-f select:focus-visible {
		border-color: var(--ring);
		box-shadow: 0 0 0 3px color-mix(in oklab, var(--ring) 50%, transparent);
		outline: none;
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
		background: var(--brand-accent);
		border-color: var(--brand-accent);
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
		font-size: 13.5px;
		line-height: 1.7;
		color: var(--tx-3);
	}
	.n-hint {
		font-size: 13.5px;
		line-height: 1.7;
		color: var(--tx-3);
	}
	.n-override input {
		border-color: var(--st-fail);
	}
	.n-verdict {
		margin: 0;
		font-size: var(--fs-meta);
		line-height: 1.7;
		color: var(--tx-2);
	}
	.n-warn {
		color: var(--st-fail-tx);
	}
	.n-add {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.n-add select {
		height: var(--field-h);
		font: inherit;
		font-size: 15px;
		background: var(--card);
		color: var(--tx-1);
		border: 1px solid var(--input);
		border-radius: var(--field-radius);
		padding-inline: var(--field-pad);
	}
	.n-add select:focus-visible {
		border-color: var(--ring);
		box-shadow: 0 0 0 3px color-mix(in oklab, var(--ring) 50%, transparent);
		outline: none;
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
