<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import SunIcon from '@lucide/svelte/icons/sun';
	import MoonIcon from '@lucide/svelte/icons/moon';
	import LogOutIcon from '@lucide/svelte/icons/log-out';
	import SearchIcon from '@lucide/svelte/icons/search';
	import HomeIcon from '@lucide/svelte/icons/house';
	import PackageIcon from '@lucide/svelte/icons/package';
	import TruckIcon from '@lucide/svelte/icons/truck';
	import BuildingIcon from '@lucide/svelte/icons/building-2';
	import LandmarkIcon from '@lucide/svelte/icons/landmark';
	import MapIcon from '@lucide/svelte/icons/map';
	import RouteIcon from '@lucide/svelte/icons/route';
	import ReceiptIcon from '@lucide/svelte/icons/receipt-text';
	import TagsIcon from '@lucide/svelte/icons/tags';
	import ChartIcon from '@lucide/svelte/icons/chart-column';
	import StoreIcon from '@lucide/svelte/icons/store';
	import BellIcon from '@lucide/svelte/icons/bell';
	import ScrollIcon from '@lucide/svelte/icons/scroll-text';
	import KeyIcon from '@lucide/svelte/icons/key-round';
	import WebhookIcon from '@lucide/svelte/icons/webhook';
	import GridIcon from '@lucide/svelte/icons/layout-grid';
	import XIcon from '@lucide/svelte/icons/x';
	import CommandPalette from './console/CommandPalette.svelte';
	import { press } from '#lib/motion.ts';

	type Props = { title: string; crumb?: string; active?: string; children: Snippet };
	let { title, active = '', children }: Props = $props();

	type Shell = { name: string; counts: { notifications: number } };
	const shell = $derived((page.data as { shell?: Shell | null }).shell ?? null);

	// Grouped navigation: desktop sidebar shows every group; mobile keeps five
	// destinations in the bottom bar and «المزيد» opens a grouped screen.
	const groups = [
		{
			label: 'التشغيل',
			items: [
				{ key: 'dashboard', label: 'الرئيسية', href: '/admin', icon: HomeIcon },
				{ key: 'shipments', label: 'الشحنات', href: '/admin/shipments', icon: PackageIcon },
				{ key: 'dispatch', label: 'التوزيع', href: '/admin/dispatch', icon: TruckIcon },
				{ key: 'live-map', label: 'الخريطة', href: '/admin/live', icon: MapIcon },
				{ key: 'linehaul', label: 'النقل بين الفروع', href: '/admin/linehaul', icon: RouteIcon },
				{ key: 'branch', label: 'الفروع', href: '/admin/branch', icon: BuildingIcon }
			]
		},
		{
			label: 'الفلوس',
			items: [
				{ key: 'money', label: 'الخزينة', href: '/admin/money', icon: LandmarkIcon },
				{ key: 'settlements', label: 'التسويات', href: '/admin/settlements', icon: ReceiptIcon },
				{ key: 'tariffs', label: 'الأسعار', href: '/admin/tariffs', icon: TagsIcon },
				{ key: 'reports', label: 'التقارير', href: '/admin/reports', icon: ChartIcon }
			]
		},
		{
			label: 'النظام',
			items: [
				{ key: 'merchant', label: 'التجار', href: '/merchant', icon: StoreIcon },
				{ key: 'notifications', label: 'التنبيهات', href: '/admin/notifications', icon: BellIcon },
				{ key: 'audit', label: 'سجل العمليات', href: '/admin/audit', icon: ScrollIcon },
				{ key: 'api-keys', label: 'مفاتيح API', href: '/admin/api-keys', icon: KeyIcon },
				{ key: 'webhooks', label: 'الويب هوك', href: '/admin/webhooks', icon: WebhookIcon }
			]
		}
	] as const;
	const bottom = [
		groups[0].items[0],
		groups[0].items[1],
		groups[0].items[2],
		groups[1].items[0]
	] as const;
	const bottomKeys = new Set<string>(bottom.map((b) => b.key));
	const moreActive = $derived(active !== '' && !bottomKeys.has(active));

	let moreOpen = $state(false);
	let theme = $state<'light' | 'dark'>('light');
	let paletteOpen = $state(false);
	onMount(() => {
		theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
	});
	function toggleTheme() {
		theme = theme === 'dark' ? 'light' : 'dark';
		document.documentElement.dataset.theme = theme;
		try {
			localStorage.setItem('theme', theme);
		} catch {
			/* private mode */
		}
	}
	function onKeydown(e: KeyboardEvent) {
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
			e.preventDefault();
			paletteOpen = true;
		}
		if (e.key === 'Escape') moreOpen = false;
	}
</script>

<svelte:window onkeydown={onKeydown} />
<svelte:head><title>{title} · وصل</title></svelte:head>

<div class="k-app">
	<aside class="k-side">
		<a class="k-brand" href={resolve('/admin')}>
			<img src="/icons/logo.png" alt="" width="38" height="38" />
			<span><b>وصل</b><small>إدارة التوصيل</small></span>
		</a>
		<nav class="k-groups" aria-label="التنقل">
			{#each groups as g (g.label)}
				<p class="k-group-label">{g.label}</p>
				{#each g.items as n (n.key)}
					<a
						href={resolve(n.href)}
						aria-current={active === n.key ? 'page' : undefined}
						use:press
					>
						<n.icon size={19} aria-hidden="true" /><span>{n.label}</span>
						{#if n.key === 'notifications' && shell && shell.counts.notifications > 0}
							<span class="k-badge">{shell.counts.notifications}</span>
						{/if}
					</a>
				{/each}
			{/each}
		</nav>
	</aside>

	<div class="k-col">
		<header class="k-top">
			<a class="k-brand k-brand-mobile" href={resolve('/admin')}>
				<img src="/icons/logo.png" alt="" width="34" height="34" /><b>وصل</b>
			</a>
			<h1 class="k-title">{title}</h1>
			<div class="k-right">
				<button class="k-icon" type="button" aria-label="بحث" onclick={() => (paletteOpen = true)}>
					<SearchIcon size={19} aria-hidden="true" />
				</button>
				<button
					class="k-icon"
					type="button"
					onclick={toggleTheme}
					aria-label={theme === 'dark' ? 'المظهر النهاري' : 'المظهر الليلي'}
				>
					{#if theme === 'dark'}<SunIcon size={19} aria-hidden="true" />{:else}<MoonIcon
							size={19}
							aria-hidden="true"
						/>{/if}
				</button>
				<form method="POST" action="/logout">
					<button class="k-icon" type="submit" aria-label="خروج" title="خروج">
						<LogOutIcon size={19} aria-hidden="true" class="rtl-flip" />
					</button>
				</form>
			</div>
		</header>
		<main class="k-main" aria-label={title}>{@render children()}</main>
	</div>

	<nav class="k-bottom" aria-label="التنقل">
		{#each bottom as n (n.key)}
			<a href={resolve(n.href)} aria-current={active === n.key ? 'page' : undefined} use:press>
				<n.icon size={21} aria-hidden="true" /><span>{n.label}</span>
			</a>
		{/each}
		<button
			type="button"
			class:on={moreActive || moreOpen}
			aria-expanded={moreOpen}
			onclick={() => (moreOpen = true)}
			use:press
		>
			<GridIcon size={21} aria-hidden="true" /><span>المزيد</span>
			{#if shell && shell.counts.notifications > 0}
				<span class="k-badge k-badge-dot">{shell.counts.notifications}</span>
			{/if}
		</button>
	</nav>

	{#if moreOpen}
		<div class="k-more-screen" role="dialog" aria-modal="true" aria-label="كل الأقسام">
			<div class="k-more-head">
				<b>كل الأقسام</b>
				<button class="k-icon" type="button" aria-label="إغلاق" onclick={() => (moreOpen = false)}>
					<XIcon size={20} aria-hidden="true" />
				</button>
			</div>
			{#each groups as g (g.label)}
				<p class="k-group-label">{g.label}</p>
				<div class="k-more-grid">
					{#each g.items as n (n.key)}
						<a
							href={resolve(n.href)}
							aria-current={active === n.key ? 'page' : undefined}
							onclick={() => (moreOpen = false)}
						>
							<n.icon size={22} aria-hidden="true" /><span>{n.label}</span>
							{#if n.key === 'notifications' && shell && shell.counts.notifications > 0}
								<span class="k-badge">{shell.counts.notifications}</span>
							{/if}
						</a>
					{/each}
				</div>
			{/each}
		</div>
	{/if}
</div>

<CommandPalette bind:open={paletteOpen} />

<style>
	.k-app {
		display: flex;
		height: 100dvh;
		background: var(--bg);
		color: var(--tx-1);
		font-size: var(--fs-body);
	}
	.k-side {
		flex: 0 0 252px;
		width: 252px;
		display: flex;
		flex-direction: column;
		background: var(--bg-2);
		border-inline-end: 1px solid var(--line-1);
		padding: 18px 14px;
		overflow-y: auto;
	}
	.k-brand {
		display: flex;
		align-items: center;
		gap: 10px;
		color: inherit;
		text-decoration: none;
		padding: 2px 8px 16px;
	}
	.k-brand img {
		border-radius: 10px;
		object-fit: cover;
	}
	.k-brand b {
		display: block;
		font-size: 20px;
		line-height: 1.2;
	}
	.k-brand small {
		display: block;
		font-size: 13px;
		color: var(--tx-3);
	}
	.k-brand-mobile {
		display: none;
	}
	.k-group-label {
		margin: 18px 10px 6px;
		font-size: 13px;
		font-weight: 700;
		color: var(--tx-3);
	}
	.k-groups {
		display: flex;
		flex-direction: column;
	}
	.k-groups a {
		display: flex;
		align-items: center;
		gap: 11px;
		min-height: 46px;
		padding: 9px 12px;
		border-radius: 12px;
		color: var(--tx-2);
		font-size: 15px;
		font-weight: 500;
		text-decoration: none;
	}
	.k-groups a:hover {
		background: var(--state-hover);
		color: var(--tx-1);
	}
	.k-groups a[aria-current='page'] {
		background: var(--bg-sel);
		color: var(--tx-1);
		font-weight: 700;
	}
	.k-groups a[aria-current='page'] :global(svg) {
		color: var(--primary-solid);
	}
	.k-badge {
		margin-inline-start: auto;
		background: var(--accent);
		color: var(--accent-ink);
		font-size: 13px;
		font-weight: 700;
		line-height: 1;
		padding: 3px 7px;
		border-radius: 999px;
	}
	.k-col {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.k-top {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 62px;
		padding: 0 24px;
		background: var(--bg-2);
		border-bottom: 1px solid var(--line-1);
	}
	.k-title {
		font-size: 19px;
		font-weight: 700;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.k-right {
		margin-inline-start: auto;
		display: flex;
		gap: 6px;
	}
	.k-right form {
		margin: 0;
	}
	.k-icon {
		display: grid;
		place-items: center;
		width: 42px;
		height: 42px;
		border: 1px solid var(--line-1);
		border-radius: 12px;
		background: var(--bg-2);
		color: var(--tx-2);
		cursor: pointer;
	}
	.k-icon:hover {
		background: var(--state-hover);
		color: var(--tx-1);
	}
	.k-main {
		flex: 1;
		min-height: 0;
		overflow: auto;
		display: flex;
		flex-direction: column;
	}
	.k-bottom,
	.k-more-screen {
		display: none;
	}
	@media (max-width: 900px) {
		.k-side {
			display: none;
		}
		.k-top {
			padding: 0 14px;
			min-height: 58px;
		}
		.k-brand-mobile {
			display: flex;
			padding: 0;
			gap: 8px;
		}
		.k-brand-mobile b {
			font-size: 18px;
		}
		.k-title {
			font-size: 16px;
			color: var(--tx-2);
			font-weight: 600;
		}
		.k-main {
			padding-bottom: 76px;
		}
		.k-bottom {
			position: fixed;
			bottom: 0;
			inset-inline: 0;
			z-index: 50;
			display: grid;
			grid-template-columns: repeat(5, 1fr);
			background: var(--bg-2);
			border-top: 1px solid var(--line-2);
			padding: 6px 4px calc(6px + env(safe-area-inset-bottom, 0px));
		}
		.k-bottom a,
		.k-bottom button {
			position: relative;
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			gap: 3px;
			min-height: 52px;
			padding: 5px 2px;
			border: 0;
			border-radius: 12px;
			background: none;
			font: inherit;
			font-size: 13.5px;
			font-weight: 500;
			color: var(--tx-2);
			text-decoration: none;
			cursor: pointer;
		}
		.k-bottom a[aria-current='page'],
		.k-bottom button.on {
			background: var(--bg-sel);
			color: var(--tx-1);
			font-weight: 700;
		}
		.k-badge-dot {
			position: absolute;
			top: 2px;
			inset-inline-end: calc(50% - 22px);
			margin: 0;
		}
		.k-more-screen {
			position: fixed;
			inset: 0;
			z-index: 70;
			display: block;
			overflow-y: auto;
			background: var(--bg);
			padding: 16px 16px calc(24px + env(safe-area-inset-bottom, 0px));
		}
		.k-more-head {
			display: flex;
			align-items: center;
			justify-content: space-between;
			font-size: 20px;
			margin-bottom: 4px;
		}
		.k-more-grid {
			display: grid;
			grid-template-columns: repeat(2, 1fr);
			gap: 10px;
		}
		.k-more-grid a {
			position: relative;
			display: flex;
			align-items: center;
			gap: 10px;
			min-height: 62px;
			padding: 12px 14px;
			background: var(--bg-2);
			border: 1px solid var(--line-1);
			border-radius: 14px;
			box-shadow: var(--shadow-card);
			color: var(--tx-1);
			font-size: 15px;
			font-weight: 600;
			text-decoration: none;
		}
		.k-more-grid a[aria-current='page'] {
			border-color: var(--primary-solid);
			background: var(--bg-sel);
		}
		.k-more-grid .k-badge {
			position: absolute;
			top: 8px;
			inset-inline-end: 8px;
		}
	}
	@media (max-width: 380px) {
		.k-title {
			display: none;
		}
		.k-more-grid {
			grid-template-columns: 1fr 1fr;
		}
		.k-more-grid a {
			font-size: 14px;
			padding: 10px;
		}
	}
</style>
