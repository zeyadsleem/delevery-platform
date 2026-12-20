<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import {
		baghdadDateKey,
		formatDateTime,
		formatDayMonth,
		formatLongDateAr,
		formatMoney,
		formatTime
	} from '#lib/format.ts';

	let { data }: PageProps = $props();
	const tracking = $derived(data.tracking);

	const REFRESH_MS = 20_000;

	let now = $state(Date.now());

	// refresh while the page is in front of someone; a hidden tab costs nothing
	$effect(() => {
		const tick = () => {
			if (document.visibilityState !== 'visible') return;
			now = Date.now();
			void invalidateAll();
		};
		const timer = setInterval(tick, REFRESH_MS);
		return () => clearInterval(timer);
	});

	type Kind = 'wait' | 'move' | 'done' | 'fail';

	function kindOf(status: string): Kind {
		if (status === 'delivered') return 'done';
		if (
			['failed_delivery', 'returned_to_branch', 'out_for_return', 'returned', 'cancelled'].includes(
				status
			)
		)
			return 'fail';
		if (['out_for_delivery', 'in_transit', 'picked_up'].includes(status)) return 'move';
		return 'wait';
	}

	/** What the recipient should expect next, in their words rather than the operator's. */
	function nextStep(status: string, codAmount: number): string {
		switch (status) {
			case 'registered':
				return 'لم نستلمها من التاجر بعد. سيظهر تحديث هنا عند استلامها.';
			case 'picked_up':
				return 'استلمناها من التاجر، وهي في طريقها إلى الفرع.';
			case 'at_branch':
				return 'في الفرع الآن، وسيتم تجهيزها للتوصيل.';
			case 'in_transit':
				return 'في الطريق إلى فرع الوجهة.';
			case 'arrived_branch':
				return 'وصلت فرع الوجهة، وسيتم إسنادها إلى مندوب.';
			case 'out_for_delivery':
				return codAmount > 0
					? 'مع المندوب الآن. جهز مبلغ التحصيل نقدا عند الاستلام.'
					: 'مع المندوب الآن، وفي طريقها إليك.';
			case 'delivered':
				return 'وصلت الشحنة. لا خطوة متبقية.';
			case 'failed_delivery':
				return 'تعذر التسليم في المحاولة الأخيرة. تواصل معنا أو مع التاجر لتحديد الخطوة التالية.';
			case 'returned_to_branch':
				return 'أعيدت إلى الفرع، وسيتم تحديد موعد توصيل جديد أو إرجاعها إلى التاجر.';
			case 'out_for_return':
				return 'في طريق الإرجاع إلى التاجر.';
			case 'returned':
				return 'تم إرجاعها إلى التاجر. تواصل مع التاجر لأي استفسار.';
			case 'cancelled':
				return 'تم إلغاء الشحنة. تواصل مع التاجر لأي استفسار.';
			default:
				return 'آخر تحديث لحالة الشحنة أدناه.';
		}
	}

	function whenLabel(at: number, ref: number): string {
		const key = baghdadDateKey(at);
		const today = baghdadDateKey(ref);
		const prefix =
			key === today
				? 'اليوم'
				: key === baghdadDateKey(ref - 86_400_000)
					? 'أمس'
					: formatDayMonth(at);
		return `${prefix} · ${formatTime(at)}`;
	}

	const kind = $derived(tracking ? kindOf(tracking.status) : 'wait');
	const next = $derived(tracking ? nextStep(tracking.status, tracking.codAmount) : '');
	const lastAt = $derived(
		tracking && tracking.timeline.length > 0
			? tracking.timeline[tracking.timeline.length - 1].at
			: 0
	);
</script>

<svelte:head>
	<title>{tracking ? `الشحنة ${tracking.code}` : 'شحنة غير موجودة'} · شركة النور للتوصيل</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="ptk">
	<header class="ptk-bar">
		<span class="ptk-mark" aria-hidden="true">ن</span>
		<div class="ptk-who">
			<b>شركة النور للتوصيل</b>
			<span>متابعة الشحنة</span>
		</div>
		<a class="ptk-link" href={resolve('/track')}>شحنة أخرى</a>
	</header>

	<main class="ptk-main">
		{#if !tracking}
			<section class="ptk-miss">
				<h1>لم نعثر على الشحنة</h1>
				<p>تأكد من مسح رمز المتابعة أو إدخاله كما هو، أو اطلب الرابط من التاجر.</p>
				<a class="ptk-go" href={resolve('/track')}>متابعة شحنة أخرى</a>
			</section>
		{:else}
			<section class="ptk-band">
				<div class="ptk-band-top">
					<span class="ptk-st ptk-st-{kind}"><i aria-hidden="true"></i>{tracking.statusLabel}</span>
					<span class="ptk-ids">
						<span class="mono">{tracking.token}</span>
						<span class="ptk-sep" aria-hidden="true">·</span>
						<span class="mono">{tracking.code}</span>
					</span>
				</div>
				<p class="ptk-next" aria-live="polite">{next}</p>
				<div class="ptk-stamp">
					{#if tracking.deliveredAt}
						<span>تم التسليم <span class="mono">{formatDateTime(tracking.deliveredAt)}</span></span>
					{:else if lastAt > 0}
						<span>آخر تحديث <span class="mono">{formatDateTime(lastAt)}</span></span>
					{/if}
					<span class="ptk-auto">تتحدث تلقائيا</span>
				</div>
			</section>

			<div class="ptk-grid">
				<section class="ptk-pane">
					<h2>رحلة الشحنة</h2>
					<ol class="ptk-tl">
						{#each tracking.timeline as step, i (step.status + ':' + step.at)}
							{@const current = i === tracking.timeline.length - 1}
							<li
								class:ptk-now={current}
								class:ptk-end={current && kind === 'done'}
								class:ptk-stop={current && kind === 'fail'}
							>
								<span class="ptk-tl-dot" aria-hidden="true"></span>
								<div class="ptk-tl-body">
									<div class="ptk-tl-row">
										<h3>{step.label}</h3>
										<span class="ptk-when">{whenLabel(step.at, now)}</span>
									</div>
									{#if step.note}
										<p>{step.note}</p>
									{/if}
								</div>
							</li>
						{/each}
					</ol>
				</section>

				<aside class="ptk-side">
					<section class="ptk-facts">
						<h2>بيانات الشحنة</h2>
						<dl>
							<div>
								<dt>التاريخ</dt>
								<dd>{formatLongDateAr(tracking.deliveredAt ?? tracking.createdAt)}</dd>
							</div>
							<div>
								<dt>المنطقة</dt>
								<dd>{tracking.areaLabel || '—'}</dd>
							</div>
							<div>
								<dt>مبلغ التحصيل</dt>
								<dd>
									{#if tracking.codAmount > 0}
										<span class="mono ptk-money">{formatMoney(tracking.codAmount)}</span>
										<span class="ptk-sub">نقدا عند الاستلام</span>
									{:else}
										بدون تحصيل
									{/if}
								</dd>
							</div>
							<div>
								<dt>التاجر</dt>
								<dd>
									{tracking.merchantName || '—'}
									{#if tracking.orderRef}
										<span class="ptk-sub">طلب <span class="mono">{tracking.orderRef}</span></span>
									{/if}
								</dd>
							</div>
						</dl>
					</section>

					<section class="ptk-help">
						<h2>تحتاج مساعدة؟</h2>
						<p>
							تواصل مع التاجر الذي أرسل لك الشحنة {#if tracking.merchantName}
								({tracking.merchantName}){/if}، واذكر رمز المتابعة
							<span class="mono">{tracking.token}</span>.
						</p>
					</section>

					<p class="ptk-privacy">
						تعرض هذه الصفحة حالة الشحنة ومراحلها فقط: بلا اسم مندوب وبلا عنوان كامل.
					</p>
				</aside>
			</div>
		{/if}
	</main>

	<footer class="ptk-foot">
		<span>شركة النور للتوصيل · القاهرة</span>
		<span class="ptk-sep" aria-hidden="true">·</span>
		<span>للاستفسار تواصل مع التاجر</span>
	</footer>
</div>

<style>
	.ptk {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		background: var(--bg);
		color: var(--tx-1);
		font-family: var(--f-ar);
	}

	.ptk-bar {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0 16px;
		min-height: 52px;
		background: var(--bg-2);
		border-bottom: 1px solid var(--line-1);
		position: sticky;
		top: 0;
		z-index: 5;
	}
	.ptk-mark {
		width: 26px;
		height: 26px;
		display: grid;
		place-items: center;
		background: var(--accent);
		color: var(--accent-ink);
		font-size: 13px;
		font-weight: 600;
		flex: none;
	}
	.ptk-who {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}
	.ptk-who b {
		font-size: 12.5px;
		font-weight: 600;
	}
	.ptk-who span {
		font-size: 10.5px;
		color: var(--tx-2);
	}
	.ptk-link {
		margin-inline-start: auto;
		font-size: 11px;
		color: var(--tx-2);
		text-decoration: none;
		border-bottom: 1px solid var(--line-2);
		padding-bottom: 1px;
		white-space: nowrap;
	}
	.ptk-link:hover {
		color: var(--tx-1);
		border-color: var(--tx-2);
	}

	.ptk-main {
		flex: 1;
		width: 100%;
		max-width: 1000px;
		margin: 0 auto;
		padding: 0 16px 32px;
	}

	/* status band: rules above and below, no box */
	.ptk-band {
		padding: 18px 0 12px;
		border-bottom: 1px solid var(--line-1);
	}
	.ptk-band-top {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 10px 14px;
	}
	.ptk-st {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		font-size: 17px;
		font-weight: 600;
		line-height: 1.3;
	}
	.ptk-st i {
		width: 10px;
		height: 10px;
		display: block;
		flex: none;
	}
	.ptk-st-wait i {
		border: 1px solid var(--tx-2);
	}
	.ptk-st-move {
		color: var(--st-move-tx);
	}
	.ptk-st-move i {
		background: var(--st-move);
	}
	.ptk-st-done {
		color: var(--tx-1);
	}
	.ptk-st-done i {
		border: 1px solid var(--st-ok);
		border-radius: 50%;
		box-shadow:
			inset 0 0 0 2px var(--bg),
			inset 0 0 0 5px var(--st-ok);
	}
	.ptk-st-fail {
		color: var(--st-fail-tx);
	}
	.ptk-st-fail i {
		background: var(--st-fail);
		clip-path: polygon(
			45% 0,
			55% 0,
			55% 45%,
			100% 45%,
			100% 55%,
			55% 55%,
			55% 100%,
			45% 100%,
			45% 55%,
			0 55%,
			0 45%,
			45% 45%
		);
	}
	.ptk-ids {
		margin-inline-start: auto;
		display: inline-flex;
		align-items: center;
		gap: 7px;
		font-size: 11px;
		color: var(--tx-2);
	}
	.ptk-sep {
		color: var(--tx-3);
	}
	.ptk-next {
		margin: 8px 0 0;
		font-size: 14px;
		line-height: 1.7;
		max-width: 62ch;
	}
	.ptk-stamp {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px 10px;
		margin-top: 10px;
		font-size: 11px;
		color: var(--tx-2);
	}
	.ptk-auto {
		border: 1px solid var(--line-2);
		padding: 2px 7px;
		font-size: 10px;
		white-space: nowrap;
	}

	.ptk-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 320px;
		align-items: start;
	}
	.ptk-pane {
		padding-block-start: 18px;
		padding-inline-end: 20px;
		min-width: 0;
	}
	.ptk-side {
		padding: 18px 20px 0;
		border-inline-start: 1px solid var(--line-1);
		display: flex;
		flex-direction: column;
		gap: 20px;
		min-width: 0;
	}

	h2 {
		margin: 0 0 10px;
		padding-bottom: 7px;
		border-bottom: 1px solid var(--line-2);
		font-size: 11px;
		font-weight: 600;
		color: var(--tx-2);
	}

	.ptk-tl {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.ptk-tl li {
		display: grid;
		grid-template-columns: 14px minmax(0, 1fr);
		gap: 10px;
		position: relative;
		padding-bottom: 15px;
	}
	.ptk-tl li::before {
		content: '';
		position: absolute;
		inset-inline-start: 3px;
		top: 13px;
		bottom: 0;
		width: 1px;
		background: var(--line-2);
	}
	.ptk-tl li:last-child {
		padding-bottom: 0;
	}
	.ptk-tl li:last-child::before {
		display: none;
	}
	.ptk-tl-dot {
		width: 7px;
		height: 7px;
		margin-top: 5px;
		background: var(--line-3);
		z-index: 1;
	}
	.ptk-tl .ptk-now .ptk-tl-dot {
		width: 9px;
		height: 9px;
		margin-top: 4px;
		background: var(--accent);
	}
	.ptk-tl .ptk-end .ptk-tl-dot {
		background: var(--st-ok);
		border-radius: 50%;
	}
	.ptk-tl .ptk-stop .ptk-tl-dot {
		background: var(--st-fail);
	}
	.ptk-tl-row {
		display: flex;
		align-items: baseline;
		gap: 10px;
		min-width: 0;
	}
	.ptk-tl h3 {
		margin: 0;
		font-size: 13px;
		font-weight: 500;
		min-width: 0;
	}
	.ptk-now h3 {
		font-weight: 600;
	}
	.ptk-when {
		margin-inline-start: 0;
		font-family: var(--f-mono);
		font-size: 10px;
		color: var(--tx-2);
		white-space: nowrap;
		unicode-bidi: isolate;
		flex: none;
	}
	.ptk-tl-body p {
		margin: 3px 0 0;
		font-size: 12px;
		line-height: 1.65;
		color: var(--tx-2);
	}

	.ptk-facts dl {
		margin: 0;
	}
	.ptk-facts dl > div {
		display: grid;
		grid-template-columns: 82px minmax(0, 1fr);
		gap: 10px;
		padding: 7px 0;
		border-bottom: 1px solid var(--line-1);
	}
	.ptk-facts dl > div:last-child {
		border-bottom: 0;
	}
	.ptk-facts dt {
		font-size: 11px;
		color: var(--tx-2);
	}
	.ptk-facts dd {
		margin: 0;
		font-size: 12.5px;
		line-height: 1.5;
		min-width: 0;
	}
	.ptk-sub {
		display: block;
		font-size: 10.5px;
		color: var(--tx-2);
		margin-top: 1px;
	}
	.ptk-money {
		font-size: 13px;
	}

	.ptk-help p {
		margin: 0 0 8px;
		font-size: 12px;
		line-height: 1.7;
		color: var(--tx-2);
	}
	.ptk-privacy {
		margin: 0;
		font-size: 10.5px;
		line-height: 1.7;
		color: var(--tx-2);
		padding-top: 10px;
		border-top: 1px solid var(--line-1);
	}

	.ptk-miss {
		max-width: 460px;
		margin: 48px auto;
		text-align: center;
	}
	.ptk-miss h1 {
		margin: 0;
		font-size: 19px;
		font-weight: 600;
	}
	.ptk-miss p {
		margin: 8px 0 16px;
		font-size: 13px;
		line-height: 1.7;
		color: var(--tx-2);
	}
	.ptk-go {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		height: 38px;
		padding: 0 16px;
		border: 1px solid var(--line-2);
		color: var(--tx-1);
		text-decoration: none;
		font-size: 12.5px;
	}
	.ptk-go:hover {
		background: var(--state-hover);
	}

	.ptk-foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 6px;
		padding: 14px 16px calc(18px + env(safe-area-inset-bottom));
		border-top: 1px solid var(--line-1);
		font-size: 10.5px;
		color: var(--tx-2);
	}

	@media (max-width: 900px) {
		.ptk-grid {
			grid-template-columns: minmax(0, 1fr);
		}
		.ptk-pane {
			padding: 16px 0 0;
		}
		.ptk-side {
			padding: 16px 0 0;
			border-inline-start: 0;
			border-top: 1px solid var(--line-1);
			margin-top: 20px;
			gap: 18px;
		}
	}

	@media (max-width: 560px) {
		.ptk-band {
			padding-top: 15px;
		}
		.ptk-st {
			font-size: 15.5px;
		}
		.ptk-ids {
			margin-inline-start: 0;
		}
		.ptk-next {
			font-size: 13.5px;
		}
		.ptk-stamp {
			flex-wrap: wrap;
			row-gap: 6px;
		}
		.ptk-facts dl > div {
			grid-template-columns: 76px minmax(0, 1fr);
		}
		.ptk-tl-row {
			flex-wrap: wrap;
			gap: 1px 10px;
		}
		.ptk-when {
			margin-inline-start: 0;
			width: 100%;
		}
	}
</style>
