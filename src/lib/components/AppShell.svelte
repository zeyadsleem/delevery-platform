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
	import CommandPalette from './console/CommandPalette.svelte';
	import * as Sidebar from '#lib/components/ui/sidebar/index.js';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { press } from '#lib/motion.ts';

	type Props = { title: string; crumb?: string; active?: string; children: Snippet };
	let { title, crumb = '', active = '', children }: Props = $props();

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
	<Sidebar.Provider class="h-dvh overflow-hidden bg-background text-foreground">
		<Sidebar.Root
			side="right"
			collapsible="none"
			class="hidden border-e border-sidebar-border md:flex"
		>
			<Sidebar.Header class="p-4 pb-2">
				<a class="flex items-center gap-2.5 px-2" href={resolve('/admin')}>
					<img
						src="/icons/logo.png"
						alt=""
						width="38"
						height="38"
						class="rounded-[10px] object-cover"
					/>
					<span>
						<b class="block text-xl leading-tight">وصل</b><small
							class="block text-[13px] text-muted-foreground"
						>
							إدارة التوصيل
						</small>
					</span>
				</a>
			</Sidebar.Header>
			<Sidebar.Content class="px-2 pb-4">
				{#each groups as g (g.label)}
					<Sidebar.Group>
						<Sidebar.GroupLabel class="text-[13px] font-bold">{g.label}</Sidebar.GroupLabel>
						<Sidebar.GroupContent>
							<Sidebar.Menu>
								{#each g.items as n (n.key)}
									<Sidebar.MenuItem>
										<Sidebar.MenuButton
											isActive={active === n.key}
											class="h-11 gap-2.5 rounded-xl px-3 font-medium data-active:font-bold"
										>
											{#snippet child({ props })}
												<a
													href={resolve(n.href)}
													aria-current={active === n.key ? 'page' : undefined}
													{...props}
												>
													<n.icon size={19} aria-hidden="true" /><span>{n.label}</span>
													{#if n.key === 'notifications' && shell && shell.counts.notifications > 0}
														<Badge class="ms-auto">{shell.counts.notifications}</Badge>
													{/if}
												</a>
											{/snippet}
										</Sidebar.MenuButton>
									</Sidebar.MenuItem>
								{/each}
							</Sidebar.Menu>
						</Sidebar.GroupContent>
					</Sidebar.Group>
				{/each}
			</Sidebar.Content>
		</Sidebar.Root>

		<Sidebar.Inset class="min-w-0 overflow-hidden">
			<header class="flex min-h-[62px] items-center gap-3 border-b bg-card px-4 md:px-6">
				<a class="flex items-center gap-2 md:hidden" href={resolve('/admin')}>
					<img
						src="/icons/logo.png"
						alt=""
						width="34"
						height="34"
						class="rounded-[10px] object-cover"
					/><b class="text-lg">وصل</b>
				</a>
				<div class="min-w-0">
					{#if crumb}<p class="hidden text-[13.5px] font-medium text-muted-foreground md:block">{crumb}</p>{/if}
					<h1 class="truncate text-lg font-bold md:text-[20px]">{title}</h1>
				</div>
				<button type="button" onclick={() => (paletteOpen = true)} class="ms-4 hidden h-11 w-72 items-center gap-2 rounded-xl border bg-background px-3 text-start text-[15px] text-muted-foreground lg:flex">
					<SearchIcon size={18} aria-hidden="true" /><span>ابحث عن شحنة أو قسم…</span><kbd class="ms-auto text-[13px]">Ctrl K</kbd>
				</button>
				<div class="ms-auto flex gap-1.5">
					<Button
						variant="outline"
						size="icon"
						aria-label="التطبيقات"
						title="التطبيقات"
						onclick={() => (moreOpen = true)}
					>
						<GridIcon aria-hidden="true" />
					</Button>
					<Button
						variant="outline"
						size="icon"
						aria-label="بحث سريع"
						onclick={() => (paletteOpen = true)}
					>
						<SearchIcon aria-hidden="true" />
					</Button>
					<Button
						variant="outline"
						size="icon"
						onclick={toggleTheme}
						aria-label={theme === 'dark' ? 'المظهر النهاري' : 'المظهر الليلي'}
					>
						{#if theme === 'dark'}<SunIcon aria-hidden="true" />{:else}<MoonIcon
								aria-hidden="true"
							/>{/if}
					</Button>
					<form method="POST" action="/logout" class="m-0">
						<Button variant="outline" size="icon" type="submit" aria-label="خروج" title="خروج">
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
		</Sidebar.Inset>
	</Sidebar.Provider>

	<nav class="k-bottom" aria-label="التنقل">
		{#each bottom as n (n.key)}
			<a href={resolve(n.href)} aria-current={active === n.key ? 'page' : undefined}>
				<n.icon size={21} aria-hidden="true" /><span>{n.label}</span>
			</a>
		{/each}
		<button
			type="button"
			class:on={moreActive || moreOpen}
			aria-expanded={moreOpen}
			onclick={() => (moreOpen = true)}
		>
			<GridIcon size={21} aria-hidden="true" /><span>المزيد</span>
			{#if shell && shell.counts.notifications > 0}
				<Badge class="k-badge-dot">{shell.counts.notifications}</Badge>
			{/if}
		</button>
	</nav>

	<Sheet.Root bind:open={moreOpen}>
		<Sheet.Content side="bottom" class="max-h-[92dvh] overflow-y-auto rounded-t-2xl p-4 pb-6">
			<Sheet.Header class="p-0 pb-2 text-start">
				<Sheet.Title class="text-xl">التطبيقات</Sheet.Title>
			</Sheet.Header>
			{#each groups as g (g.label)}
				<p class="mt-4 mb-2 text-[13px] font-bold text-muted-foreground">{g.label}</p>
				<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
					{#each g.items as n (n.key)}
						<a
							class="relative flex min-h-[62px] items-center gap-2.5 rounded-xl border bg-card p-3 text-[15px] font-semibold shadow-sm aria-[current=page]:border-primary aria-[current=page]:bg-accent"
							href={resolve(n.href)}
							aria-current={active === n.key ? 'page' : undefined}
							onclick={() => (moreOpen = false)}
						>
							<span class="grid size-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground"><n.icon size={22} aria-hidden="true" /></span><span>{n.label}</span>
							{#if n.key === 'notifications' && shell && shell.counts.notifications > 0}
								<Badge class="absolute end-2 top-2">{shell.counts.notifications}</Badge>
							{/if}
						</a>
					{/each}
				</div>
			{/each}
		</Sheet.Content>
	</Sheet.Root>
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
		:global(.k-badge-dot) {
			position: absolute;
			top: 2px;
			inset-inline-end: calc(50% - 22px);
		}
	}
</style>
