<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import { formatDateTime, formatNumber } from '#lib/format.ts';
	import { press } from '#lib/motion.ts';

	let { data }: PageProps = $props();
	const s = $derived(data.detail.shipment);
	const d = $derived(data.detail);
	const weightKg = $derived((s.weightGrams / 1000).toFixed(s.weightGrams % 1000 === 0 ? 0 : 1));

	// Arriving from the create form with ?print=1 opens the dialog once the sheet is laid out:
	// the operator asked to print a waybill, not to look at one and then find the button.
	onMount(() => {
		if (page.url.searchParams.get('print') !== '1') return;
		const t = setTimeout(() => window.print(), 350);
		return () => clearTimeout(t);
	});
</script>

<svelte:head><title>بوليصة {s.code} · وصل</title></svelte:head>

<div class="w-screen">
	<div class="w-bar noprint">
		<Button href={resolve('/shipment/[code]', { code: s.code })} variant="outline">
			رجوع للشحنة
		</Button>
		<Button type="button" onclick={() => window.print()} variant="default">طباعة</Button>
	</div>

	<article class="w-sheet" aria-label="بوليصة الشحن">
		<header class="w-top">
			<div>
				<div class="w-co">وصل</div>
				<div class="w-sub">{d.originBranch?.name ?? ''}</div>
			</div>
			<div class="w-code" dir="ltr">{s.code}</div>
		</header>

		<div class="w-grid">
			<section>
				<h3>المستلم</h3>
				<div class="w-big">{s.recipientName}</div>
				<div class="w-mono"><bdi>{s.recipientPhone}</bdi></div>
				<div>{s.recipientAddress || '—'}</div>
				<div class="w-mut">{d.area?.name ?? ''} · {d.area?.city ?? ''}</div>
				{#if s.addressOverride}
					<div class="w-mut">
						قُبل العنوان خارج قائمة {d.area?.name ?? 'المنطقة'}: {s.addressOverride}
					</div>
				{/if}
			</section>
			<section>
				<h3>المرسل</h3>
				<div class="w-big">{d.merchant?.name ?? '—'}</div>
				{#if s.orderRef}<div class="w-mono"><bdi>{s.orderRef}</bdi></div>{/if}
				<div class="w-mut">فرع الوجهة: {d.destBranch?.name ?? '—'}</div>
			</section>
		</div>

		<div class="w-cod">
			<span>المبلغ المطلوب عند التسليم</span>
			<b class="w-mono"><bdi>{formatNumber(s.codAmount)}</bdi> ج.م</b>
		</div>

		<div class="w-foot">
			<dl>
				<dt>الوزن</dt>
				<dd class="w-mono"><bdi>{weightKg}</bdi> كجم</dd>
				<dt>تاريخ التسجيل</dt>
				<dd>{formatDateTime(s.createdAt)}</dd>
				<dt>رمز التتبع</dt>
				<dd class="w-mono"><bdi>{s.trackingToken}</bdi></dd>
			</dl>
			<div class="w-qr">
				<!-- eslint-disable-next-line svelte/no-at-html-tags -->
				{@html data.qr}
				<span>امسح لتتبع الشحنة</span>
			</div>
		</div>
	</article>
</div>

<style>
	:global(body) {
		background: var(--bg);
	}
	.w-screen {
		min-height: 100dvh;
		padding: 20px;
		color: var(--tx-1);
	}
	.w-bar {
		display: flex;
		gap: 8px;
		max-width: 720px;
		margin: 0 auto 14px;
	}
	.w-btn {
		font: inherit;
		font-size: var(--fs-meta);
		padding: 6px 12px;
		border: 1px solid var(--line-2);
		background: none;
		color: var(--tx-2);
		text-decoration: none;
		cursor: pointer;
		transition:
			color var(--dur-2) var(--ease-out),
			border-color var(--dur-2) var(--ease-out);
	}
	.w-btn:hover {
		color: var(--tx-1);
		border-color: var(--line-3);
	}
	.w-a {
		color: var(--accent);
		border-color: var(--accent);
	}
	.w-sheet {
		max-width: 720px;
		margin: 0 auto;
		border: 1px solid var(--line-3);
		background: var(--bg-2);
		padding: 22px 24px;
	}
	.w-top {
		display: flex;
		justify-content: space-between;
		align-items: flex-end;
		border-bottom: 2px solid var(--tx-1);
		padding-bottom: 12px;
	}
	.w-co {
		font-size: 16px;
		font-weight: 600;
	}
	.w-sub {
		font-size: 13.5px;
		color: var(--tx-3);
	}
	.w-code {
		font-family: var(--f-mono);
		font-size: 26px;
		font-weight: 500;
	}
	.w-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0;
		border-bottom: 1px solid var(--line-2);
	}
	.w-grid section {
		padding: 14px 0;
		display: grid;
		gap: 4px;
		font-size: 13px;
	}
	.w-grid section + section {
		border-inline-start: 1px solid var(--line-2);
		padding-inline-start: 18px;
	}
	h3 {
		font-size: 13px;
		font-weight: 400;
		color: var(--tx-3);
		margin: 0 0 4px;
	}
	.w-big {
		font-size: 17px;
		font-weight: 500;
	}
	.w-mut {
		color: var(--tx-3);
		font-size: 13px;
	}
	.w-mono {
		font-family: var(--f-mono);
		/* a phone number or a tracking code split across two lines is a misread
		   waiting to happen on a printed sheet */
		white-space: nowrap;
	}
	.w-cod {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 14px 0;
		border-bottom: 1px solid var(--line-2);
		font-size: 13px;
	}
	.w-cod b {
		font-size: 28px;
		font-weight: 500;
	}
	.w-foot {
		display: flex;
		justify-content: space-between;
		gap: 18px;
		padding-top: 14px;
	}
	.w-foot dl {
		display: grid;
		grid-template-columns: 90px 1fr;
		gap: 6px 10px;
		margin: 0;
		font-size: 13px;
		align-content: start;
	}
	.w-foot dt {
		color: var(--tx-3);
		font-size: 13px;
	}
	.w-foot dd {
		margin: 0;
	}
	.w-qr {
		display: grid;
		justify-items: center;
		gap: 6px;
		font-size: 13px;
		color: var(--tx-3);
	}
	.w-qr :global(svg) {
		width: 112px;
		height: 112px;
		background: #fff;
		padding: 6px;
		color: #000;
	}
	@media print {
		:global(body) {
			background: #fff !important;
		}
		.w-screen {
			padding: 0;
			color: #000;
		}
		.noprint {
			display: none !important;
		}
		.w-sheet {
			border: 1px solid #000;
			background: #fff;
			max-width: none;
		}
		.w-top {
			border-bottom-color: #000;
		}
		.w-sub,
		.w-mut,
		h3,
		.w-foot dt,
		.w-qr {
			color: #444;
		}
		.w-grid,
		.w-cod,
		.w-grid section + section {
			border-color: #999;
		}
	}
</style>
