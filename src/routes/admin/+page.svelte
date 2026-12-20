<script lang="ts">
	import AppShell from '#lib/components/AppShell.svelte';
	import MoneyBoard from '#lib/components/MoneyBoard.svelte';
	import { resolve } from '$app/paths';
	import PackageIcon from '@lucide/svelte/icons/package';
	import TruckIcon from '@lucide/svelte/icons/truck';
	import MapIcon from '@lucide/svelte/icons/map';
	import LandmarkIcon from '@lucide/svelte/icons/landmark';
	import ReceiptIcon from '@lucide/svelte/icons/receipt-text';
	import ChartIcon from '@lucide/svelte/icons/chart-column';
	import StoreIcon from '@lucide/svelte/icons/store';
	import BuildingIcon from '@lucide/svelte/icons/building-2';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const apps = [
		{ label: 'الشحنات', desc: 'قائمة وكانبان وبحث', href: '/admin/shipments', icon: PackageIcon },
		{ label: 'التوزيع', desc: 'إسناد المناديب', href: '/admin/dispatch', icon: TruckIcon },
		{ label: 'الخريطة', desc: 'الحركة المباشرة', href: '/admin/live', icon: MapIcon },
		{ label: 'الفروع', desc: 'الاستلام والتحويل', href: '/admin/branch', icon: BuildingIcon },
		{ label: 'الخزينة', desc: 'القيود والعهدة', href: '/admin/money', icon: LandmarkIcon },
		{ label: 'التسويات', desc: 'مستحقات التجار', href: '/admin/settlements', icon: ReceiptIcon },
		{ label: 'التقارير', desc: 'الأداء والفترات', href: '/admin/reports', icon: ChartIcon },
		{ label: 'التجار', desc: 'بوابة التجار', href: '/merchant', icon: StoreIcon }
	] as const;
</script>

<svelte:head><title>الرئيسية · وصل</title></svelte:head>

<AppShell title="الرئيسية" active="dashboard">
	<section class="apps" aria-label="التطبيقات">
		{#each apps as a (a.href)}
			<a class="app" href={resolve(a.href)}>
				<span class="ic"><a.icon size={24} aria-hidden="true" /></span>
				<b>{a.label}</b>
				<small>{a.desc}</small>
			</a>
		{/each}
	</section>
	<MoneyBoard
		data={data.money}
		title="اليوم في الشبكة"
		subtitle=""
		basePath="/admin"
		rangeLabels={{ today: 'اليوم', week: 'هذا الأسبوع', month: 'هذا الشهر' }}
	/>
</AppShell>

<style>
	.apps {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 14px;
		padding: 18px 22px 4px;
	}
	.app {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 18px;
		background: var(--bg-2);
		border: 1px solid var(--line-2);
		border-radius: 16px;
		color: var(--tx-1);
		text-decoration: none;
		font-size: 16px;
	}
	.app:hover {
		border-color: var(--primary-solid);
	}
	.app small {
		color: var(--tx-2);
		font-size: 14px;
	}
	.ic {
		display: grid;
		place-items: center;
		width: 48px;
		height: 48px;
		border-radius: 14px;
		background: var(--primary-solid);
		color: #fff;
		margin-bottom: 6px;
	}
	@media (max-width: 900px) {
		.apps {
			grid-template-columns: repeat(2, 1fr);
			padding: 14px 14px 2px;
		}
	}
</style>
