<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import { DropdownMenu, Select, ToggleGroup } from 'bits-ui';
	import { toast } from 'svelte-sonner';
	import { ESCALATION_REASONS } from '#lib/domain/escalation.ts';
	import {
		createTable,
		createSortedRowModel,
		FlexRender,
		rowSortingFeature,
		sortFn_alphanumeric,
		sortFn_basic,
		sortFn_text,
		tableFeatures,
		renderSnippet,
		type ColumnDef,
		type SortingState
	} from '@tanstack/svelte-table';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import ArrowDownIcon from '@lucide/svelte/icons/arrow-down';
	import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
	import SearchIcon from '@lucide/svelte/icons/search';
	import AppShell from '#lib/components/AppShell.svelte';
	import {
		allowedTransitions,
		statusLabel,
		type ShipmentStatus
	} from '#lib/domain/state-machine.ts';
	import { formatNumber } from '#lib/format.ts';
	import ShipmentDetail from '#lib/components/console/ShipmentDetail.svelte';
	import type { ShipmentDetailData } from '#lib/components/console/shipment-detail-payload.ts';
	import { countTo, enter, press } from '#lib/motion.ts';

	let { data }: PageProps = $props();

	type Row = {
		id: string;
		code: string;
		status: ShipmentStatus;
		stage: string;
		late: boolean;
		unassigned: boolean;
		failed: boolean;
		courierId: string | null;
		courier: string;
		area: string;
		merchant: string;
		cod: number;
		ageMin: number;
		escalated: boolean;
		escalationReason: string;
	};
	const LATE_AFTER_MIN = 24 * 60;
	/** At the branch and not on a courier: this is the row that needs assigning. */
	const READY_AT_BRANCH: ShipmentStatus[] = ['at_branch', 'arrived_branch', 'returned_to_branch'];
	const FAILED: ShipmentStatus[] = ['failed_delivery', 'returned_to_branch'];
	const MOVING: ShipmentStatus[] = ['in_transit', 'out_for_delivery', 'out_for_return'];

	const rows = $derived<Row[]>(
		data.board.columns.flatMap((c) =>
			c.cards.map((k) => {
				const ageMin = Math.floor(k.ageMs / 60000);
				return {
					id: k.id,
					code: k.code,
					status: k.status,
					// the stage word is the state machine's own word, never replaced
					stage: statusLabel(k.status),
					// lateness and assignment are markers beside the stage, not substitutes for it
					late: ageMin >= LATE_AFTER_MIN,
					unassigned: !k.courierId && READY_AT_BRANCH.includes(k.status),
					failed: FAILED.includes(k.status),
					courierId: k.courierId,
					courier: k.courierName,
					area: k.areaName,
					merchant: k.merchantName,
					cod: k.codAmount,
					escalated: k.escalated,
					escalationReason: k.escalationReason,
					ageMin
				};
			})
		)
	);

	let filter = $state('all');
	let q = $state('');
	const counts = $derived({
		all: rows.length,
		unassigned: rows.filter((r) => r.unassigned).length,
		late: rows.filter((r) => r.late).length,
		failed: rows.filter((r) => r.failed).length,
		moving: rows.filter((r) => MOVING.includes(r.status)).length,
		escalated: rows.filter((r) => r.escalated).length
	});
	const cod = $derived(rows.reduce((s, r) => s + r.cod, 0));
	const shown = $derived(
		rows.filter(
			(r) =>
				(filter === 'all' ||
					(filter === 'moving' && MOVING.includes(r.status)) ||
					(filter === 'unassigned' && r.unassigned) ||
					(filter === 'late' && r.late) ||
					(filter === 'escalated' && r.escalated) ||
					(filter === 'failed' && r.failed)) &&
				(!q.trim() ||
					[r.code, r.area, r.merchant, r.courier]
						.join(' ')
						.toLowerCase()
						.includes(q.trim().toLowerCase()))
		)
	);

	const kpis = $derived([
		{ k: 'شحنات مفتوحة', v: counts.all, alert: false },
		{ k: 'في الفرع بلا مندوب', v: counts.unassigned, alert: counts.unassigned > 0 },
		{ k: 'قيد النقل', v: counts.moving, alert: false },
		// every open shipment past 24 hours, whatever its stage: the label says what it counts
		{ k: 'عمرها أكثر من 24 ساعة', v: counts.late, alert: counts.late > 0 },
		{ k: 'تعذر التسليم', v: counts.failed, alert: counts.failed > 0 },
		{ k: 'تحصيل معلق عند التسليم (ج.م)', v: cod, alert: false }
	]);

	/** Who can take the next shipment: room first, then full, then off duty. */
	const features = tableFeatures({
		rowSortingFeature,
		sortedRowModel: createSortedRowModel(),
		sortFns: {
			alphanumeric: sortFn_alphanumeric,
			basic: sortFn_basic,
			text: sortFn_text,
			// An escalated row sits above its column until the flag is cleared, whatever its age:
			// the lift is the point of the flag, so it is the first thing the sort looks at.
			escalatedFirst: (
				a: { original: { escalated: boolean; ageMin: number } },
				b: { original: { escalated: boolean; ageMin: number } }
				// written for the ascending direction: this column sorts descending (oldest first) and
				// the table negates the comparator for that, so both terms are the other way round
			) =>
				Number(a.original.escalated) - Number(b.original.escalated) ||
				a.original.ageMin - b.original.ageMin
		}
	});
	let sorting = $state<SortingState>([{ id: 'ageMin', desc: true }]);
	const columns: ColumnDef<typeof features, Row>[] = [
		{ accessorKey: 'code', header: 'رقم الشحنة' },
		{ accessorKey: 'kind', header: 'الحالة' },
		{ accessorKey: 'courier', header: 'المندوب' },
		{ accessorKey: 'area', header: 'المنطقة' },
		{ accessorKey: 'merchant', header: 'التاجر' },
		{ accessorKey: 'cod', header: 'عند التسليم' },
		{ accessorKey: 'ageMin', header: 'العمر', sortFn: 'escalatedFirst' },
		{ id: 'act', header: 'الإجراء', enableSorting: false }
	];
	const table = createTable({
		features,
		columns,
		get data() {
			return shown;
		},
		state: {
			get sorting() {
				return sorting;
			}
		},
		onSortingChange: (u) => {
			sorting = typeof u === 'function' ? u(sorting) : u;
		}
	});
	void renderSnippet;

	const END = new Set(['cod', 'ageMin']);

	function age(m: number) {
		const h = Math.floor(m / 60);
		return `${h < 10 ? '0' : ''}${h}:${('0' + (m % 60)).slice(-2)}`;
	}
	function money(n: number) {
		return n > 0 ? n.toLocaleString('en-US') : '—';
	}

	let busy = $state(false);
	let tForm: HTMLFormElement | undefined = $state();
	let tShipment = $state('');
	let tTo = $state('');
	let tCourier = $state('');
	let tReason = $state('');
	let eForm: HTMLFormElement | undefined = $state();
	let eShipment = $state('');
	let eReason = $state('');
	let eNote = $state('');
	let eAction = $state<'escalate' | 'clearEscalation'>('escalate');

	/** Escalating is not a stage change, so it does not go through the transition form. */
	async function submitEscalation(id: string, reason: string) {
		eAction = 'escalate';
		eShipment = id;
		eReason = reason;
		eNote = '';
		await tick();
		eForm?.requestSubmit();
	}

	async function submitClearEscalation(id: string) {
		eAction = 'clearEscalation';
		eShipment = id;
		eReason = '';
		eNote = '';
		await tick();
		eForm?.requestSubmit();
	}

	const onEscalationResult = () => {
		busy = true;
		return async ({
			result,
			update
		}: {
			result: { type: string; data?: { error?: string } };
			update: () => Promise<void>;
		}) => {
			busy = false;
			if (result.type === 'failure') toast.error(result.data?.error ?? 'تعذر تنفيذ العملية');
			else if (result.type === 'success') toast.success('تم تحديث التصعيد');
			await update();
		};
	};

	async function submitTransition(id: string, to: string, courierId = '', reason = '') {
		tShipment = id;
		tTo = to;
		tCourier = courierId;
		tReason = reason;
		await tick();
		tForm?.requestSubmit();
	}

	const onResult = () => {
		busy = true;
		return async ({
			result,
			update
		}: {
			result: { type: string; data?: { error?: string; assigned?: number } };
			update: () => Promise<void>;
		}) => {
			busy = false;
			if (result.type === 'failure') toast.error(result.data?.error ?? 'تعذر تنفيذ العملية');
			else if (result.type === 'success')
				toast.success(
					result.data?.assigned
						? `تم توزيع ${formatNumber(result.data.assigned)} شحنة على المناديب`
						: 'تم تحديث حالة الشحنة'
				);
			await update();
		};
	};

	function nextForFail(s: ShipmentStatus) {
		return allowedTransitions(s).includes('out_for_delivery')
			? 'out_for_delivery'
			: allowedTransitions(s)[0];
	}

	const branchItems = $derived([
		{ value: '', label: 'كل الفروع' },
		...data.board.branches.map((b) => ({ value: b.id, label: `${b.city} · ${b.name}` }))
	]);
	/** The detail opens in place; a narrow viewport keeps the anchor and gets the page. */
	let picked = $state<ShipmentDetailData | null>(null);
	let pickCode = $state('');
	let pickForm: HTMLFormElement | undefined = $state();

	const onPick = () => {
		return ({ result }: { result: { type: string; data?: unknown } }) => {
			if (result.type === 'success' && result.data) picked = result.data as ShipmentDetailData;
			else toast.error('تعذر فتح الشحنة.');
		};
	};

	async function openDetail(ev: MouseEvent, code: string) {
		if (typeof window === 'undefined' || window.innerWidth <= 820) return;
		ev.preventDefault();
		pickCode = code;
		await tick();
		pickForm?.requestSubmit();
	}

	/** Esc closes the detail or clears the search; nothing else claims a key yet. */
	function onKey(e: KeyboardEvent) {
		if (e.key !== 'Escape') return;
		if (picked) {
			picked = null;
			return;
		}
		if (q) q = '';
	}

	function pickBranch(v: string) {
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		void goto(v ? `${resolve('/admin/dispatch')}?branch=${v}` : resolve('/admin/dispatch'));
	}
</script>

<svelte:window on:keydown={onKey} />

<AppShell title="لوحة التوزيع" crumb="التشغيل · التوزيع" active="dispatch">
	{#if picked}
		<div class="d-page d-detail">
			<ShipmentDetail data={picked} onBack={() => (picked = null)} />
		</div>
	{:else}
		<div class="d-page">
			<div class="d-head">
				<h2>لوحة التوزيع</h2>
				<span class="d-sub">
					{data.board.branchName} · {formatNumber(data.board.pendingCount)} شحنة مفتوحة، الأقدم أولا
				</span>
				<div class="d-acts">
					<form method="POST" action="?/auto" use:enhance={onResult}>
						<Button type="submit" disabled={busy} variant="default">وزع آليا</Button>
					</form>
					<Button href={resolve('/admin/search')} variant="outline">كل الشحنات</Button>
				</div>
			</div>

			{#if rows.length >= 500}
				<div class="banner warn" role="status">
					أحدث 500 شحنة مفتوحة فقط؛ العدادات من هذه الصفوف.
				</div>
			{/if}

			<form method="POST" action="?/detail" use:enhance={onPick} bind:this={pickForm} hidden>
				<input type="hidden" name="code" value={pickCode} />
			</form>

			<section class="d-kpis" aria-label="مؤشرات اللوحة">
				{#each kpis as k (k.k)}
					<div class="d-kpi" class:alert={k.alert}>
						<span class="d-k">{k.k}</span>
						<span class="d-v" use:countTo={k.v}>{k.v.toLocaleString('en-US')}</span>
					</div>
				{/each}
			</section>

			<section class="d-filters">
				<ToggleGroup.Root
					type="single"
					bind:value={filter}
					class="d-chips"
					aria-label="تصفية الحالة"
					onValueChange={(v) => {
						if (!v) filter = 'all';
					}}
				>
					{#each [['all', 'الكل'], ['escalated', 'مُصعّدة'], ['unassigned', 'بلا مندوب'], ['moving', 'قيد النقل'], ['late', 'متأخرة'], ['failed', 'تعذر التسليم']] as [key, label] (key)}
						<ToggleGroup.Item
							value={key}
							class={`d-chip ${key === 'late' ? 'warn' : ''} ${key === 'escalated' ? 'alert' : ''}`}
						>
							{label}
							<span class="d-c">{counts[key as keyof typeof counts]}</span>
						</ToggleGroup.Item>
					{/each}
				</ToggleGroup.Root>

				<Select.Root
					type="single"
					value={data.board.branchId ?? ''}
					onValueChange={pickBranch}
					items={branchItems}
				>
					<Select.Trigger class="d-select" aria-label="الفرع">
						<span>{branchItems.find((b) => b.value === (data.board.branchId ?? ''))?.label}</span>
						<ChevronDownIcon size={12} aria-hidden="true" />
					</Select.Trigger>
					<Select.Portal>
						<Select.Content class="d-menu" sideOffset={2}>
							<Select.Viewport>
								{#each branchItems as b (b.value)}
									<Select.Item value={b.value} label={b.label} class="d-mi">{b.label}</Select.Item>
								{/each}
							</Select.Viewport>
						</Select.Content>
					</Select.Portal>
				</Select.Root>

				<label class="d-search">
					<SearchIcon size={12} aria-hidden="true" />
					<span class="d-sr">بحث في الجدول</span>
					<Input bind:value={q} placeholder="رقم، منطقة، تاجر، مندوب…" autocomplete="off" />
				</label>
				<div class="d-count">عرض <b>{shown.length}</b> من {rows.length}</div>
			</section>

			<form
				method="POST"
				action={eAction === 'escalate' ? '?/escalate' : '?/clearEscalation'}
				use:enhance={onEscalationResult}
				bind:this={eForm}
				hidden
			>
				<input type="hidden" name="shipmentId" value={eShipment} />
				<input type="hidden" name="reason" value={eReason} />
				<input type="hidden" name="note" value={eNote} />
			</form>

			<form method="POST" action="?/transition" use:enhance={onResult} bind:this={tForm} hidden>
				<input type="hidden" name="shipmentId" value={tShipment} />
				<input type="hidden" name="to" value={tTo} />
				<input type="hidden" name="courierId" value={tCourier} />
				<input type="hidden" name="failureReason" value={tReason} />
			</form>

			<section class="d-board" aria-label="الشحنات المفتوحة">
				<div class="d-scroll">
					<Table.Root>
						<colgroup>
							<col style="width: 118px" />
							<col style="width: 165px" />
							<col style="width: 118px" />
							<col style="width: 92px" />
							<col />
							<col style="width: 88px" />
							<col style="width: 70px" />
							<col style="width: 245px" />
						</colgroup>
						<Table.Header>
							{#each table.getHeaderGroups() as hg (hg.id)}
								<Table.Row>
									{#each hg.headers as h (h.id)}
										{@const sorted = h.column.getIsSorted()}
										<Table.Head
											class={[END.has(h.column.id) && 'e']}
											aria-sort={sorted === 'asc'
												? 'ascending'
												: sorted === 'desc'
													? 'descending'
													: 'none'}
										>
											{#if h.column.getCanSort()}
												<button
													type="button"
													class:sorted={!!sorted}
													onclick={h.column.getToggleSortingHandler()}
												>
													<FlexRender header={h} />
													{#if sorted === 'asc'}<ArrowUpIcon
															size={10}
															aria-hidden="true"
														/>{:else if sorted === 'desc'}<ArrowDownIcon
															size={10}
															aria-hidden="true"
														/>{/if}
												</button>
											{:else}
												<span><FlexRender header={h} /></span>
											{/if}
										</Table.Head>
									{/each}
								</Table.Row>
							{/each}
						</Table.Header>
						<Table.Body>
							{#each table.getRowModel().rows as row, i (row.id)}
								{@const r = row.original}
								<Table.Row>
									<Table.Cell class="d-id">
										<a
											href={resolve('/shipment/[code]', { code: r.code })}
											onclick={(ev) => openDetail(ev, r.code)}
										>
											{r.code}
										</a>
									</Table.Cell>
									<Table.Cell title={r.escalated ? `مُصعّدة: ${r.escalationReason}` : undefined}>
										{#if r.escalated}
											<span class="d-flag alert">مُصعّدة</span>
										{/if}
										<span class="d-stage">{r.stage}</span>
										{#if r.unassigned}
											<span class="d-flag">بلا مندوب</span>
										{/if}
									</Table.Cell>
									<Table.Cell class={['d-who', !r.courier && 'none']}>
										{r.courier || '— غير مسند'}
									</Table.Cell>
									<Table.Cell class="d-area">{r.area || '—'}</Table.Cell>
									<Table.Cell class="d-merch">{r.merchant || '—'}</Table.Cell>
									<Table.Cell class="d-amt"><bdi>{money(r.cod)}</bdi></Table.Cell>
									<Table.Cell class={['d-age', r.late && 'hot']}>
										<bdi>{age(r.ageMin)}</bdi>
									</Table.Cell>
									<Table.Cell class="d-act">
										{#if r.escalated}
											<Button
												type="button"
												disabled={busy}
												onclick={() => submitClearEscalation(r.id)}
												variant="outline"
												size="sm"
											>
												رفع التصعيد
											</Button>
										{:else}
											<DropdownMenu.Root>
												<DropdownMenu.Trigger class="d-btn d-sm" disabled={busy}>
													تصعيد
												</DropdownMenu.Trigger>
												<DropdownMenu.Portal>
													<DropdownMenu.Content class="d-menu" sideOffset={2} align="start">
														<DropdownMenu.Group>
															<DropdownMenu.GroupHeading class="d-mh">
																سبب التصعيد لمدير الفرع
															</DropdownMenu.GroupHeading>
															{#each ESCALATION_REASONS as reason (reason.key)}
																<DropdownMenu.Item
																	class="d-mi"
																	onSelect={() => submitEscalation(r.id, reason.key)}
																>
																	<span>{reason.label}</span>
																</DropdownMenu.Item>
															{/each}
														</DropdownMenu.Group>
													</DropdownMenu.Content>
												</DropdownMenu.Portal>
											</DropdownMenu.Root>
										{/if}
										{#if r.unassigned}
											<DropdownMenu.Root>
												<DropdownMenu.Trigger class="d-btn d-sm d-a" disabled={busy}>
													تعيين
												</DropdownMenu.Trigger>
												<DropdownMenu.Portal>
													<DropdownMenu.Content class="d-menu" sideOffset={2} align="start">
														<DropdownMenu.Group>
															<DropdownMenu.GroupHeading class="d-mh">
																اختر المندوب
															</DropdownMenu.GroupHeading>
															{#each data.board.couriers.filter((c) => c.status !== 'offline') as c (c.id)}
																<DropdownMenu.Item
																	class="d-mi"
																	disabled={c.load >= c.capacity}
																	onSelect={() => submitTransition(r.id, 'out_for_delivery', c.id)}
																>
																	<span>{c.name}</span>
																	<span class="d-mm"><bdi>{c.load}/{c.capacity}</bdi></span>
																</DropdownMenu.Item>
															{/each}
														</DropdownMenu.Group>
													</DropdownMenu.Content>
												</DropdownMenu.Portal>
											</DropdownMenu.Root>
										{:else if r.failed}
											<Button
												type="button"
												disabled={busy}
												onclick={() => submitTransition(r.id, nextForFail(r.status))}
												variant="outline"
												size="sm"
												class="d-f"
											>
												{nextForFail(r.status) === 'out_for_delivery'
													? 'إعادة المحاولة'
													: statusLabel(nextForFail(r.status))}
											</Button>
										{:else}
											<Button
												href={resolve('/shipment/[code]', { code: r.code })}
												variant="outline"
												size="sm"
											>
												تتبع
											</Button>
										{/if}
										<Button
											href={resolve('/shipment/[code]', { code: r.code })}
											variant="outline"
											size="sm"
										>
											تفاصيل
										</Button>
									</Table.Cell>
								</Table.Row>
							{:else}
								<Table.Row class="d-empty">
									<Table.Cell colspan={8}>لا توجد شحنات مطابقة.</Table.Cell>
								</Table.Row>
							{/each}
						</Table.Body>
					</Table.Root>
				</div>
			</section>

			<div class="d-bar" aria-label="حالة اللوحة واختصاراتها">
				<span>عرض {formatNumber(shown.length)} من {formatNumber(rows.length)}</span>
				<span class="d-sep">·</span>
				<span>{data.board.branchName}</span>
				<span class="d-keys">
					<kbd>Esc</kbd> إغلاق
					<kbd>Ctrl K</kbd> بحث
				</span>
			</div>
		</div>
	{/if}
</AppShell>

<style>
	.d-detail {
		flex: 1;
		min-height: 0;
		display: flex;
	}
	.d-page {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}
	.d-head {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 12px 16px;
		padding: 22px 28px 14px;
		flex: none;
	}
	.d-head h2 {
		font-size: var(--fs-h1);
		font-weight: 700;
		margin: 0;
	}
	.d-sub {
		font-size: var(--fs-meta);
		color: var(--tx-3);
	}
	.d-acts {
		margin-inline-start: auto;
		display: flex;
		gap: 6px;
	}
	.d-acts form {
		margin: 0;
	}
	:global(.d-btn) {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font: inherit;
		font-size: var(--fs-meta);
		min-height: 40px;
		padding: 7px 15px;
		border: 1px solid var(--line-2);
		border-radius: 11px;
		background: var(--bg-2);
		color: var(--tx-1);
		font-weight: 600;
		white-space: nowrap;
		text-decoration: none;
		cursor: pointer;
		transition:
			color var(--dur-2) var(--ease-out),
			border-color var(--dur-2) var(--ease-out),
			background var(--dur-2) var(--ease-out);
	}
	:global(.d-btn:hover:not(:disabled)) {
		color: var(--tx-1);
		border-color: var(--line-3);
	}
	:global(.d-btn:disabled) {
		color: var(--state-disabled);
		cursor: not-allowed;
	}
	:global(.d-btn.d-a) {
		color: var(--on-primary-solid);
		border-color: var(--primary-solid);
		background: var(--primary-solid);
	}
	:global(.d-btn.d-f) {
		color: var(--st-fail-tx);
		border-color: var(--st-fail);
	}
	:global(.d-btn.d-sm) {
		font-size: 13px;
		padding: 5px 9px;
	}

	.d-kpis {
		display: grid;
		grid-template-columns: repeat(6, 1fr);
		gap: 12px;
		padding: 4px 28px 16px;
		flex: none;
	}
	.d-kpi {
		padding: 14px 16px;
		background: var(--bg-2);
		border: 1px solid var(--line-1);
		border-radius: 14px;
		box-shadow: var(--shadow-card);
		min-width: 0;
	}
	.d-kpi:first-child {
		border-inline-start: 0;
	}
	.d-k {
		display: block;
		font-size: var(--fs-label);
		color: var(--tx-3);
		margin-bottom: 6px;
		line-height: 1.35;
		min-height: 26px;
	}
	.d-v {
		display: block;
		font-family: var(--f-mono);
		font-weight: 500;
		font-size: clamp(20px, 1.9vw, 27px);
		line-height: 1;
		direction: ltr;
		text-align: end;
	}
	.d-kpi.alert .d-v {
		color: var(--accent);
	}

	/* who can take the next shipment, and what cash each courier is holding */

	.d-filters {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 10px 12px;
		padding: 12px 28px;
		border-bottom: 1px solid var(--line-1);
		flex: none;
	}
	:global(.d-chips) {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
	}
	:global(.d-chip) {
		font: inherit;
		font-size: var(--fs-meta);
		color: var(--tx-2);
		min-height: 38px;
		padding: 6px 13px;
		border: 1px solid var(--line-1);
		border-radius: 999px;
		background: var(--bg-2);
		font-weight: 600;
		background: none;
		cursor: pointer;
		transition:
			color var(--dur-2) var(--ease-out),
			background var(--dur-2) var(--ease-out);
	}
	:global(.d-chip:hover) {
		color: var(--tx-1);
		background: var(--state-hover);
	}
	:global(.d-chip[data-state='on']) {
		color: var(--tx-1);
		border-color: var(--line-3);
		background: var(--bg-3);
	}
	:global(.d-chip.warn),
	:global(.d-chip.alert) {
		color: var(--accent);
	}
	:global(.d-chip .d-c) {
		font-family: var(--f-mono);
		font-size: 13px;
		color: var(--tx-3);
		margin-inline-start: 4px;
	}
	:global(.d-select) {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		font: inherit;
		font-size: 13px;
		min-height: 40px;
		padding: 0 12px;
		border-radius: 11px;
		background: var(--bg-2);
		border: 1px solid var(--line-2);
		color: var(--tx-2);
		cursor: pointer;
	}
	:global(.d-select:hover) {
		border-color: var(--line-3);
	}
	:global(.d-menu) {
		z-index: 70;
		min-width: 180px;
		background: var(--bg-2);
		border: 1px solid var(--line-3);
		box-shadow: var(--shadow-pop);
		padding: 3px 0;
		font-size: 13px;
		color: var(--tx-1);
	}
	:global(.d-mi) {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 14px;
		padding: 7px 12px;
		cursor: pointer;
		color: var(--tx-2);
	}
	:global(.d-mi[data-highlighted]) {
		background: var(--bg-3);
		color: var(--tx-1);
		box-shadow: inset -2px 0 0 var(--accent);
	}
	:global(.d-mi[data-disabled]) {
		color: var(--tx-3);
		cursor: not-allowed;
	}
	:global(.d-mh) {
		font-size: 13.5px;
		color: var(--tx-3);
		padding: 6px 12px 3px;
	}
	:global(.d-mm) {
		font-family: var(--f-mono);
		font-size: 13px;
		color: var(--tx-3);
	}
	.d-search {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 42px;
		padding: 0 13px;
		min-width: 165px;
		border-radius: 11px;
		border: 1px solid var(--line-2);
		background: var(--bg-2);
		color: var(--tx-3);
	}
	.d-search:focus-within {
		border-color: var(--accent);
	}
	.d-search input {
		flex: 1;
		min-width: 0;
		background: none;
		border: 0;
		outline: none;
		font: inherit;
		font-size: 13px;
		color: var(--tx-1);
	}
	.d-count {
		margin-inline-start: auto;
		font-size: var(--fs-label);
		color: var(--tx-3);
	}
	.d-count b {
		font-family: var(--f-mono);
		font-weight: 500;
		font-size: var(--fs-meta);
		color: var(--tx-2);
	}
	.d-sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
	}

	.d-board {
		margin: 16px 28px 20px;
		background: var(--bg-2);
		border: 1px solid var(--line-1);
		border-radius: 16px;
		box-shadow: var(--shadow-card);
		overflow: hidden;
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.d-scroll {
		flex: 1;
		min-height: 0;
		overflow: auto;
	}
	.d-table {
		width: 100%;
		min-width: 940px;
		border-collapse: collapse;
		table-layout: fixed;
	}
	thead th {
		position: sticky;
		top: 0;
		z-index: 1;
		height: 46px;
		padding: 0;
		background: var(--bg-3);
		border-bottom: 1px solid var(--line-2);
		font-weight: var(--label-weight);
		font-size: var(--fs-label);
		color: var(--tx-2);
		text-align: start;
	}
	thead th > button,
	thead th > span {
		display: flex;
		align-items: center;
		gap: 5px;
		width: 100%;
		height: 46px;
		padding: 0 var(--pad);
		font: inherit;
		color: inherit;
		background: none;
		border: 0;
		text-align: start;
	}
	thead th > button {
		cursor: pointer;
	}
	thead th > button:hover,
	thead th > button.sorted {
		color: var(--tx-1);
	}
	thead th.e > button,
	thead th.e > span {
		justify-content: flex-end;
	}
	tbody tr {
		height: var(--rh);
		border-bottom: 1px solid var(--line-1);
		position: relative;
		transition: background var(--dur-1) var(--ease-out);
	}
	tbody tr:nth-child(even) {
		background: var(--zebra);
	}
	tbody tr:hover {
		background: var(--bg-3);
	}
	tbody tr:focus-within {
		background: var(--bg-sel);
	}
	td {
		padding: 9px 10px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		font-size: var(--fs-body);
	}
	.d-id a {
		font-family: var(--f-mono);
		font-weight: var(--mono-weight);
		font-size: 13px;
		color: var(--tx-2);
		text-decoration: none;
		direction: ltr;
		unicode-bidi: isolate;
	}
	.d-id a:hover {
		color: var(--tx-1);
		text-decoration: underline;
	}
	.d-who {
		color: var(--tx-1);
	}
	.d-who.none {
		color: var(--tx-3);
	}
	.d-area,
	.d-merch {
		color: var(--tx-2);
	}
	.d-amt,
	.d-age {
		font-family: var(--f-mono);
		font-weight: var(--mono-weight);
		text-align: end;
	}
	.d-amt {
		font-size: 13px;
	}
	.d-age {
		font-size: 13px;
		color: var(--tx-2);
	}
	.d-age.hot {
		color: var(--accent);
	}
	.d-act {
		overflow: visible;
	}
	.d-act :global(.d-btn) {
		margin-inline-end: 6px;
	}
	.d-act {
		text-align: end;
	}
	.d-empty td {
		text-align: center;
		color: var(--tx-3);
		padding: 40px;
	}

	/* status: the stage word first, markers beside it, never in place of it */
	.d-stage {
		font-size: 13px;
	}
	.d-flag {
		display: inline-block;
		margin-inline-start: 6px;
		padding: 0 5px;
		font-size: 13px;
		line-height: 1.6;
		color: var(--tx-2);
		border: 1px solid var(--line-2);
		white-space: nowrap;
	}
	.d-flag.alert {
		color: var(--accent);
		border-color: var(--accent);
	}
	@media (max-width: 1100px) {
		.d-kpis {
			grid-template-columns: repeat(3, 1fr);
		}
	}
	@media (max-width: 820px) {
		.d-head {
			flex-wrap: wrap;
			gap: 5px 10px;
			padding: 16px 14px 10px;
		}
		.d-sub {
			order: 3;
			width: 100%;
		}
		.d-acts {
			order: 4;
			width: 100%;
			margin-inline-start: 0;
		}
		.d-kpis {
			grid-template-columns: repeat(2, 1fr);
			padding: 2px 14px 12px;
			gap: 10px;
		}
		.d-board {
			margin: 12px 14px 16px;
		}
		.d-table {
			min-width: 0;
		}
		.d-kpi {
			padding: 10px 12px;
		}
		.d-kpi:nth-child(odd) {
			border-inline-start: 0;
		}
		.d-v {
			font-size: 21px;
		}
		.d-k {
			min-height: 0;
		}
		.d-filters {
			height: auto;
			flex-wrap: wrap;
			padding: 8px 12px;
			gap: 8px;
		}
		.d-search {
			flex: 1 0 100%;
		}
		.d-count {
			margin-inline-start: 0;
		}
		.d-table,
		.d-table tbody {
			display: block;
		}
		.d-table thead,
		.d-table colgroup {
			display: none;
		}
		.d-table tbody tr {
			display: grid;
			grid-template-columns: 1fr 1fr;
			gap: 6px 10px;
			height: auto;
			padding: 10px 12px;
			border-bottom: 1px solid var(--line-2);
		}
		.d-table td {
			padding: 0;
			white-space: normal;
		}
		.d-merch,
		.d-act {
			grid-column: 1 / -1;
		}
		.d-amt,
		.d-age {
			text-align: start;
		}
		.d-amt::before {
			content: 'عند التسليم ';
			color: var(--tx-3);
			font-family: var(--f-ar);
			font-size: 13px;
		}
		.d-act {
			text-align: start;
			margin-top: 4px;
		}
	}

	/* the loaded set and the keys that work, along the bottom like the reference */
	.d-bar {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 0 20px;
		height: 30px;
		border-top: 1px solid var(--line-1);
		font-size: var(--fs-label);
		color: var(--tx-3);
		flex: none;
	}
	.d-keys {
		margin-inline-start: auto;
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.d-keys kbd {
		font-family: var(--f-mono);
		font-size: 13px;
		padding: 1px 5px;
		border: 1px solid var(--line-2);
		color: var(--tx-2);
	}
</style>
