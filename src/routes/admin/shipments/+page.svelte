<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	/* Every href on this page is resolve('/admin/shipments') plus a query string built by qs();
	   the rule cannot see through the template expression, so it is disabled for the file rather
	   than for six separate lines. */
	/* plain hrefs on purpose: full navigation, no resolve() needed here */
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import AppShell from '#lib/components/AppShell.svelte';
	import { formatMoney, formatNumber } from '#lib/format.ts';
	import { SvelteMap } from 'svelte/reactivity';

	let { data }: PageProps = $props();

	const list = $derived(data.list);
	// hours:minutes since registration, the same shape the board uses, because this list is
	// ordered by that number
	function age(minutes: number) {
		const h = Math.floor(minutes / 60);
		return `${h < 10 ? '0' : ''}${h}:${('0' + (minutes % 60)).slice(-2)}`;
	}
	const shown = $derived(list.rows.length);
	const firstIndex = $derived((list.page - 1) * list.perPage + 1);
	const lastIndex = $derived(Math.min(list.page * list.perPage, list.total));
	const pages = $derived(Math.max(1, Math.ceil(list.total / list.perPage)));
	const kanban = $derived.by(() => {
		const map = new SvelteMap<string, typeof list.rows>();
		for (const r of list.rows) {
			const arr = map.get(r.statusLabel) ?? [];
			arr.push(r);
			map.set(r.statusLabel, arr);
		}
		return [...map.entries()];
	});

	function qs(next: {
		branch?: string;
		q?: string;
		page?: number;
		closed?: boolean;
		view?: string;
	}) {
		const parts: string[] = [];
		const branch = next.branch ?? data.branch;
		const q = next.q ?? data.q;
		if (branch) parts.push(`branch=${encodeURIComponent(branch)}`);
		if (q) parts.push(`q=${encodeURIComponent(q)}`);
		if (next.page && next.page > 1) parts.push(`page=${next.page}`);
		if (next.closed ?? data.closed) parts.push('closed=1');
		if ((next.view ?? data.view) === 'kanban') parts.push('view=kanban');
		return parts.length ? `?${parts.join('&')}` : '';
	}
</script>

<AppShell title="الشحنات" crumb="التشغيل · كل الشحنات" active="shipments">
	<div class="s-page">
		<div class="s-head">
			<h2>الشحنات</h2>
			<span class="s-sub">
				{data.branch ? 'فرع واحد' : 'كل الفروع'} · {formatNumber(list.openTotal)} شحنة مفتوحة · مرتّبة
				بالعمر
			</span>
			<div class="s-acts">
				<Button
					href={`${resolve('/admin/shipments')}${qs({ view: 'list', page: 1 })}`}
					variant={data.view === 'list' ? 'default' : 'outline'}
				>
					قائمة
				</Button>
				<Button
					href={`${resolve('/admin/shipments')}${qs({ view: 'kanban', page: 1 })}`}
					variant={data.view === 'kanban' ? 'default' : 'outline'}
				>
					كانبان
				</Button>
				<Button href={resolve('/admin/shipments/new')}>شحنة جديدة</Button>
			</div>
		</div>

		<div class="s-views">
			<span class="s-vlabel">عروض محفوظة</span>
			{#each data.views as v (v.id)}
				<span class="s-view">
					<a class="s-vlink" href={`${resolve('/admin/shipments')}${v.query}`}>{v.name}</a>
					<form method="POST" action="?/deleteView" use:enhance>
						<input type="hidden" name="id" value={v.id} />
						<button class="s-vx" type="submit" aria-label={`حذف العرض ${v.name}`}>×</button>
					</form>
				</span>
			{:else}
				<span class="s-vnone">لا عروض محفوظة بعد</span>
			{/each}
			<form class="s-vsave" method="POST" action="?/saveView" use:enhance>
				<input type="hidden" name="query" value={qs({ page: 1 })} />
				<Input
					type="text"
					name="name"
					placeholder="اسم العرض لهذه التصفية"
					aria-label="اسم العرض المحفوظ"
					required
					minlength={2}
					maxlength={40}
				/>
				<Button type="submit" variant="outline" size="sm">حفظ</Button>
			</form>
		</div>

		<div class="s-filters">
			<div class="s-chips">
				<a
					class="s-chip"
					class:on={!data.branch}
					href={`${resolve('/admin/shipments')}${qs({ branch: '', page: 1 })}`}
				>
					كل الفروع<span class="s-c">{formatNumber(list.openTotal)}</span>
				</a>
				{#each list.branchCounts as b (b.id)}
					<a
						class="s-chip"
						class:on={data.branch === b.id}
						href={`${resolve('/admin/shipments')}${qs({ branch: b.id, page: 1 })}`}
					>
						{b.city} · {b.name}<span class="s-c">{formatNumber(b.count)}</span>
					</a>
				{/each}
			</div>
			<form class="s-search" method="GET" action={resolve('/admin/shipments')}>
				{#if data.branch}<input type="hidden" name="branch" value={data.branch} />{/if}
				{#if data.closed}<input type="hidden" name="closed" value="1" />{/if}
				<Input
					type="search"
					name="q"
					value={data.q}
					placeholder="رقم، مستلم، هاتف، مرجع التاجر"
					aria-label="بحث في الشحنات"
				/>
				<Button type="submit" variant="outline">بحث</Button>
			</form>
			<a
				class="s-chip s-toggle"
				class:on={data.closed}
				href={`${resolve('/admin/shipments')}${qs({ closed: !data.closed, page: 1 })}`}
			>
				{data.closed ? 'المفتوحة فقط' : 'إظهار المغلقة'}
			</a>
		</div>

		{#if data.view === 'kanban'}
			<div class="s-kanban">
				{#each kanban as [status, rows] (status)}
					<section class="s-col">
						<h3>{status} <span>{rows.length}</span></h3>
						{#each rows as r (r.id)}
							<a class="s-card" href={resolve('/shipment/[code]', { code: r.code })}>
								<b dir="ltr">{r.code}</b>
								<span>{r.areaName || '—'} · {r.merchantName || '—'}</span>
								<span>{r.courierName || 'غير مسند'} · <bdi>{formatMoney(r.codAmount)}</bdi></span>
							</a>
						{/each}
					</section>
				{:else}
					<p class="s-empty">لا توجد شحنات مطابقة.</p>
				{/each}
			</div>
		{:else}
			<div class="s-tablewrap">
				<Table.Root>
					<Table.Header>
						<Table.Row>
							<Table.Head class="s-id">رقم الشحنة</Table.Head>
							<Table.Head>الحالة</Table.Head>
							<Table.Head>المندوب</Table.Head>
							<Table.Head class="s-area">المنطقة</Table.Head>
							<Table.Head class="s-merchant">التاجر</Table.Head>
							<Table.Head class="s-num s-amt">عند التسليم</Table.Head>
							<Table.Head class="s-num">العمر</Table.Head>
							<Table.Head class="s-open">فتح</Table.Head>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each list.rows as r (r.id)}
							<Table.Row>
								<Table.Cell class="s-id">
									<a href={resolve('/shipment/[code]', { code: r.code })}>{r.code}</a>
								</Table.Cell>
								<Table.Cell>
									<span class="s-stage s-t-{r.tone}">
										<i aria-hidden="true"></i>{r.statusLabel}
									</span>
								</Table.Cell>
								<Table.Cell class={['s-who', !r.courierName && 'none']}>
									{r.courierName || '— غير مسند'}
								</Table.Cell>
								<Table.Cell class="s-area">{r.areaName || '—'}</Table.Cell>
								<Table.Cell class="s-merchant">{r.merchantName || '—'}</Table.Cell>
								<Table.Cell class="s-amt"><bdi>{formatMoney(r.codAmount)}</bdi></Table.Cell>
								<Table.Cell class="s-age">
									<bdi>{age(Math.floor(r.ageMs / 60_000))}</bdi>
								</Table.Cell>
								<Table.Cell class="s-open">
									<Button
										href={resolve('/shipment/[code]', { code: r.code })}
										variant="outline"
										size="sm"
									>
										فتح
									</Button>
								</Table.Cell>
							</Table.Row>
						{:else}
							<Table.Row>
								<Table.Cell colspan={8} class="s-empty">
									لا توجد شحنات مطابقة بين المفتوحة.
									{#if !data.closed}
										<Button
											href={`${resolve('/admin/shipments')}${qs({ closed: true, page: 1 })}`}
											variant="outline"
											size="sm"
										>
											ابحث في المغلقة أيضا
										</Button>
									{/if}
								</Table.Cell>
							</Table.Row>
						{/each}
					</Table.Body>
				</Table.Root>
			</div>
		{/if}
		<div class="s-foot">
			<span class="s-count">
				{shown
					? `${formatNumber(firstIndex)}–${formatNumber(lastIndex)} من ${formatNumber(list.total)}`
					: 'لا نتائج'}
			</span>
			{#if pages > 1}
				<span class="s-pager">
					{#if list.page > 1}
						<Button
							href={`${resolve('/admin/shipments')}${qs({ page: list.page - 1 })}`}
							variant="outline"
							size="sm"
						>
							السابق
						</Button>
					{/if}
					<span class="s-page-n">{formatNumber(list.page)} من {formatNumber(pages)}</span>
					{#if list.page < pages}
						<Button
							href={`${resolve('/admin/shipments')}${qs({ page: list.page + 1 })}`}
							variant="outline"
							size="sm"
						>
							التالي
						</Button>
					{/if}
				</span>
			{/if}
			<span class="s-hint"> الأقدم أولًا </span>
		</div>
	</div>
</AppShell>

<style>
	.s-page {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}
	.s-head {
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 12px 20px 11px;
		border-bottom: 1px solid var(--line-1);
		flex: none;
	}
	.s-head h2 {
		font-size: var(--fs-h1);
		font-weight: 500;
		margin: 0;
	}
	.s-sub {
		font-size: var(--fs-meta);
		color: var(--tx-3);
	}
	.s-acts {
		display: flex;
		gap: 8px;
	}
	.s-back {
		font-size: var(--fs-meta);
		color: var(--tx-3);
		text-decoration: none;
		border-bottom: 1px solid transparent;
		padding-bottom: 1px;
	}
	.s-back:hover {
		color: var(--tx-1);
		border-bottom-color: var(--line-3);
	}
	.s-views {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
		padding: 6px 20px;
		border-bottom: 1px solid var(--line-1);
		font-size: var(--fs-meta);
	}
	.s-vlabel {
		color: var(--tx-3);
	}
	.s-view {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		border: 1px solid var(--line-2);
	}
	.s-vlink {
		color: var(--tx-2);
		text-decoration: none;
		padding: 3px 8px;
	}
	.s-vlink:hover {
		color: var(--tx-1);
		background: var(--state-hover);
	}
	.s-vx {
		font: inherit;
		background: none;
		border: 0;
		border-inline-start: 1px solid var(--line-2);
		color: var(--tx-3);
		cursor: pointer;
		padding: 2px 6px;
	}
	.s-vx:hover {
		color: var(--st-fail-tx);
	}
	.s-vnone {
		color: var(--tx-3);
	}
	.s-vsave {
		display: flex;
		gap: 6px;
		margin-inline-start: auto;
	}
	.s-vsave input {
		font: inherit;
		font-size: var(--fs-meta);
		background: none;
		color: var(--tx-1);
		border: 1px solid var(--line-2);
		padding: 4px 8px;
		width: 190px;
	}
	.s-filters {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 20px;
		border-bottom: 1px solid var(--line-1);
		flex: none;
		flex-wrap: wrap;
	}
	.s-chips {
		display: flex;
		gap: 2px;
		flex-wrap: wrap;
	}
	.s-chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: var(--fs-meta);
		color: var(--tx-2);
		text-decoration: none;
		padding: 5px 10px;
		border: 1px solid transparent;
	}
	.s-chip:hover {
		color: var(--tx-1);
		background: var(--state-hover);
	}
	.s-chip.on {
		color: var(--tx-1);
		border-color: var(--line-3);
		background: var(--bg-3);
	}
	.s-c {
		font-family: var(--f-mono);
		font-size: 13px;
		color: var(--tx-3);
		border-inline-start: 1px solid var(--line-2);
		padding-inline-start: 6px;
		unicode-bidi: isolate;
	}
	.s-search {
		margin-inline-start: auto;
		display: flex;
		gap: 6px;
	}
	.s-search input {
		font: inherit;
		font-size: var(--fs-meta);
		background: none;
		color: var(--tx-1);
		border: 1px solid var(--line-2);
		padding: 5px 9px;
		min-width: 240px;
	}
	.s-search input:focus {
		outline: 1px solid var(--accent);
		outline-offset: -1px;
	}
	.s-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font: inherit;
		font-size: var(--fs-meta);
		padding: 6px 11px;
		border: 1px solid var(--line-2);
		background: none;
		color: var(--tx-2);
		white-space: nowrap;
		text-decoration: none;
		cursor: pointer;
	}
	.s-btn:hover {
		color: var(--tx-1);
		border-color: var(--line-3);
	}
	.s-sm {
		padding: 3px 8px;
		font-size: 13px;
	}
	.s-kanban {
		display: flex;
		gap: 14px;
		overflow-x: auto;
		padding: 16px 20px;
		align-items: flex-start;
		flex: 1;
		min-height: 0;
	}
	.s-col {
		min-width: 260px;
		max-width: 300px;
		flex: 1;
		background: var(--bg-3);
		border: 1px solid var(--line-2);
		border-radius: 14px;
		padding: 12px;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.s-col h3 {
		margin: 0;
		font-size: 16px;
		display: flex;
		justify-content: space-between;
	}
	.s-card {
		display: flex;
		flex-direction: column;
		gap: 4px;
		background: var(--bg-2);
		border: 1px solid var(--line-2);
		border-radius: 12px;
		padding: 12px;
		color: var(--tx-1);
		text-decoration: none;
		font-size: 14.5px;
	}
	.s-card span {
		color: var(--tx-2);
	}
	.s-tablewrap {
		flex: 1;
		min-height: 0;
		overflow: auto;
	}
	.s-table {
		width: 100%;
		border-collapse: collapse;
		font-size: var(--fs-body);
	}
	.s-table thead th {
		position: sticky;
		top: 0;
		z-index: 1;
		background: var(--bg-2);
		border-bottom: 1px solid var(--line-2);
		font-size: var(--fs-label);
		font-weight: var(--label-weight);
		color: var(--tx-3);
		text-align: start;
		padding: 7px var(--pad);
		white-space: nowrap;
	}
	.s-table tbody tr {
		height: var(--rh);
		border-bottom: 1px solid var(--line-1);
	}
	.s-table tbody tr:nth-child(even) {
		background: var(--zebra);
	}
	.s-table tbody tr:hover {
		background: var(--bg-3);
	}
	.s-table td {
		padding: 0 var(--pad);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		color: var(--tx-2);
	}
	.s-id a {
		font-family: var(--f-mono);
		font-size: 13px;
		color: var(--tx-2);
		text-decoration: none;
		direction: ltr;
		unicode-bidi: isolate;
	}
	.s-id a:hover {
		color: var(--tx-1);
		text-decoration: underline;
	}
	.s-stage {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.s-stage i {
		width: 7px;
		height: 7px;
		display: block;
	}
	.s-t-new i {
		background: var(--st-new);
	}
	.s-t-branch i {
		background: var(--st-branch);
	}
	.s-t-transit i {
		background: var(--st-move);
	}
	.s-t-courier i {
		background: var(--st-courier);
	}
	.s-t-done i {
		background: var(--st-done);
	}
	.s-t-failed i {
		background: var(--accent);
	}
	.s-t-muted i {
		background: var(--tx-3);
	}
	.s-who.none {
		color: var(--tx-3);
	}
	.s-num,
	.s-amt,
	.s-age {
		text-align: end;
	}
	.s-amt,
	.s-age {
		font-family: var(--f-mono);
		color: var(--tx-1);
	}
	.s-open {
		width: 1%;
		text-align: end;
	}
	.s-empty {
		text-align: center;
		color: var(--tx-3);
		padding: 22px 0 !important;
	}
	.s-foot {
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 7px 20px;
		border-top: 1px solid var(--line-1);
		font-size: 13px;
		color: var(--tx-3);
		flex: none;
	}
	.s-count {
		font-family: var(--f-mono);
	}
	.s-pager {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.s-page-n {
		font-family: var(--f-mono);
	}
	.s-hint {
		margin-inline-start: auto;
	}
	@media (max-width: 900px) {
		.s-page {
			overflow: visible;
		}
		.s-head {
			flex-wrap: wrap;
			gap: 6px 10px;
			padding: 11px 12px 10px;
		}
		.s-filters {
			padding: 8px 12px;
		}
		.s-chips {
			flex-wrap: nowrap;
			overflow-x: auto;
			scrollbar-width: none;
			width: 100%;
		}
		.s-chips::-webkit-scrollbar {
			display: none;
		}
		.s-chip {
			flex: none;
		}
		.s-search {
			margin-inline-start: 0;
			width: 100%;
		}
		.s-search input {
			min-width: 0;
			flex: 1;
		}
		.s-tablewrap {
			overflow-x: auto;
		}
		.s-table {
			min-width: 640px;
		}
		.s-foot {
			flex-wrap: wrap;
			gap: 8px;
			padding: 7px 12px;
		}
		.s-hint {
			width: 100%;
			margin-inline-start: 0;
		}
	}
	@media (max-width: 700px) {
		/* The row's identity must not be the thing that scrolls away. The area, the merchant and
		   the amount are the widest cells and the least needed on a phone; the shipment number,
		   its state, who carries it, its age and the way in all fit without a scroll. */
		.s-tablewrap {
			overflow-x: visible;
		}
		.s-table {
			min-width: 0;
		}
		.s-table th,
		.s-table td {
			padding-inline: 6px;
		}
		.s-area,
		.s-merchant,
		.s-amt {
			display: none;
		}
	}
</style>
