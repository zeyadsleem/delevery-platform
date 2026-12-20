<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import SunIcon from '@lucide/svelte/icons/sun';
	import MoonIcon from '@lucide/svelte/icons/moon';
	import LogOutIcon from '@lucide/svelte/icons/log-out';
	import BellIcon from '@lucide/svelte/icons/bell';
	import SearchIcon from '@lucide/svelte/icons/search';
	import LayoutListIcon from '@lucide/svelte/icons/layout-list';
	import MapIcon from '@lucide/svelte/icons/map';
	import BuildingIcon from '@lucide/svelte/icons/building-2';
	import TruckIcon from '@lucide/svelte/icons/truck';
	import StoreIcon from '@lucide/svelte/icons/store';
	import LandmarkIcon from '@lucide/svelte/icons/landmark';
	import CommandPalette from './console/CommandPalette.svelte';
	import { press } from '#lib/motion.ts';

	type Props = { title: string; crumb?: string; active?: string; children: Snippet };
	let { title, crumb = '', active = '', children }: Props = $props();

	type Shell = {
		name: string;
		title: string;
		initials: string;
		role: string;
		branchName: string;
		counts: { dispatch: number; linehaul: number; notifications: number };
	};
	const shell = $derived((page.data as { shell?: Shell | null }).shell ?? null);

	const tabs = [
		{ key: 'dispatch', label: 'لوحة التوزيع', href: '/admin/dispatch' },
		{ key: 'shipments', label: 'الشحنات', href: '/admin/shipments' },
		{ key: 'branch', label: 'الفروع', href: '/admin/branch' },
		{ key: 'linehaul', label: 'النقل', href: '/admin/linehaul' },
		{ key: 'money', label: 'الخزينة', href: '/admin/money' },
		{ key: 'reports', label: 'التقارير', href: '/admin/reports' },
		{ key: 'settlements', label: 'التسويات', href: '/admin/settlements' },
		{ key: 'tariffs', label: 'التعريفات', href: '/admin/tariffs' },
		{ key: 'audit', label: 'السجل', href: '/admin/audit' }
	] as const;

	const rail = [
		{ key: 'dispatch', label: 'التوزيع', href: '/admin/dispatch', icon: LayoutListIcon },
		{ key: 'live-map', label: 'الخريطة', href: '/admin/live', icon: MapIcon },
		{ key: 'shipments', label: 'الشحنات', href: '/admin/shipments', icon: LayoutListIcon },
		{ key: 'branch', label: 'الفروع', href: '/admin/branch', icon: BuildingIcon },
		{ key: 'linehaul', label: 'النقل', href: '/admin/linehaul', icon: TruckIcon },
		{ key: 'merchant', label: 'التجار', href: '/merchant', icon: StoreIcon },
		{ key: 'money', label: 'الخزينة', href: '/admin/money', icon: LandmarkIcon }
	] as const;

	let theme = $state<'light' | 'dark'>('dark');
	let paletteOpen = $state(false);
	let clock = $state('');
	let synced = $state('');

	const fmt = new Intl.DateTimeFormat('en-GB', {
		timeZone: 'Africa/Cairo',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit',
		hour12: false
	});

	onMount(() => {
		theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
		synced = fmt.format(new Date());
		clock = synced;
		const t = setInterval(() => (clock = fmt.format(new Date())), 1000);
		return () => clearInterval(t);
	});

	function toggleTheme() {
		const next = theme === 'dark' ? 'light' : 'dark';
		theme = next;
		document.documentElement.dataset.theme = next;
		try {
			localStorage.setItem('theme', next);
		} catch {
			/* private mode: the choice lasts for this visit only */
		}
	}

	function onKeydown(e: KeyboardEvent) {
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
			e.preventDefault();
			paletteOpen = true;
		}
	}
</script>

<svelte:window onkeydown={onKeydown} />
<svelte:head><title>{title} · وصل</title></svelte:head>

<div class="k-app">
	<header class="k-top">
		<a class="k-brand" href={resolve('/admin')}>
			<img class="k-mark" src="/icons/logo.png" alt="" width="36" height="36" />
			<span>
				<b>وصل</b>
				<small>غرفة العمليات{shell?.branchName ? ` — ${shell.branchName}` : ''}</small>
			</span>
		</a>
		<nav class="k-tabs" aria-label="الأقسام">
			{#each tabs as t (t.key)}
				<a href={resolve(t.href)} aria-current={active === t.key ? 'page' : undefined} use:press>
					{t.label}
				</a>
			{/each}
		</nav>
		<button
			class="k-searchbtn"
			type="button"
			aria-label="بحث سريع"
			onclick={() => (paletteOpen = true)}
			use:press
		>
			<SearchIcon size={13} aria-hidden="true" />
			<span>ابحث في الشحنات والصفحات</span>
			<span class="k-kbd">Ctrl K</span>
		</button>
		<div class="k-right">
			<span class="k-clock" dir="ltr" aria-label="الوقت في القاهرة">{clock}</span>
			<span class="k-sep"></span>
			<span class="k-who">{shell?.name ?? '—'}</span>
			<button
				class="k-themebtn"
				type="button"
				onclick={toggleTheme}
				aria-pressed={theme === 'dark'}
				aria-label={theme === 'dark' ? 'التبديل إلى المظهر النهاري' : 'التبديل إلى المظهر الليلي'}
				use:press
			>
				{#if theme === 'dark'}<SunIcon size={14} aria-hidden="true" />{:else}<MoonIcon
						size={14}
						aria-hidden="true"
					/>{/if}
				<span>{theme === 'dark' ? 'نهاري' : 'ليلي'}</span>
			</button>
			<form method="POST" action="/logout">
				<button class="k-themebtn" type="submit" aria-label="تسجيل الخروج" title="خروج" use:press>
					<LogOutIcon size={14} aria-hidden="true" class="rtl-flip" />
				</button>
			</form>
		</div>
	</header>

	<nav class="k-rail" aria-label="التنقل">
		{#each rail as r (r.key)}
			<a href={resolve(r.href)} aria-current={active === r.key ? 'page' : undefined} use:press>
				<r.icon size={17} strokeWidth={1.4} aria-hidden="true" />
				<span>{r.label}</span>
			</a>
		{/each}
		<span class="k-spacer"></span>
		<a
			class="k-bell"
			href={resolve('/admin/notifications')}
			aria-current={active === 'notifications' ? 'page' : undefined}
			use:press
		>
			<BellIcon size={17} strokeWidth={1.4} aria-hidden="true" />
			{#if shell && shell.counts.notifications > 0}
				<span class="k-badge">{shell.counts.notifications}</span>
			{/if}
			<span>التنبيهات</span>
		</a>
	</nav>

	<main class="k-main" aria-label={title}>
		<h1 class="k-sr">{title}{crumb ? ` · ${crumb}` : ''}</h1>
		{@render children()}
	</main>

	<footer class="k-status">
		<span><span class="k-kbd">Ctrl K</span> بحث</span>
		{#if shell && shell.counts.dispatch > 0}<span>
				{shell.counts.dispatch} شحنة على لوحة التوزيع
			</span>{/if}
		<span class="k-end">
			كل الأوقات بتوقيت القاهرة · آخر تحميل <bdi class="k-mono">{synced}</bdi>
		</span>
	</footer>
</div>

<CommandPalette bind:open={paletteOpen} />

<style>
	.k-app {
		display: grid;
		grid-template-columns: var(--rail-w) 1fr;
		grid-template-rows: var(--bar-h) 1fr var(--status-h);
		height: 100vh;
		height: 100dvh;
		min-height: 0;
		background: var(--bg);
		color: var(--tx-1);
		font-size: var(--fs-body);
	}
	.k-top {
		grid-column: 1 / -1;
		display: flex;
		align-items: center;
		gap: 24px;
		padding: 0 18px;
		border-bottom: 1px solid var(--line-1);
		background: var(--bg-2);
		min-width: 0;
	}
	.k-brand {
		display: flex;
		align-items: center;
		gap: 9px;
		min-width: 0;
		color: inherit;
		text-decoration: none;
	}
	.k-mark {
		width: 34px;
		height: 34px;
		border-radius: 9px;
		object-fit: cover;
	}
	.k-brand b {
		font-size: var(--fs-title);
		font-weight: 600;
		white-space: nowrap;
	}
	.k-brand small {
		display: block;
		font-size: var(--fs-label);
		color: var(--tx-3);
		margin-top: 1px;
		white-space: nowrap;
	}
	.k-tabs {
		display: flex;
		height: var(--bar-h);
		align-items: stretch;
		min-width: 0;
	}
	.k-tabs a {
		display: flex;
		align-items: center;
		padding: 0 11px;
		font-size: 12px;
		color: var(--tx-2);
		text-decoration: none;
		border-bottom: 1px solid transparent;
		white-space: nowrap;
		transition:
			color var(--dur-2) var(--ease-out),
			background var(--dur-2) var(--ease-out);
	}
	.k-tabs a:hover {
		color: var(--tx-1);
		background: var(--state-hover);
	}
	.k-tabs a[aria-current='page'] {
		color: var(--tx-1);
		border-bottom-color: var(--accent);
		background: var(--bg-3);
	}
	.k-searchbtn {
		display: flex;
		align-items: center;
		gap: 9px;
		height: 28px;
		padding: 0 10px;
		border: 1px solid var(--line-2);
		color: var(--tx-2);
		font: inherit;
		font-size: 11.5px;
		min-width: 260px;
		background: var(--zebra);
		cursor: pointer;
		transition: border-color var(--dur-2) var(--ease-out);
	}
	.k-searchbtn:hover {
		border-color: var(--line-3);
		color: var(--tx-1);
	}
	.k-searchbtn .k-kbd {
		margin-inline-start: auto;
	}
	.k-kbd {
		font-family: var(--f-mono);
		font-size: 9.5px;
		border: 1px solid var(--line-2);
		padding: 1px 4px;
		color: var(--tx-2);
		line-height: 1.4;
	}
	.k-right {
		margin-inline-start: auto;
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: var(--fs-meta);
		color: var(--tx-2);
	}
	.k-sep {
		width: 1px;
		height: 14px;
		background: var(--line-2);
	}
	.k-clock {
		font-family: var(--f-mono);
		font-size: 12px;
		color: var(--tx-1);
		min-width: 6ch;
	}
	.k-themebtn {
		display: flex;
		align-items: center;
		gap: 6px;
		height: 28px;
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
	.k-themebtn:hover {
		color: var(--tx-1);
		border-color: var(--line-3);
	}
	.k-rail {
		grid-row: 2 / 4;
		border-inline-end: 1px solid var(--line-2);
		background: var(--bg-2);
		display: flex;
		flex-direction: column;
		padding-top: 6px;
	}
	.k-rail a {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		padding: 9px 0 8px;
		color: var(--tx-3);
		font-size: 9.5px;
		text-decoration: none;
		border-inline-start: 2px solid transparent;
		transition:
			color var(--dur-2) var(--ease-out),
			background var(--dur-2) var(--ease-out);
	}
	.k-rail a:hover {
		color: var(--tx-2);
		background: var(--bg-3);
	}
	.k-rail a[aria-current='page'] {
		color: var(--tx-1);
		border-inline-start-color: var(--accent);
		background: var(--bg-3);
	}
	.k-spacer {
		margin-top: auto;
	}
	.k-badge {
		position: absolute;
		top: 6px;
		inset-inline-end: 12px;
		background: var(--accent);
		color: var(--accent-ink);
		font-family: var(--f-mono);
		font-size: 8.5px;
		line-height: 1;
		padding: 2px 3px;
	}
	.k-main {
		grid-row: 2;
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		overflow: auto;
	}
	.k-status {
		grid-row: 3;
		display: flex;
		align-items: center;
		gap: 18px;
		padding: 0 20px;
		border-top: 1px solid var(--line-2);
		background: var(--bg-2);
		font-size: var(--fs-label);
		color: var(--tx-3);
		min-width: 0;
	}
	.k-end {
		margin-inline-start: auto;
	}
	.k-mono {
		font-family: var(--f-mono);
		direction: ltr;
	}
	.k-sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
	@media (max-width: 1180px) {
		.k-searchbtn span:not(.k-kbd) {
			display: none;
		}
		.k-searchbtn {
			min-width: 0;
		}
		.k-who {
			display: none;
		}
	}
	/* tabs become a scrollable strip: hiding them left reports/settlements/
	   tariffs/audit unreachable on a phone except through search */
	@media (max-width: 900px) {
		.k-app {
			grid-template-rows: var(--bar-h) 44px 1fr var(--status-h);
		}
		.k-tabs {
			grid-column: 1 / -1;
			grid-row: 2;
			height: 44px;
			overflow-x: auto;
			scrollbar-width: none;
			border-bottom: 1px solid var(--line-1);
			background: var(--bg-2);
			padding-inline: 6px;
		}
		.k-tabs a {
			flex: none;
			min-height: 44px;
			padding: 0 12px;
		}
		.k-rail {
			grid-row: 3 / 5;
		}
		.k-main {
			grid-row: 3;
		}
		.k-status {
			grid-row: 4;
		}
		.k-brand,
		.k-searchbtn,
		.k-themebtn {
			min-height: 44px;
			min-width: 44px;
		}
		.k-searchbtn,
		.k-themebtn {
			height: 44px;
			justify-content: center;
		}
	}
	@media (max-width: 820px) {
		.k-app {
			grid-template-columns: 1fr;
			grid-template-rows: var(--bar-h) 44px 1fr minmax(54px, auto);
		}
		.k-main {
			grid-row: 3;
			grid-column: 1;
		}
		.k-top {
			gap: 8px;
			padding: 0 10px;
		}
		.k-brand small,
		.k-clock,
		.k-sep {
			display: none;
		}
		.k-brand {
			flex: 1 1 auto;
		}
		.k-brand b {
			font-size: 12px;
			overflow: hidden;
			text-overflow: ellipsis;
		}
		.k-searchbtn,
		.k-right {
			flex: none;
		}
		.k-searchbtn {
			margin-inline-start: auto;
			padding: 0 8px;
		}
		.k-searchbtn .k-kbd,
		.k-themebtn span {
			display: none;
		}
		.k-right {
			margin-inline-start: 0;
			gap: 6px;
		}
		.k-rail {
			grid-row: 4;
			grid-column: 1;
			flex-direction: row;
			border-inline-end: 0;
			border-top: 1px solid var(--line-2);
			padding: 0 0 env(safe-area-inset-bottom, 0px);
			overflow-x: auto;
			scrollbar-width: none;
		}
		.k-rail a {
			/* all eight destinations fit 320px; no sideways hunt for the bell */
			flex: 1 1 0;
			min-width: 0;
			min-height: 54px;
			justify-content: center;
			border-inline-start: 0;
			border-top: 2px solid transparent;
			padding: 7px 2px 5px;
		}
		.k-rail a span {
			max-width: 100%;
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
		}
		.k-rail a[aria-current='page'] {
			border-top-color: var(--accent);
		}
		.k-spacer {
			display: none;
		}
		.k-status {
			display: none;
		}
	}
</style>
