<script lang="ts">
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import AppShell from '#lib/features/shell/AppShell.svelte';
	import { formatDateTime, formatNumber, relativeAge } from '#lib/format.ts';
	import { untrack } from 'svelte';
	import { get } from 'svelte/store';
	import { createVirtualizer } from '@tanstack/svelte-virtual';
	import { SvelteURLSearchParams } from 'svelte/reactivity';

	let { data }: PageProps = $props();
	const page = $derived(data);
	const events = $derived(page.events);
	const selected = $derived(page.selected);

	const categoryLabel: Record<string, string> = {
		shipment: 'شحنة',
		money: 'مال',
		login: 'دخول',
		system: 'نظام'
	};
	const pillLabel: Record<string, string> = {
		success: 'نجح',
		info: 'معلومة',
		change: 'تعديل',
		sensitive: 'حساس',
		failed: 'فشل'
	};
	const pillClass: Record<string, string> = {
		success: 'ok',
		info: 'info',
		change: 'warn',
		sensitive: 'danger',
		failed: 'danger'
	};

	// TanStack Virtual: the audit page loads up to 150 events; only the
	// visible rows mount, inside a bounded scroll region.
	let auditScrollEl = $state<HTMLDivElement | null>(null);
	const auditVirtualizer = createVirtualizer({
		count: untrack(() => data.events.length),
		getScrollElement: () => auditScrollEl,
		estimateSize: () => 78,
		overscan: 8,
		initialRect: { width: 600, height: 640 }
	});
	$effect(() => {
		const count = events.length;
		const v = get(auditVirtualizer);
		if (v.options.count !== count) v.setOptions({ count });
	});
	function measureAuditRow(node: HTMLElement) {
		get(auditVirtualizer).measureElement(node);
	}

	let q = $state(untrack(() => data.q));
	let filtersOpen = $state(false);
	const category = $derived(data.category);

	const baseParams = $derived(() => {
		const p = new SvelteURLSearchParams();
		if (q) p.set('q', q);
		if (category !== 'all') p.set('category', category);
		return p.toString();
	});

	function hrefFor(cat: string): '/admin/audit' | `/admin/audit?${string}` {
		const p = new SvelteURLSearchParams();
		if (q) p.set('q', q);
		if (cat !== 'all') p.set('category', cat);
		const s = p.toString();
		return s ? `/admin/audit?${s}` : '/admin/audit';
	}
	function eventHref(id: string): `/admin/audit?${string}` {
		const p = new SvelteURLSearchParams(baseParams());
		p.set('event', id);
		return `/admin/audit?${p.toString()}`;
	}
	function pretty(json: string | null): string {
		if (!json) return '—';
		try {
			return JSON.stringify(JSON.parse(json), null, 2);
		} catch {
			return json;
		}
	}
</script>

<svelte:head>
	<title>سجل العمليات · وصل</title>
</svelte:head>

<AppShell title="سجل العمليات" crumb="النظام · التدقيق" active="audit">
	<div class="page">
		<div class="phead">
			<div>
				<h2>سجل العمليات</h2>
			</div>
			<div class="act">
				<form method="GET" class="relative" style="min-width:220px">
					<svg
						class="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
						width="16"
						height="16"
						viewBox="0 0 16 16"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<path d="M7.2 2.6a4.6 4.6 0 100 9.2 4.6 4.6 0 000-9.2zM10.7 10.7l2.8 2.8" />
					</svg>
					{#if category !== 'all'}<input type="hidden" name="category" value={category} />{/if}
					<Input
						name="q"
						bind:value={q}
						placeholder="صفِّ باسم أو كود"
						aria-label="تصفية السجل"
						class="ps-10"
					/>
				</form>
				<Button type="button" onclick={() => (filtersOpen = !filtersOpen)} variant="outline">
					<svg
						width="14"
						height="14"
						viewBox="0 0 16 16"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<path d="M2.4 3.4h11.2L9.4 8.6v4.4l-2.8-1.4V8.6z" />
					</svg> الفلاتر
				</Button>
			</div>
		</div>

		{#if filtersOpen}
			<Card.Root style="margin-bottom:12px;padding:10px 12px">
				<div class="seg">
					<a href={resolve(hrefFor('all'))}>
						<button class={category === 'all' ? 'on' : ''}>الكل</button>
					</a>
					<a href={resolve(hrefFor('money'))}>
						<button class={category === 'money' ? 'on' : ''}>
							مال {formatNumber(page.counts.money)}
						</button>
					</a>
					<a href={resolve(hrefFor('login'))}>
						<button class={category === 'login' ? 'on' : ''}>
							دخول {formatNumber(page.counts.login)}
						</button>
					</a>
					<a href={resolve(hrefFor('shipment'))}>
						<button class={category === 'shipment' ? 'on' : ''}>
							شحنة {formatNumber(page.counts.shipment)}
						</button>
					</a>
					<a href={resolve(hrefFor('system'))}>
						<button class={category === 'system' ? 'on' : ''}>
							نظام {formatNumber(page.counts.system)}
						</button>
					</a>
				</div>
			</Card.Root>
		{/if}

		<div class="split">
			<div class="grid" style="gap:12px">
				<Card.Root>
					<Card.Header>
						<h3>آخر العمليات</h3>
						<span class="sub">
							يعرض {formatNumber(events.length)} من {formatNumber(page.filtered)} مطابقة · الإجمالي {formatNumber(
								page.total
							)}
						</span>
						<div class="r"></div>
					</Card.Header>
					<Card.Content>
						{#if events.length === 0}
							<div class="empty">لا توجد عمليات مطابقة.</div>
						{:else}
							<div bind:this={auditScrollEl} style="max-height:640px;overflow:auto">
								<div style="position:relative;height:{$auditVirtualizer.getTotalSize()}px">
									{#each $auditVirtualizer.getVirtualItems() as vrow (vrow.key)}
										{@const e = events[vrow.index]}
										<a
											use:measureAuditRow
											data-index={vrow.index}
											class="audit-row"
											href={resolve(eventHref(e.id))}
											style="position:absolute;top:0;inset-inline:0;transform:translateY({vrow.start}px);display:flex;align-items:flex-start;gap:9px;padding:9px 0;border-bottom:1px solid var(--line);text-decoration:none;color:inherit"
										>
											<div style="flex:1;min-width:0">
												<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
													<span class="tag">{categoryLabel[e.category] ?? e.category}</span>
													<Badge variant="secondary" class="pill {pillClass[e.pill] ?? 'info'}">
														{pillLabel[e.pill] ?? e.pill}
													</Badge>
													<span class="tiny muted">{relativeAge(e.createdAt)}</span>
													<span class="code tiny" style="margin-inline-start:auto">
														{e.eventCode}
													</span>
												</div>
												<div
													style="font-size:14px;margin-top:4px"
													class:selected={selected?.id === e.id}
												>
													{e.title}
												</div>
												<div class="tiny muted" style="margin-top:2px">
													{e.actorName} · {e.actorRole}
												</div>
											</div>
										</a>
									{/each}
								</div>
							</div>
						{/if}
					</Card.Content>
				</Card.Root>
			</div>

			<div class="grid" style="gap:12px">
				<Card.Root>
					<Card.Header>
						<h3>تفاصيل الحدث</h3>
						<div class="r"><span class="tag mono">{selected?.eventCode ?? '—'}</span></div>
					</Card.Header>
					<Card.Content>
						{#if selected}
							<div style="display:flex;flex-direction:column">
								<div class="kv">
									<dt>المستخدم</dt>
									<dd style="margin-inline-start:auto">{selected.actorName}</dd>
								</div>
								<div class="kv">
									<dt>الدور</dt>
									<dd style="margin-inline-start:auto">{selected.actorRole}</dd>
								</div>
								<div class="kv">
									<dt>الجهاز</dt>
									<dd style="margin-inline-start:auto">{selected.device || '—'}</dd>
								</div>
								<div class="kv">
									<dt>IP</dt>
									<dd style="margin-inline-start:auto">
										<span class="code">{selected.ip || '—'}</span>
									</dd>
								</div>
								<div class="kv">
									<dt>الوقت</dt>
									<dd style="margin-inline-start:auto">{formatDateTime(selected.createdAt)}</dd>
								</div>
								<div class="kv" style="border-bottom:0">
									<dt>المعرف</dt>
									<dd style="margin-inline-start:auto">
										<span class="code">{selected.eventCode}</span>
									</dd>
								</div>
							</div>
							{#if selected.note}
								<div class="banner info" style="margin-top:10px"><div>{selected.note}</div></div>
							{/if}
						{:else}
							<div class="empty">اختر حدثا من القائمة.</div>
						{/if}
					</Card.Content>
				</Card.Root>
				<Card.Root>
					<Card.Header>
						<h3>ما الذي تغير</h3>
						<div class="r">
							{#if selected}<span class="tag">
									{categoryLabel[selected.category] ?? selected.category}
								</span>{/if}
						</div>
					</Card.Header>
					<Card.Content>
						{#if selected?.beforeJson || selected?.afterJson}
							<div style="display:flex;flex-direction:column;gap:9px">
								<div class="tiny muted">قبل</div>
								<div
									class="mono"
									style="direction:ltr;text-align:left;background:var(--surface-2);border:1px solid var(--line);border-radius:10px;padding:10px 11px;font-size: 13px;line-height:1.7;color:var(--ink-700);white-space:pre-wrap;overflow:auto;"
								>
									{pretty(selected.beforeJson)}
								</div>
								<div class="tiny muted">بعد</div>
								<div
									class="mono"
									style="direction:ltr;text-align:left;background:var(--surface-2);border:1px solid var(--line);border-radius:10px;padding:10px 11px;font-size: 13px;line-height:1.7;color:var(--ink-700);white-space:pre-wrap;overflow:auto;"
								>
									{pretty(selected.afterJson)}
								</div>
							</div>
						{:else}
							<div class="empty">لا توجد بيانات مسجّلة لهذا الحدث.</div>
						{/if}
					</Card.Content>
				</Card.Root>
			</div>
		</div>
	</div>
	<div
		class="foot-note"
		style="padding:0 22px 18px;font-size: 13.5px;color:var(--ink-400);text-align:center"
	>
		بتوقيت القاهرة
	</div>
</AppShell>
