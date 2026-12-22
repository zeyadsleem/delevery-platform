<script lang="ts">
	import { Command, Dialog } from 'bits-ui';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import SearchIcon from '@lucide/svelte/icons/search';
	import { pop } from '#lib/motion.ts';

	let { open = $bindable(false) }: { open: boolean } = $props();
	let q = $state('');

	const pages = [
		{ label: 'لوحة التوزيع', href: '/admin/dispatch' },
		{ label: 'الخريطة المباشرة', href: '/admin/live' },
		{ label: 'لوحة الفرع', href: '/admin/branch' },
		{ label: 'النقل بين الفروع', href: '/admin/linehaul' },
		{ label: 'الخزينة والقيود', href: '/admin/money' },
		{ label: 'التقارير', href: '/admin/reports' },
		{ label: 'التسويات', href: '/admin/settlements' },
		{ label: 'التعريفات', href: '/admin/tariffs' },
		{ label: 'واجهة التاجر', href: '/merchant' },
		{ label: 'صندوق الرسائل', href: '/admin/notifications' },
		{ label: 'Webhooks', href: '/admin/webhooks' },
		{ label: 'API Keys', href: '/admin/api-keys' },
		{ label: 'سجل العمليات', href: '/admin/audit' }
	] as const;

	const shown = $derived(q.trim() ? pages.filter((p) => p.label.includes(q.trim())) : pages);

	function go(href: string) {
		open = false;
		q = '';
		// plain href on purpose: full navigation, no resolve() needed here
		void goto(href);
	}
	function search() {
		const term = q.trim();
		if (!term) return;
		go(`${resolve('/admin/search')}?q=${encodeURIComponent(term)}`);
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Portal>
		<Dialog.Overlay class="k-scrim" />
		<Dialog.Content
			class="k-palette"
			aria-describedby={undefined}
			onOpenAutoFocus={(e) => e.preventDefault()}
		>
			<div use:pop class="k-palette-in">
				<Dialog.Title class="k-sr">بحث سريع</Dialog.Title>
				<Command.Root shouldFilter={false} loop>
					<div class="k-pq">
						<SearchIcon size={15} aria-hidden="true" />
						<Command.Input
							bind:value={q}
							placeholder="رقم شحنة، هاتف، تاجر، مندوب، منطقة…"
							autofocus
							onkeydown={(e: KeyboardEvent) => {
								if (e.key === 'Enter' && !shown.length) search();
							}}
						/>
						<span class="k-kbd">Esc</span>
					</div>
					<Command.List class="k-pres">
						<Command.Group>
							<Command.GroupHeading class="k-pgrp">الصفحات</Command.GroupHeading>
							<Command.GroupItems>
								{#each shown as p (p.href)}
									<Command.Item class="k-pit" value={p.href} onSelect={() => go(p.href)}>
										<span class="k-t">{p.label}</span>
									</Command.Item>
								{/each}
							</Command.GroupItems>
						</Command.Group>
						{#if q.trim()}
							<Command.Group>
								<Command.GroupHeading class="k-pgrp">بحث</Command.GroupHeading>
								<Command.GroupItems>
									<Command.Item class="k-pit" value="search" onSelect={search}>
										<span class="k-t">ابحث عن «{q.trim()}» في الشحنات</span>
										<span class="k-m">Enter</span>
									</Command.Item>
								</Command.GroupItems>
							</Command.Group>
						{/if}
						{#if !shown.length && !q.trim()}
							<Command.Empty class="k-pgrp">لا نتائج</Command.Empty>
						{/if}
					</Command.List>
					<div class="k-pfoot">
						<span>↑↓ تنقل</span><span>Enter فتح</span><span>Esc إغلاق</span>
					</div>
				</Command.Root>
			</div>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>

<style>
	:global(.k-scrim) {
		position: fixed;
		inset: 0;
		background: var(--scrim);
		z-index: 60;
	}
	:global(.k-palette) {
		position: fixed;
		top: 9vh;
		left: 50%;
		translate: -50% 0;
		width: min(760px, 92vw);
		z-index: 61;
		background: var(--bg-2);
		border: 1px solid var(--line-3);
		box-shadow: var(--shadow-pop);
		color: var(--tx-1);
	}
	.k-pq {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0 14px;
		height: 48px;
		border-bottom: 1px solid var(--line-2);
		color: var(--tx-3);
	}
	.k-pq :global(input) {
		flex: 1;
		background: none;
		border: 0;
		outline: none;
		font: inherit;
		font-size: 14px;
		color: var(--tx-1);
	}
	.k-pq :global(input::placeholder) {
		color: var(--tx-3);
	}
	:global(.k-pres) {
		max-height: 52vh;
		overflow: auto;
		padding: 4px 0;
	}
	:global(.k-pgrp) {
		font-size: 13.5px;
		color: var(--tx-3);
		padding: 9px 14px 4px;
	}
	:global(.k-pit) {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 14px;
		font-size: 14px;
		color: var(--tx-2);
		cursor: pointer;
	}
	:global(.k-pit .k-t) {
		color: var(--tx-1);
	}
	:global(.k-pit .k-m) {
		margin-inline-start: auto;
		font-family: var(--f-mono);
		font-size: 13px;
		color: var(--tx-3);
	}
	:global(.k-pit[data-selected]) {
		background: var(--bg-3);
		box-shadow: inset -2px 0 0 var(--brand-accent);
	}
	.k-pfoot {
		display: flex;
		gap: 16px;
		padding: 8px 14px;
		border-top: 1px solid var(--line-2);
		font-size: 13px;
		color: var(--tx-3);
	}
	.k-kbd {
		font-family: var(--f-mono);
		font-size: 13.5px;
		border: 1px solid var(--line-2);
		padding: 1px 4px;
		color: var(--tx-2);
		line-height: 1.4;
	}
	:global(.k-sr) {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}

	@media (max-width: 820px) {
		:global(.k-palette) {
			top: 12px;
			width: calc(100vw - 24px);
		}
		.k-pq :global(input) {
			font-size: 16px;
			min-width: 0;
		}
		:global(.k-pit) {
			min-height: 44px;
		}
		:global(.k-pres) {
			max-height: 60dvh;
		}
	}
</style>
