<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { onMount, type Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import SunIcon from '@lucide/svelte/icons/sun';
	import MoonIcon from '@lucide/svelte/icons/moon';
	import LogOutIcon from '@lucide/svelte/icons/log-out';
	import { formatNumber } from '#lib/format.ts';
	import { press } from '#lib/motion.ts';

	type MerchantTab = 'shipments' | 'requests' | 'wallet' | 'reports' | 'rates' | 'quote';

	type Props = {
		merchantName: string;
		active: MerchantTab;
		payable?: number;
		children: Snippet;
	};

	let { merchantName, active, payable, children }: Props = $props();

	const tabs: { key: MerchantTab; label: string; href: string }[] = [
		{ key: 'shipments', label: 'شحناتي', href: resolve('/merchant?tab=shipments') },
		{ key: 'requests', label: 'طلبات الاستلام', href: resolve('/merchant?tab=requests') },
		{ key: 'wallet', label: 'المحفظة', href: resolve('/merchant?tab=wallet') },
		{ key: 'reports', label: 'التقارير', href: resolve('/merchant?tab=reports') },
		{ key: 'rates', label: 'التعريفة', href: resolve('/merchant/rates') },
		{ key: 'quote', label: 'حاسبة السعر', href: resolve('/merchant/quote') }
	];

	let theme = $state<'light' | 'dark'>('light');
	onMount(() => {
		theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
	});
	function toggleTheme() {
		const next = theme === 'dark' ? 'light' : 'dark';
		theme = next;
		document.documentElement.dataset.theme = next;
		try {
			localStorage.setItem('theme', next);
		} catch {
			/* private mode */
		}
	}
</script>

<div class="m-app">
	<header class="m-top">
		<div class="m-brand">
			<img class="m-mark" src="/icons/icon-192.png" alt="" width="36" height="36" />
			<span>
				<b>{merchantName}</b>
				<small>بوابة التجار · وصل</small>
			</span>
		</div>
		<nav class="m-tabs" aria-label="أقسام البوابة">
			{#each tabs as t (t.key)}
				<a href={t.href} aria-current={active === t.key ? 'page' : undefined}>
					{t.label}
				</a>
			{/each}
		</nav>
		<div class="m-right">
			{#if payable !== undefined}
				<span class="m-pay">
					المستحق <bdi class="m-mono">{formatNumber(payable)}</bdi> ج.م
				</span>
			{/if}
			<Button
				type="button"
				onclick={toggleTheme}
				aria-pressed={theme === 'dark'}
				aria-label={theme === 'dark' ? 'التبديل إلى المظهر النهاري' : 'التبديل إلى المظهر الليلي'}
				variant="outline"
			>
				{#if theme === 'dark'}<SunIcon size={14} aria-hidden="true" />{:else}<MoonIcon
						size={14}
						aria-hidden="true"
					/>{/if}
				<span>{theme === 'dark' ? 'نهاري' : 'ليلي'}</span>
			</Button>
			<form method="POST" action="/logout">
				<Button type="submit" aria-label="تسجيل الخروج" variant="outline">
					<LogOutIcon size={14} aria-hidden="true" class="rtl-flip" />
				</Button>
			</form>
		</div>
	</header>
	<main class="m-main">
		{@render children()}
	</main>
</div>

<style>
	.m-app {
		display: flex;
		flex-direction: column;
		height: 100dvh;
		background: var(--bg);
		color: var(--tx-1);
		font-size: var(--fs-body);
	}
	.m-top {
		display: flex;
		align-items: center;
		gap: 24px;
		min-height: var(--bar-h);
		padding: 0 18px;
		border-bottom: 1px solid var(--line-1);
		background: var(--bg-2);
		flex: none;
		min-width: 0;
	}
	.m-brand {
		display: flex;
		align-items: center;
		gap: 9px;
	}
	.m-mark {
		width: 34px;
		height: 34px;
		border-radius: 9px;
		object-fit: cover;
	}
	.m-brand b {
		font-size: var(--fs-title);
		font-weight: 600;
		white-space: nowrap;
	}
	.m-brand small {
		display: block;
		font-size: var(--fs-label);
		color: var(--tx-3);
		white-space: nowrap;
	}
	.m-tabs {
		display: flex;
		min-height: var(--bar-h);
		align-items: stretch;
		min-width: 0;
		overflow-x: auto;
	}
	.m-tabs a {
		display: flex;
		align-items: center;
		padding: 0 11px;
		font-size: 14.5px;
		font-weight: 600;
		color: var(--tx-2);
		text-decoration: none;
		border-bottom: 1px solid transparent;
		white-space: nowrap;
		transition:
			color var(--dur-2) var(--ease-out),
			background var(--dur-2) var(--ease-out);
	}
	.m-tabs a:hover {
		color: var(--tx-1);
		background: var(--state-hover);
	}
	.m-tabs a[aria-current='page'] {
		color: var(--tx-1);
		border-bottom-color: var(--accent);
		background: var(--bg-3);
	}
	.m-right {
		margin-inline-start: auto;
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: var(--fs-meta);
		color: var(--tx-2);
	}
	.m-right form {
		margin: 0;
	}
	.m-pay {
		border: 1px solid var(--line-2);
		padding: 4px 9px;
		color: var(--tx-1);
	}
	.m-mono {
		font-family: var(--f-mono);
		direction: ltr;
	}
	.m-btn {
		display: flex;
		align-items: center;
		gap: 6px;
		min-height: 40px;
		border-radius: 11px;
		padding: 0 9px;
		border: 1px solid var(--line-2);
		background: none;
		color: var(--tx-2);
		font: inherit;
		font-size: var(--fs-meta);
		cursor: pointer;
		transition:
			color var(--dur-2) var(--ease-out),
			border-color var(--dur-2) var(--ease-out);
	}
	.m-btn:hover {
		color: var(--tx-1);
		border-color: var(--line-3);
	}
	.m-main {
		flex: 1;
		min-height: 0;
		overflow: auto;
		display: flex;
		flex-direction: column;
	}
	@media (max-width: 820px) {
		.m-top {
			flex-wrap: wrap;
			height: auto;
			gap: 6px 10px;
			padding: 8px 12px 0;
		}
		.m-brand small,
		.m-btn span {
			display: none;
		}
		.m-tabs {
			order: 3;
			width: 100%;
			height: 44px;
			scrollbar-width: none;
		}
		.m-tabs a {
			flex: none;
			min-height: 44px;
			padding: 0 12px;
		}
		.m-btn {
			height: 44px;
			min-width: 44px;
			justify-content: center;
		}
		.m-brand {
			min-height: 44px;
			min-width: 0;
		}
		.m-brand b {
			overflow: hidden;
			text-overflow: ellipsis;
		}
		.m-main {
			min-width: 0;
		}
		.m-top {
			flex: none;
		}
	}
</style>
