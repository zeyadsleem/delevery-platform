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
	import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
	import CommandPalette from './console/CommandPalette.svelte';
	import { press } from '#lib/motion.ts';

	type Props = { title: string; crumb?: string; active?: string; children: Snippet };
	let { title, active = '', children }: Props = $props();

	type Shell = { name: string; counts: { notifications: number } };
	const shell = $derived((page.data as { shell?: Shell | null }).shell ?? null);

	// One navigation only. Everything secondary lives under «المزيد».
	const nav = [
		{ key: 'dashboard', label: 'الرئيسية', href: '/admin', icon: HomeIcon },
		{ key: 'shipments', label: 'الشحنات', href: '/admin/shipments', icon: PackageIcon },
		{ key: 'dispatch', label: 'التوزيع', href: '/admin/dispatch', icon: TruckIcon },
		{ key: 'branch', label: 'الفروع', href: '/admin/branch', icon: BuildingIcon },
		{ key: 'money', label: 'الخزينة', href: '/admin/money', icon: LandmarkIcon }
	] as const;
	const more = [
		{ key: 'live-map', label: 'الخريطة', href: '/admin/live' },
		{ key: 'linehaul', label: 'النقل بين الفروع', href: '/admin/linehaul' },
		{ key: 'merchant', label: 'التجار', href: '/merchant' },
		{ key: 'reports', label: 'التقارير', href: '/admin/reports' },
		{ key: 'settlements', label: 'التسويات', href: '/admin/settlements' },
		{ key: 'tariffs', label: 'الأسعار', href: '/admin/tariffs' },
		{ key: 'notifications', label: 'التنبيهات', href: '/admin/notifications' },
		{ key: 'audit', label: 'سجل العمليات', href: '/admin/audit' },
		{ key: 'api-keys', label: 'مفاتيح API', href: '/admin/api-keys' },
		{ key: 'webhooks', label: 'الويب هوك', href: '/admin/webhooks' }
	] as const;
	let moreOpen = $state(false);
	const moreActive = $derived(more.some((m) => m.key === active));

	let theme = $state<'light' | 'dark'>('dark');
	let paletteOpen = $state(false);
	onMount(() => {
		theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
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

<svelte:window onkeydown={onKeydown} onclick={() => (moreOpen = false)} />
<svelte:head><title>{title} · وصل</title></svelte:head>

<div class="k-app">
	<header class="k-top">
		<a class="k-brand" href={resolve('/admin')}>
			<img src="/icons/logo.png" alt="" width="34" height="34" />
			<b>وصل</b>
		</a>
		<nav class="k-nav" aria-label="التنقل">
			{#each nav as n (n.key)}
				<a href={resolve(n.href)} aria-current={active === n.key ? 'page' : undefined} use:press>
					<n.icon size={16} aria-hidden="true" /><span>{n.label}</span>
				</a>
			{/each}
			<div class="k-more">
				<button
					type="button"
					aria-expanded={moreOpen}
					class:on={moreActive}
					onclick={(e) => {
						e.stopPropagation();
						moreOpen = !moreOpen;
					}}
					use:press
				>
					<EllipsisIcon size={16} aria-hidden="true" /><span>المزيد</span>
					{#if shell && shell.counts.notifications > 0}<span class="k-badge"
							>{shell.counts.notifications}</span
						>{/if}
				</button>
				{#if moreOpen}
					<div class="k-menu" role="menu">
						{#each more as m (m.key)}
							<a
								href={resolve(m.href)}
								role="menuitem"
								aria-current={active === m.key ? 'page' : undefined}>{m.label}</a
							>
						{/each}
					</div>
				{/if}
			</div>
		</nav>
		<div class="k-right">
			<button class="k-icon" type="button" aria-label="بحث" onclick={() => (paletteOpen = true)}>
				<SearchIcon size={16} aria-hidden="true" />
			</button>
			<button
				class="k-icon"
				type="button"
				onclick={toggleTheme}
				aria-label={theme === 'dark' ? 'المظهر النهاري' : 'المظهر الليلي'}
			>
				{#if theme === 'dark'}<SunIcon size={16} aria-hidden="true" />{:else}<MoonIcon
						size={16}
						aria-hidden="true"
					/>{/if}
			</button>
			<form method="POST" action="/logout">
				<button class="k-icon" type="submit" aria-label="خروج" title="خروج">
					<LogOutIcon size={16} aria-hidden="true" class="rtl-flip" />
				</button>
			</form>
		</div>
	</header>
	<main class="k-main" aria-label={title}>{@render children()}</main>
</div>

<CommandPalette bind:open={paletteOpen} />

<style>
	.k-app {
		display: flex;
		flex-direction: column;
		height: 100dvh;
		background: var(--bg);
		color: var(--tx-1);
		font-size: var(--fs-body);
	}
	.k-top {
		display: flex;
		align-items: center;
		gap: 18px;
		padding: 0 16px;
		min-height: 54px;
		border-bottom: 1px solid var(--line-1);
		background: var(--bg-2);
	}
	.k-brand {
		display: flex;
		align-items: center;
		gap: 8px;
		color: inherit;
		text-decoration: none;
		font-size: 17px;
	}
	.k-brand img {
		border-radius: 9px;
		object-fit: cover;
	}
	.k-nav {
		display: flex;
		align-items: center;
		gap: 4px;
		margin-inline: auto;
	}
	.k-nav a,
	.k-more > button {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 8px 13px;
		border-radius: 999px;
		border: 0;
		background: none;
		font: inherit;
		font-size: 14px;
		color: var(--tx-2);
		text-decoration: none;
		cursor: pointer;
		white-space: nowrap;
		position: relative;
	}
	.k-nav a:hover,
	.k-more > button:hover {
		background: var(--state-hover);
		color: var(--tx-1);
	}
	.k-nav a[aria-current='page'],
	.k-more > button.on {
		background: var(--bg-3);
		color: var(--tx-1);
		font-weight: 600;
	}
	.k-more {
		position: relative;
	}
	.k-menu {
		position: absolute;
		top: calc(100% + 8px);
		inset-inline-end: 0;
		min-width: 190px;
		background: var(--bg-2);
		border: 1px solid var(--line-2);
		border-radius: 12px;
		padding: 6px;
		box-shadow: 0 16px 40px rgb(0 0 0 / 0.35);
		z-index: 60;
		display: flex;
		flex-direction: column;
	}
	.k-menu a {
		border-radius: 8px;
	}
	.k-badge {
		background: var(--accent);
		color: var(--accent-ink);
		font-size: 11px;
		line-height: 1;
		padding: 2px 5px;
		border-radius: 999px;
	}
	.k-right {
		display: flex;
		gap: 4px;
	}
	.k-icon {
		display: grid;
		place-items: center;
		width: 38px;
		height: 38px;
		border: 0;
		border-radius: 999px;
		background: none;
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
	@media (max-width: 820px) {
		.k-top {
			gap: 8px;
			padding: 0 10px;
		}
		.k-nav {
			position: fixed;
			bottom: 0;
			inset-inline: 0;
			z-index: 50;
			margin: 0;
			justify-content: space-around;
			background: var(--bg-2);
			border-top: 1px solid var(--line-2);
			padding: 4px 2px calc(4px + env(safe-area-inset-bottom, 0px));
		}
		.k-nav a,
		.k-more > button {
			flex-direction: column;
			gap: 2px;
			padding: 6px 8px;
			font-size: 11.5px;
			min-width: 52px;
			justify-content: center;
		}
		.k-menu {
			top: auto;
			bottom: calc(100% + 8px);
		}
		.k-main {
			padding-bottom: 64px;
		}
	}
</style>
