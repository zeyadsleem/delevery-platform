<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { createQuery } from '@tanstack/svelte-query';
	import SunIcon from '@lucide/svelte/icons/sun';
	import MoonIcon from '@lucide/svelte/icons/moon';
	import LogOutIcon from '@lucide/svelte/icons/log-out';
	import SearchIcon from '@lucide/svelte/icons/search';
	import HomeIcon from '@lucide/svelte/icons/house';
	import PackageIcon from '@lucide/svelte/icons/package';
	import TruckIcon from '@lucide/svelte/icons/truck';
	import GridIcon from '@lucide/svelte/icons/layout-grid';
	import BellIcon from '@lucide/svelte/icons/bell';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import CommandPalette from '../console/CommandPalette.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';

	type Props = {
		title: string;
		crumb?: string;
		active?: string;
		/** Pages with their own integrated filter hide the header search trigger. */
		hideSearch?: boolean;
		children: Snippet;
	};
	let { title, crumb = '', active = '', hideSearch = false, children }: Props = $props();

	type Shell = { name: string; counts: { notifications: number; dispatch: number } };
	const shell = $derived((page.data as { shell?: Shell | null }).shell ?? null);

	// Realtime pulse: counts refresh client-side every 15s (TanStack Query),
	// no full-page server reloads. Falls back to the server-rendered counts.
	const pulse = createQuery(() => ({
		queryKey: ['pulse'],
		queryFn: async (): Promise<{ dispatch: number; notifications: number; at: number }> => {
			const res = await fetch('/api/pulse');
			if (!res.ok) throw new Error('pulse');
			return await res.json();
		},
		refetchInterval: 15_000,
		staleTime: 10_000
	}));
	const notifCount = $derived(pulse.data?.notifications ?? shell?.counts.notifications ?? 0);
	const dispatchCount = $derived(pulse.data?.dispatch ?? shell?.counts.dispatch ?? 0);

	// One navigation only (Odoo-style): top bar + mobile bottom bar.
	// Every module lives on the apps page, not in a duplicated sidebar.
	const bottom = [
		{ key: 'dashboard', label: 'الرئيسية', href: '/admin', icon: HomeIcon },
		{ key: 'shipments', label: 'الشحنات', href: '/admin/shipments', icon: PackageIcon },
		{ key: 'dispatch', label: 'التوزيع', href: '/admin/dispatch', icon: TruckIcon },
		{ key: 'apps', label: 'التطبيقات', href: '/admin/apps', icon: GridIcon }
	] as const;

	let theme = $state<'light' | 'dark'>('light');
	let paletteOpen = $state(false);
	let installPrompt = $state<Event | null>(null);
	onMount(() => {
		theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
		const onPrompt = (e: Event) => {
			e.preventDefault();
			installPrompt = e;
		};
		window.addEventListener('beforeinstallprompt', onPrompt);
		return () => window.removeEventListener('beforeinstallprompt', onPrompt);
	});
	async function install() {
		const p = installPrompt as unknown as { prompt: () => Promise<void> } | null;
		if (!p) return;
		await p.prompt();
		installPrompt = null;
	}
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
	}
</script>

<svelte:window onkeydown={onKeydown} />
<svelte:head><title>{title} · وصل</title></svelte:head>

<div class="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
	<header
		class="flex min-h-[62px] shrink-0 items-center gap-2 border-b bg-card px-3 md:gap-3 md:px-5"
	>
		<!-- Desktop only: on mobile the bottom bar already carries التطبيقات,
		     so a second copy in the header is duplicate navigation. -->
		<Button
			variant={active === 'apps' ? 'default' : 'ghost'}
			size="icon"
			href={resolve('/admin/apps')}
			aria-label="التطبيقات"
			title="التطبيقات"
			class="hidden md:inline-flex"
		>
			<GridIcon aria-hidden="true" />
		</Button>
		<a class="flex items-center gap-2" href={resolve('/admin')} aria-label="وصل — الرئيسية">
			<img
				src="/icons/icon.svg"
				alt=""
				width="36"
				height="36"
				class="rounded-[10px] object-cover"
			/>
			<b class="hidden text-xl sm:block">وصل</b>
		</a>
		<div class="mx-1 h-8 w-px bg-border" aria-hidden="true"></div>
		<div class="min-w-0">
			{#if crumb}<p class="hidden text-[13.5px] font-medium text-muted-foreground md:block">
					{crumb}
				</p>{/if}
			<h1 class="truncate text-base font-bold sm:text-lg md:text-[20px]">{title}</h1>
		</div>
		<!-- One search trigger at every width: icon button on mobile, field on desktop.
		     Hidden on pages whose toolbar already carries the page's one filter. -->
		{#if !hideSearch}
			<Button
				type="button"
				variant="outline"
				onclick={() => (paletteOpen = true)}
				aria-label="بحث سريع"
				title="بحث سريع"
				class="ms-1 w-11 shrink-0 bg-background px-0 font-normal text-muted-foreground lg:ms-4 lg:w-72 lg:justify-start lg:px-3"
			>
				<SearchIcon size={18} aria-hidden="true" /><span class="hidden lg:inline">
					ابحث عن شحنة أو قسم…
				</span><kbd class="ms-auto hidden text-[13px] lg:inline">Ctrl K</kbd>
			</Button>
		{/if}
		<div class="ms-auto flex items-center gap-1.5">
			<span
				class="me-1 hidden items-center gap-1.5 text-[13.5px] font-medium text-muted-foreground md:flex"
				title="بيانات محدثة لحظيًا"
			>
				<span class="size-2 rounded-full {pulse.isError ? 'bg-destructive' : 'bg-emerald-600'}"
				></span>
				مباشر
			</span>
			{#if installPrompt}
				<Button variant="outline" onclick={install}>
					<DownloadIcon aria-hidden="true" /><span class="hidden sm:inline">تثبيت التطبيق</span>
				</Button>
			{/if}
			<Button
				variant="ghost"
				size="icon"
				href={resolve('/admin/notifications')}
				aria-label="التنبيهات"
				class="relative"
			>
				<BellIcon aria-hidden="true" />
				{#if notifCount > 0}<Badge class="absolute -end-1 -top-1 px-1.5">{notifCount}</Badge>{/if}
			</Button>
			<Button
				variant="ghost"
				size="icon"
				onclick={toggleTheme}
				aria-label={theme === 'dark' ? 'المظهر النهاري' : 'المظهر الليلي'}
			>
				{#if theme === 'dark'}<SunIcon aria-hidden="true" />{:else}<MoonIcon
						aria-hidden="true"
					/>{/if}
			</Button>
			<form method="POST" action="/logout" class="m-0">
				<Button variant="ghost" size="icon" type="submit" aria-label="خروج" title="خروج">
					<LogOutIcon aria-hidden="true" class="rtl-flip" />
				</Button>
			</form>
		</div>
	</header>

	<main
		class="k-main flex min-h-0 flex-1 flex-col overflow-auto pb-[76px] md:pb-0"
		aria-label={title}
	>
		{@render children()}
	</main>

	<nav class="k-bottom" aria-label="التنقل">
		{#each bottom as n (n.key)}
			<a
				href={resolve(n.href)}
				data-sveltekit-preload-data="eager"
				aria-current={active === n.key ? 'page' : undefined}
			>
				<n.icon size={18} aria-hidden="true" /><span>{n.label}</span>
				{#if n.key === 'dispatch' && dispatchCount > 0}
					<Badge class="k-badge-dot">{dispatchCount}</Badge>
				{/if}
			</a>
		{/each}
	</nav>
</div>

<CommandPalette bind:open={paletteOpen} />

<style>
	.k-bottom {
		display: none;
	}
	@media (max-width: 767px) {
		.k-bottom {
			position: fixed;
			bottom: 0;
			inset-inline: 0;
			z-index: 50;
			display: grid;
			grid-template-columns: repeat(4, 1fr);
			background: var(--bg-2);
			border-top: 1px solid var(--line-2);
			padding: 6px 4px calc(6px + env(safe-area-inset-bottom, 0px));
		}
		.k-bottom a {
			position: relative;
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			gap: 3px;
			min-height: 52px;
			padding: 5px 2px;
			border-radius: 12px;
			font-size: 13.5px;
			font-weight: 500;
			color: var(--tx-2);
			text-decoration: none;
		}
		.k-bottom a[aria-current='page'] {
			background: var(--bg-sel);
			color: var(--tx-1);
			font-weight: 700;
		}
		:global(.k-badge-dot) {
			position: absolute;
			top: 2px;
			inset-inline-end: calc(50% - 22px);
		}
	}
</style>
