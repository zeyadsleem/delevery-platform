<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { formatNumber } from '#lib/format.ts';

	type MerchantTab = 'shipments' | 'requests' | 'wallet' | 'reports' | 'rates' | 'quote';

	type Props = {
		merchantName: string;
		active: MerchantTab;
		initials?: string;
		payable?: number;
		children: Snippet;
	};

	let { merchantName, active, initials = 'ت', payable, children }: Props = $props();

	const tabs: { key: MerchantTab; label: string; href: string }[] = [
		{ key: 'shipments', label: 'شحناتي', href: resolve('/merchant?tab=shipments') },
		{ key: 'requests', label: 'طلبات الاستلام', href: resolve('/merchant?tab=requests') },
		{ key: 'wallet', label: 'المحفظة', href: resolve('/merchant?tab=wallet') },
		{ key: 'reports', label: 'التقارير', href: resolve('/merchant?tab=reports') },
		{ key: 'rates', label: 'التعريفة', href: resolve('/merchant/rates') },
		{ key: 'quote', label: 'حاسبة السعر', href: resolve('/merchant/quote') }
	];
</script>

<div class="shell">
	<div class="main">
		<header class="top">
			<div style="display:flex;align-items:center;gap:9px">
				<div class="mark" style="width:30px;height:30px;border-radius:9px;font-size:14px">ن</div>
				<div>
					<div class="nm b" style="font-size:13px;line-height:1.2">{merchantName}</div>
					<div class="rl" style="font-size:10.5px;color:var(--ink-500)">
						بوابة التجار · شركة النور للتوصيل
					</div>
				</div>
			</div>
			<div class="spacer"></div>
			{#if payable !== undefined}
				<div class="tag" style="height:26px">
					المستحق <span class="amount">
						<bdi>{formatNumber(payable)}</bdi><span class="cur">د.ع</span>
					</span>
				</div>
			{/if}
			<a class="iconbtn" href={resolve('/merchant?tab=reports')} aria-label="التقارير">
				<svg
					width="15"
					height="15"
					viewBox="0 0 16 16"
					fill="none"
					stroke="currentColor"
					stroke-width="1.5"
					stroke-linecap="round"
					stroke-linejoin="round"
					aria-hidden="true"
				>
					<path
						d="M8 2.2a4 4 0 00-4 4v2.9L2.8 11.4h10.4L12 9.1V6.2a4 4 0 00-4-4zM6.4 11.4a1.6 1.6 0 003.2 0"
					/>
				</svg>
			</a>
			<div class="who-chip">
				<div class="avatar a3">{initials}</div>
				<div>
					<div class="nm">{merchantName}</div>
					<div class="rl">حساب تاجر</div>
				</div>
			</div>
		</header>
		<div
			style="display:flex;gap:4px;padding:0 22px;border-bottom:1px solid var(--line);background:var(--surface);flex-wrap:wrap"
		>
			{#each tabs as t (t.key)}
				<a
					href={t.href}
					aria-current={active === t.key ? 'page' : undefined}
					style={active === t.key
						? 'padding:11px 12px;font-size:12.5px;font-weight:600;color:var(--primary);border-bottom:2px solid var(--primary);margin-bottom:-1px'
						: 'padding:11px 12px;font-size:12.5px;color:var(--ink-600)'}
				>
					{t.label}
				</a>
			{/each}
		</div>
		{@render children()}
	</div>
</div>
