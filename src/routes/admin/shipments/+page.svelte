<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import ChevronLeftIcon from '@lucide/svelte/icons/chevron-left';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import PlusIcon from '@lucide/svelte/icons/plus';
	/* Every href on this page is resolve('/admin/shipments') plus a query string built by qs();
	   the rule cannot see through the template expression, so it is disabled for the file rather
	   than for six separate lines. */
	/* plain hrefs on purpose: full navigation, no resolve() needed here */
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import AppShell from '#lib/features/shell/AppShell.svelte';
	import { countLabelAr, formatNumber } from '#lib/format.ts';
	import { tonePill } from '#lib/status.ts';
	import { SvelteMap } from 'svelte/reactivity';

	let { data }: PageProps = $props();
	// A button + state, not <details>: Chrome clips an absolutely-positioned
	// panel inside ::details-content, so the open panel never painted.
	let viewsOpen = $state(false);

	const list = $derived(data.list);
	// Age in words («4 أيام وساعتان»), never a bare 115:58 that reads as a clock time.
	// Digits are bidi-isolated, or «و20» reorders against the Arabic around it.
	const iso = (text: string) => text.replace(/(\d[\d,]*)/g, '\u2066$1\u2069');
	function ageLabel(ageMs: number) {
		const minutes = Math.floor(ageMs / 60_000);
		if (minutes < 60)
			return countLabelAr(Math.max(minutes, 1), 'دقيقة', 'دقيقتان', 'دقائق', 'دقيقة');
		const hours = Math.floor(minutes / 60);
		if (hours < 24) {
			const rest = minutes % 60;
			const h = countLabelAr(hours, 'ساعة', 'ساعتان', 'ساعات', 'ساعة');
			return rest ? `${h} و${countLabelAr(rest, 'دقيقة', 'دقيقتان', 'دقائق', 'دقيقة')}` : h;
		}
		const days = Math.floor(hours / 24);
		const rest = hours % 24;
		const d = countLabelAr(days, 'يوم', 'يومان', 'أيام', 'يومًا');
		return rest ? `${d} و${countLabelAr(rest, 'ساعة', 'ساعتان', 'ساعات', 'ساعة')}` : d;
	}
	// Phone width gets the largest unit only; the full age stays in the title.
	function ageShort(ageMs: number) {
		const minutes = Math.floor(ageMs / 60_000);
		if (minutes < 60)
			return iso(countLabelAr(Math.max(minutes, 1), 'دقيقة', 'دقيقتان', 'دقائق', 'دقيقة'));
		const hours = Math.floor(minutes / 60);
		if (hours < 24) return iso(countLabelAr(hours, 'ساعة', 'ساعتان', 'ساعات', 'ساعة'));
		return iso(countLabelAr(Math.floor(hours / 24), 'يوم', 'يومان', 'أيام', 'يومًا'));
	}
	const shown = $derived(list.rows.length);
	const firstIndex = $derived((list.page - 1) * list.perPage + 1);
	const lastIndex = $derived(Math.min(list.page * list.perPage, list.total));
	const pages = $derived(Math.max(1, Math.ceil(list.total / list.perPage)));
	// Only branches that actually hold open shipments (plus the selected one, so the
	// select never loses its current value); zero-count branches are clutter.
	const branchOptions = $derived(
		list.branchCounts.filter((b) => b.count > 0 || b.id === data.branch)
	);
	const allBranchesOpen = $derived(list.branchCounts.reduce((sum, b) => sum + b.count, 0));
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

<!-- No crumb and no page <h2>: the shell header already says «الشحنات» once.
     hideSearch: the toolbar filter below is this page's one search, so the
     header's global search trigger is not repeated next to it. -->
<AppShell title="الشحنات" active="shipments" hideSearch>
	<div class="s-page">
		<div class="s-toolbar">
			<div class="s-row">
				<p class="s-meta">
					<b>{formatNumber(list.openTotal)}</b> شحنة مفتوحة{data.branch
						? ' في هذا الفرع'
						: ' في كل الفروع'} · الأقدم أولًا
				</p>
				<div class="s-acts">
					<div class="s-seg" role="group" aria-label="طريقة العرض">
						<a
							class:on={data.view === 'list'}
							aria-current={data.view === 'list' ? 'page' : undefined}
							href={`${resolve('/admin/shipments')}${qs({ view: 'list', page: 1 })}`}
						>
							قائمة
						</a>
						<a
							class:on={data.view === 'kanban'}
							aria-current={data.view === 'kanban' ? 'page' : undefined}
							href={`${resolve('/admin/shipments')}${qs({ view: 'kanban', page: 1 })}`}
						>
							كانبان
						</a>
					</div>
					<Button href={resolve('/admin/shipments/new')}>
						<PlusIcon aria-hidden="true" />شحنة جديدة
					</Button>
				</div>
			</div>

			<div class="s-row s-filters">
				<form class="s-search" method="GET" action={resolve('/admin/shipments')}>
					{#if data.branch}<input type="hidden" name="branch" value={data.branch} />{/if}
					{#if data.closed}<input type="hidden" name="closed" value="1" />{/if}
					{#if data.view === 'kanban'}<input type="hidden" name="view" value="kanban" />{/if}
					<Input
						type="search"
						name="q"
						value={data.q}
						placeholder="تصفية برقم الشحنة أو المستلم أو الهاتف أو مرجع التاجر"
						aria-label="تصفية الشحنات"
						class="s-search-input"
					/>
					<Button type="submit" variant="outline">تصفية</Button>
					{#if data.q}
						<Button
							href={`${resolve('/admin/shipments')}${qs({ q: '', page: 1 })}`}
							variant="ghost"
						>
							مسح
						</Button>
					{/if}
				</form>

				<form class="s-branch" method="GET" action={resolve('/admin/shipments')}>
					{#if data.q}<input type="hidden" name="q" value={data.q} />{/if}
					{#if data.closed}<input type="hidden" name="closed" value="1" />{/if}
					{#if data.view === 'kanban'}<input type="hidden" name="view" value="kanban" />{/if}
					<label class="s-sr" for="s-branch-select">الفرع</label>
					<select
						id="s-branch-select"
						name="branch"
						class="s-select"
						onchange={(e) => e.currentTarget.form?.requestSubmit()}
					>
						<option value="" selected={!data.branch}>
							كل الفروع ({formatNumber(allBranchesOpen)})
						</option>
						{#each branchOptions as b (b.id)}
							<option value={b.id} selected={data.branch === b.id}>
								{b.city} · {b.name} ({formatNumber(b.count)})
							</option>
						{/each}
					</select>
				</form>

				<Button
					href={`${resolve('/admin/shipments')}${qs({ closed: !data.closed, page: 1 })}`}
					variant={data.closed ? 'secondary' : 'outline'}
					aria-pressed={data.closed}
				>
					{data.closed ? 'المغلقة ظاهرة' : 'إظهار المغلقة'}
				</Button>

				<!-- Saved views stay collapsed behind one control, however many pile up. -->
				<div class="s-saved">
					<button
						type="button"
						class="s-saved-btn"
						aria-expanded={viewsOpen}
						onclick={() => (viewsOpen = !viewsOpen)}
					>
						عروض محفوظة{#if data.views.length}
							<span class="s-saved-n">{formatNumber(data.views.length)}</span>{/if}
					</button>
					{#if viewsOpen}
						<div class="s-saved-panel">
							{#if data.views.length}
								<div class="s-saved-list">
									{#each data.views as v (v.id)}
										<span class="s-view">
											<a class="s-vlink" href={`${resolve('/admin/shipments')}${v.query}`}>
												{v.name}
											</a>
											<form method="POST" action="?/deleteView" use:enhance>
												<input type="hidden" name="id" value={v.id} />
												<button class="s-vx" type="submit" aria-label={`حذف العرض ${v.name}`}>
													×
												</button>
											</form>
										</span>
									{/each}
								</div>
							{:else}
								<p class="s-vnone">لا عروض محفوظة بعد — صفِّ ثم احفظ التصفية كعرض.</p>
							{/if}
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
									class="s-vsave-input"
								/>
								<Button type="submit" variant="outline">حفظ العرض</Button>
							</form>
						</div>
					{/if}
				</div>
			</div>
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
								<span>
									{r.courierName || 'غير مسند'} ·
									<span class="s-money-num" dir="ltr">{formatNumber(r.codAmount)}</span> ج.م
								</span>
								<span class="s-card-age">العمر: {iso(ageLabel(r.ageMs))}</span>
							</a>
						{/each}
					</section>
				{:else}
					<p class="s-empty">لا توجد شحنات مطابقة.</p>
				{/each}
			</div>
		{:else}
			<div class="s-tablewrap">
				<Table.Root class="s-table">
					<colgroup>
						<col class="s-col-id" />
						<col class="s-col-status" />
						<col class="s-col-who" />
						<col class="s-col-area" />
						<col class="s-col-merchant" />
						<col class="s-col-amt" />
						<col class="s-col-age" />
						<col class="s-col-open" />
					</colgroup>
					<Table.Header>
						<Table.Row>
							<Table.Head>رقم الشحنة</Table.Head>
							<Table.Head>الحالة</Table.Head>
							<Table.Head class="s-who">المندوب</Table.Head>
							<Table.Head class="s-area">المنطقة</Table.Head>
							<Table.Head class="s-merchant">التاجر</Table.Head>
							<Table.Head class="s-num s-amt-head">عند التسليم (ج.م)</Table.Head>
							<Table.Head class="s-num">العمر</Table.Head>
							<Table.Head><span class="s-sr">فتح الشحنة</span></Table.Head>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each list.rows as r (r.id)}
							<Table.Row>
								<Table.Cell>
									<a class="s-code" href={resolve('/shipment/[code]', { code: r.code })}>
										{r.code}
									</a>
									<span class="s-code-sub">{r.courierName || 'غير مسند'}</span>
								</Table.Cell>
								<Table.Cell>
									<Badge variant="secondary" class="s-pill s-pill-{tonePill(r.tone)}">
										{r.statusLabel}
									</Badge>
								</Table.Cell>
								<Table.Cell class={['s-who', !r.courierName && 'none']}>
									{r.courierName || 'غير مسند'}
								</Table.Cell>
								<Table.Cell class="s-area">{r.areaName || '—'}</Table.Cell>
								<Table.Cell class="s-merchant">{r.merchantName || '—'}</Table.Cell>
								<Table.Cell class="s-amt">
									<span class="s-money-num" dir="ltr">{formatNumber(r.codAmount)}</span>
								</Table.Cell>
								<Table.Cell class="s-age" title={iso(ageLabel(r.ageMs))}>
									<span class="s-age-full">{iso(ageLabel(r.ageMs))}</span>
									<span class="s-age-short">{ageShort(r.ageMs)}</span>
								</Table.Cell>
								<Table.Cell class="s-open">
									<a
										class="s-open-link"
										href={resolve('/shipment/[code]', { code: r.code })}
										aria-label={`فتح الشحنة ${r.code}`}
									>
										<ChevronLeftIcon size={18} aria-hidden="true" />
									</a>
								</Table.Cell>
							</Table.Row>
						{:else}
							<Table.Row>
								<Table.Cell colspan={8} class="s-empty">
									لا توجد شحنات مطابقة{data.closed ? '' : ' بين المفتوحة'}.
									{#if !data.closed}
										<Button
											href={`${resolve('/admin/shipments')}${qs({ closed: true, page: 1 })}`}
											variant="outline"
										>
											أظهر المغلقة أيضًا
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
					? `عرض ${formatNumber(firstIndex)}–${formatNumber(lastIndex)} من ${formatNumber(list.total)} شحنة`
					: 'لا نتائج'}
			</span>
			{#if pages > 1}
				<nav class="s-pager" aria-label="صفحات الشحنات">
					<Button
						href={list.page > 1
							? `${resolve('/admin/shipments')}${qs({ page: list.page - 1 })}`
							: undefined}
						disabled={list.page <= 1}
						variant="outline"
					>
						<ChevronRightIcon aria-hidden="true" />السابق
					</Button>
					<span class="s-page-n">
						الصفحة {formatNumber(list.page)} من {formatNumber(pages)}
					</span>
					<Button
						href={list.page < pages
							? `${resolve('/admin/shipments')}${qs({ page: list.page + 1 })}`
							: undefined}
						disabled={list.page >= pages}
						variant="outline"
					>
						التالي<ChevronLeftIcon aria-hidden="true" />
					</Button>
				</nav>
			{/if}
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
	.s-sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	/* One toolbar: meta + view switch + primary action, then the filters. */
	.s-toolbar {
		/* Above the table wrap, or the saved-views panel paints underneath it. */
		position: relative;
		z-index: 30;
		flex: none;
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 12px 20px;
		border-bottom: 1px solid var(--line-1);
	}
	.s-row {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
	}
	.s-meta {
		margin: 0;
		font-size: var(--fs-meta);
		color: var(--tx-3);
	}
	.s-meta b {
		color: var(--tx-1);
		font-family: var(--f-mono);
	}
	.s-acts {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-inline-start: auto;
	}
	/* قائمة/كانبان is one segmented control, not two competing primaries. */
	.s-seg {
		display: inline-flex;
		height: 44px;
		padding: 3px;
		gap: 2px;
		border: 1px solid var(--line-2);
		border-radius: 12px;
		background: var(--bg-3);
	}
	.s-seg a {
		display: inline-flex;
		align-items: center;
		padding: 0 16px;
		border-radius: 9px;
		font-size: 15px;
		font-weight: 600;
		color: var(--tx-3);
		text-decoration: none;
		white-space: nowrap;
	}
	.s-seg a:hover {
		color: var(--tx-1);
	}
	.s-seg a.on {
		background: var(--bg-2);
		color: var(--tx-1);
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.12);
	}

	.s-search {
		display: flex;
		gap: 8px;
		flex: 1 1 340px;
		max-width: 520px;
	}
	:global(.s-search-input) {
		flex: 1;
		min-width: 0;
	}
	.s-branch {
		display: flex;
	}
	/* Same field family as every other control on the page. */
	.s-select {
		height: var(--field-h);
		max-width: 280px;
		padding-inline: var(--field-pad);
		border: 1px solid var(--input);
		border-radius: var(--field-radius);
		background: var(--card);
		color: var(--tx-1);
		font: inherit;
		font-size: 15px;
		font-weight: 600;
		cursor: pointer;
	}
	.s-select:focus-visible {
		border-color: var(--ring);
		box-shadow: 0 0 0 3px color-mix(in oklab, var(--ring) 50%, transparent);
		outline: none;
	}

	.s-saved {
		position: relative;
	}
	.s-saved-btn {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		height: 44px;
		padding: 0 16px;
		border: 1px solid var(--line-2);
		border-radius: 12px;
		background: var(--bg-2);
		color: var(--tx-1);
		font-size: 15px;
		font-weight: 600;
		cursor: pointer;
		font-family: inherit;
		white-space: nowrap;
	}
	.s-saved-btn:hover {
		background: var(--state-hover);
	}
	.s-saved-n {
		font-family: var(--f-mono);
		font-size: 13px;
		color: var(--tx-3);
	}
	.s-saved-panel {
		position: absolute;
		inset-inline-end: 0;
		top: calc(100% + 8px);
		z-index: 30;
		width: min(420px, calc(100vw - 24px));
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 14px;
		border: 1px solid var(--line-2);
		border-radius: 14px;
		background: var(--bg-2);
		box-shadow: var(--shadow-pop);
	}
	.s-saved-list {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		max-height: 168px;
		overflow-y: auto;
	}
	.s-view {
		display: inline-flex;
		align-items: center;
		border: 1px solid var(--line-2);
		border-radius: 999px;
		overflow: hidden;
	}
	.s-vlink {
		color: var(--tx-2);
		text-decoration: none;
		padding: 5px 10px;
		font-size: var(--fs-meta);
		max-width: 220px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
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
		padding: 4px 8px;
	}
	.s-vx:hover {
		color: var(--st-fail-tx);
	}
	.s-vnone {
		margin: 0;
		color: var(--tx-3);
		font-size: var(--fs-meta);
	}
	.s-vsave {
		display: flex;
		gap: 8px;
	}
	:global(.s-vsave-input) {
		flex: 1;
		min-width: 0;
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
	.s-card-age {
		font-size: 13px;
	}

	.s-tablewrap {
		flex: 1;
		min-height: 0;
		overflow: auto;
	}
	/* Fixed layout with named columns: cells truncate instead of the table
	   spreading into empty space. */
	:global(.s-table) {
		table-layout: fixed;
	}
	.s-col-id {
		width: 148px;
	}
	.s-col-status {
		width: 156px;
	}
	.s-col-who {
		width: auto;
	}
	.s-col-area {
		width: 168px;
	}
	.s-col-merchant {
		width: 196px;
	}
	.s-col-amt {
		width: 148px;
	}
	.s-col-age {
		width: 168px;
	}
	.s-col-open {
		width: 52px;
	}
	:global(.s-table thead th) {
		position: sticky;
		top: 0;
		z-index: 1;
		background: var(--bg-2);
		border-bottom: 1px solid var(--line-2);
		color: var(--tx-3);
	}
	:global(.s-table tbody tr) {
		border-bottom: 1px solid var(--line-1);
	}
	:global(.s-table tbody tr:nth-child(even)) {
		background: var(--zebra);
	}
	:global(.s-table tbody tr:hover) {
		background: var(--bg-3);
	}
	:global(.s-table td) {
		overflow: hidden;
		text-overflow: ellipsis;
		color: var(--tx-2);
	}
	.s-code {
		font-family: var(--f-mono);
		font-size: 13.5px;
		font-weight: 600;
		color: var(--tx-1);
		text-decoration: none;
		direction: ltr;
		unicode-bidi: isolate;
	}
	.s-code:hover {
		text-decoration: underline;
	}
	.s-code-sub,
	.s-age-short {
		display: none;
	}
	/* A real tinted pill per tone (the global .pill override strips the capsule). */
	:global(.s-pill) {
		height: 26px;
		padding: 0 10px;
		font-size: 13.5px;
	}
	:global(.s-pill-ok) {
		background: var(--ok-soft);
		color: var(--ok);
	}
	:global(.s-pill-info) {
		background: var(--info-soft);
		color: var(--info);
	}
	:global(.s-pill-warn) {
		background: var(--warn-soft);
		color: var(--warn);
	}
	:global(.s-pill-danger) {
		background: var(--danger-soft);
		color: var(--danger);
	}
	:global(.s-pill-neutral) {
		background: var(--neutral-soft);
		color: var(--neutral);
	}
	:global(.s-table td.s-who.none) {
		color: var(--tx-3);
	}
	:global(.s-table th.s-num),
	:global(.s-table td.s-amt),
	:global(.s-table td.s-age) {
		text-align: end;
	}
	.s-money-num {
		font-family: var(--f-mono);
		font-variant-numeric: tabular-nums;
		color: var(--tx-1);
		unicode-bidi: isolate;
	}
	:global(.s-table td.s-age) {
		color: var(--tx-1);
	}
	.s-open-link {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 36px;
		height: 36px;
		border-radius: 10px;
		color: var(--tx-3);
	}
	.s-open-link:hover {
		background: var(--state-hover);
		color: var(--tx-1);
	}
	:global(.s-table td.s-empty) {
		text-align: center;
		color: var(--tx-3);
		padding: 28px 12px;
		white-space: normal;
	}

	.s-foot {
		display: flex;
		align-items: center;
		gap: 16px;
		flex-wrap: wrap;
		padding: 10px 20px;
		border-top: 1px solid var(--line-1);
		font-size: 14px;
		color: var(--tx-3);
		flex: none;
	}
	.s-pager {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-inline-start: auto;
	}
	.s-page-n {
		white-space: nowrap;
	}

	@media (max-width: 900px) {
		.s-page {
			overflow: visible;
		}
		.s-toolbar {
			padding: 12px;
		}
		.s-search {
			flex-basis: 100%;
			max-width: none;
		}
		.s-branch {
			flex: 1;
		}
		.s-select {
			width: 100%;
			max-width: none;
		}
		.s-saved-panel {
			inset-inline: auto 0;
		}
		.s-foot {
			padding: 10px 12px;
		}
		.s-pager {
			margin-inline-start: 0;
		}
	}
	@media (max-width: 700px) {
		/* Code (+courier under it), status, age and the way in fit a phone; area,
		   merchant, amount and the courier column are the widest here. */
		.s-col-area,
		.s-col-merchant,
		.s-col-amt,
		.s-col-who,
		:global(.s-table .s-area),
		:global(.s-table .s-merchant),
		:global(.s-table .s-who),
		:global(.s-table .s-amt-head),
		:global(.s-table td.s-amt),
		.s-age-full {
			display: none;
		}
		.s-code-sub {
			display: block;
			font-size: 13px;
			color: var(--tx-3);
			overflow: hidden;
			text-overflow: ellipsis;
		}
		.s-age-short {
			display: inline;
		}
		.s-branch {
			flex-basis: 100%;
		}
		.s-col-id {
			width: 118px;
		}
		.s-col-status {
			width: 128px;
		}
		.s-col-age {
			width: auto;
		}
		.s-col-open {
			width: 40px;
		}
		:global(.s-table th),
		:global(.s-table td) {
			padding-inline: 8px;
		}
		.s-acts {
			margin-inline-start: 0;
			width: 100%;
			justify-content: space-between;
		}
	}
</style>
