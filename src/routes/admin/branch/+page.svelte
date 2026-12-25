<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { enhance, type SubmitFunction } from '$app/forms';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import { Dialog, Select, ToggleGroup } from 'bits-ui';
	import { toast } from 'svelte-sonner';
	import {
		createTable,
		createSortedRowModel,
		FlexRender,
		rowSortingFeature,
		sortFn_alphanumeric,
		sortFn_basic,
		sortFn_text,
		tableFeatures,
		type ColumnDef,
		type SortingState
	} from '@tanstack/svelte-table';
	import ArrowDownIcon from '@lucide/svelte/icons/arrow-down';
	import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
	import SearchIcon from '@lucide/svelte/icons/search';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import AppShell from '#lib/features/shell/AppShell.svelte';
	import type { ShipmentStatus } from '#lib/status.ts';
	import { formatNumber, formatTime, formatWindow } from '#lib/format.ts';
	import { countTo } from '#lib/motion.ts';

	type FormState = { error?: string; ok?: boolean; message?: string } | null;
	let { data, form }: Omit<PageProps, 'form'> & { form: FormState } = $props();

	const board = $derived(data.board);
	const branch = $derived(board?.branch ?? null);
	const couriers = $derived(board?.couriers ?? []);
	const pickups = $derived(data.pickups ?? []);
	const merchants = $derived(data.merchants ?? []);

	const INSIDE = ['picked_up', 'at_branch', 'arrived_branch'];
	const RETURNED = ['failed_delivery', 'returned_to_branch', 'out_for_return', 'returned'];

	type Kind = 'wait' | 'move' | 'done' | 'fail';
	function kindOf(status: string): Kind {
		if (status === 'delivered') return 'done';
		if (RETURNED.includes(status) || status === 'cancelled') return 'fail';
		if (['out_for_delivery', 'in_transit', ...INSIDE].includes(status)) return 'move';
		return 'wait';
	}

	type Row = {
		id: string;
		code: string;
		status: ShipmentStatus;
		kind: Kind;
		label: string;
		merchant: string;
		area: string;
		cod: number;
		nextStep: string;
		ageMin: number;
	};

	const rows = $derived<Row[]>(
		(board?.table ?? []).map((r) => ({
			id: r.id,
			code: r.code,
			status: r.status,
			kind: kindOf(r.status),
			label: r.statusLabel,
			merchant: r.merchantName,
			area: r.areaName,
			cod: r.codAmount,
			nextStep: r.nextStep,
			ageMin: Math.max(0, Math.floor(((board?.now ?? Date.now()) - r.createdAt) / 60000))
		}))
	);

	// read once on mount: the URL drives these, and a later navigation must not clobber a local pick
	function initialDay(): 'today' | 'yesterday' {
		return data.day === 'yesterday' ? 'yesterday' : 'today';
	}
	function initialTab(): 'all' | 'inside' | 'returned' {
		return data.tab === 'inside' ? 'inside' : data.tab === 'returned' ? 'returned' : 'all';
	}
	let day = $state(initialDay());
	let tab = $state(initialTab());
	let q = $state('');

	const counts = $derived({
		all: rows.length,
		inside: rows.filter((r) => INSIDE.includes(r.status)).length,
		returned: rows.filter((r) => RETURNED.includes(r.status)).length
	});

	const shown = $derived(
		rows.filter((r) => {
			if (tab === 'inside' && !INSIDE.includes(r.status)) return false;
			if (tab === 'returned' && !RETURNED.includes(r.status)) return false;
			const term = q.trim().toLowerCase();
			if (!term) return true;
			return [r.code, r.merchant, r.area, r.nextStep, r.label]
				.join(' ')
				.toLowerCase()
				.includes(term);
		})
	);

	const custodyTotal = $derived(couriers.reduce((s, c) => s + c.custody, 0));
	// the panel beside this number lists this branch's couriers, so the number counts them
	const withCouriersOwn = $derived(couriers.reduce((s, c) => s + c.shipmentsOut, 0));
	const withCouriersOther = $derived(
		Math.max(0, (board?.kpis.withCouriers ?? 0) - withCouriersOwn)
	);

	const kpis = $derived([
		{ k: 'نقدية الصندوق (ج.م)', v: board?.kpis.cash ?? 0, alert: false },
		{ k: 'داخل الفرع', v: board?.kpis.insideBranch ?? 0, alert: false },
		{
			k:
				withCouriersOther > 0
					? `مع المناديب (و${withCouriersOther} مع مناديب خارج الفرع)`
					: 'مع المناديب',
			v: withCouriersOwn,
			alert: false
		},
		{ k: 'بانتظار الاستلام من التاجر', v: board?.kpis.awaitingPickup ?? 0, alert: false },
		{ k: 'مرتجعة', v: counts.returned, alert: counts.returned > 0 },
		{ k: 'عهدة مع المناديب (ج.م)', v: custodyTotal, alert: false }
	]);

	const features = tableFeatures({
		rowSortingFeature,
		sortedRowModel: createSortedRowModel(),
		sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic, text: sortFn_text }
	});
	let sorting = $state<SortingState>([{ id: 'ageMin', desc: true }]);
	const columns: ColumnDef<typeof features, Row>[] = [
		{ accessorKey: 'code', header: 'رقم الشحنة' },
		{ accessorKey: 'label', header: 'الحالة' },
		{ accessorKey: 'merchant', header: 'التاجر' },
		{ accessorKey: 'area', header: 'المنطقة' },
		{ accessorKey: 'cod', header: 'تحصيل' },
		{ accessorKey: 'ageMin', header: 'العمر' },
		{ accessorKey: 'nextStep', header: 'الخطوة التالية' },
		{ id: 'act', header: 'فتح', enableSorting: false }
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

	const END = new Set(['cod', 'ageMin']);
	const money = (n: number) => (n > 0 ? n.toLocaleString('en-US') : '—');
	function age(m: number) {
		const h = Math.floor(m / 60);
		return `${h < 10 ? '0' : ''}${h}:${('0' + (m % 60)).slice(-2)}`;
	}

	/* ---------------------------------------------------------------- */
	/* navigation                                                       */
	/* ---------------------------------------------------------------- */
	function go(params: { branch?: string; day?: string; tab?: string }) {
		const next = new URLSearchParams({
			branch: params.branch ?? data.branchId ?? '',
			day: params.day ?? day,
			tab: params.tab ?? tab
		});
		// plain href on purpose: full navigation, no resolve() needed here
		void goto(`${resolve('/admin/branch')}?${next.toString()}`);
	}
	function pickBranch(id: string) {
		if (!id || id === data.branchId) return;
		go({ branch: id });
	}
	function pickDay(v: string) {
		if (!v || v === day) return;
		day = v === 'yesterday' ? 'yesterday' : 'today';
		go({ day });
	}

	const branchItems = $derived(
		data.branches.map((b) => ({ value: b.id, label: `${b.city} · ${b.name}` }))
	);
	const branchLabel = $derived(
		branchItems.find((b) => b.value === data.branchId)?.label ?? branch?.name ?? 'الفرع'
	);

	/* ---------------------------------------------------------------- */
	/* actions                                                          */
	/* ---------------------------------------------------------------- */
	let busy = $state(false);

	// One intent key per handover dialog: a lost response + retry replays the same
	// entry instead of posting the custody twice. Regenerated when the dialog opens.
	let handoverKey = '';
	const afterHandover: SubmitFunction = ({ formData }) => {
		if (!handoverKey) handoverKey = crypto.randomUUID();
		formData.set('idempotencyKey', handoverKey);
		busy = true;
		return async ({ result, update }) => {
			busy = false;
			if (result.type === 'failure') toast.error(result.data?.error ?? 'تعذر تسجيل التسليم');
			else if (result.type === 'success') {
				toast.success(result.data?.message ?? 'تم تسجيل تسليم العهدة');
				handoverOpen = false;
				handoverKey = '';
			}
			await update();
		};
	};
	const afterPickup: SubmitFunction = () => {
		busy = true;
		return async ({ result, update }) => {
			busy = false;
			if (result.type === 'failure') toast.error(result.data?.error ?? 'تعذر تنفيذ العملية');
			else if (result.type === 'success') {
				toast.success(result.data?.message ?? 'تم تحديث طلب الاستلام');
				pickupOpen = false;
			}
			await update();
		};
	};

	let handoverOpen = $state(false);
	let handoverCourierId = $state('');
	let handoverAmount = $state<number | null>(null);
	let pickupOpen = $state(false);
	let pickupMerchantId = $state('');
	let pickupStart = $state('');
	let pickupEnd = $state('');

	const handoverCourier = $derived(couriers.find((c) => c.id === handoverCourierId) ?? null);
	const handoverItems = $derived(
		couriers.map((c) => ({ value: c.id, label: `${c.name} · ${c.code} · ${money(c.custody)} ج.م` }))
	);
	const merchantItems = $derived(merchants.map((m) => ({ value: m.id, label: m.name })));

	function cairoInput(ms: number): string {
		const parts = new Intl.DateTimeFormat('en-GB', {
			timeZone: 'Africa/Cairo',
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			hourCycle: 'h23'
		}).formatToParts(new Date(ms));
		const g = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
		return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}`;
	}

	function openHandover(courierId?: string) {
		const pick = courierId ?? couriers.find((c) => c.custody > 0)?.id ?? couriers[0]?.id ?? '';
		handoverCourierId = pick;
		handoverAmount = null;
		handoverKey = '';
		handoverOpen = true;
	}

	function openPickup() {
		const now = board?.now ?? Date.now();
		const nextHour = now + (60 - (new Date(now).getUTCMinutes() % 60)) * 60_000;
		pickupMerchantId = merchants[0]?.id ?? '';
		pickupStart = cairoInput(nextHour);
		pickupEnd = cairoInput(nextHour + 2 * 3_600_000);
		pickupOpen = true;
	}

	const COURIER_LABEL: Record<string, string> = {
		available: 'متاح',
		busy: 'مشغول',
		offline: 'غير متصل'
	};
	const PICKUP_LABEL: Record<string, string> = {
		pending: 'بانتظار التأكيد',
		confirmed: 'مؤكد',
		completed: 'تم الاستلام',
		cancelled: 'ملغي'
	};
	const PICKUP_KIND: Record<string, Kind> = {
		pending: 'wait',
		confirmed: 'move',
		completed: 'done',
		cancelled: 'fail'
	};
</script>

<AppShell title="لوحة الفرع" crumb="الشبكة · الفروع" active="branch">
	<div class="b-page">
		<div class="b-head">
			<h2>{branch?.name ?? 'لوحة الفرع'}</h2>
			<span class="b-st b-{day === 'today' ? 'move' : 'wait'}">
				<i aria-hidden="true"></i>مطابقة الصندوق: {day === 'today' ? 'اليوم' : 'أمس'}
			</span>
			<span class="b-sub">
				{branch?.city ?? ''} · {branch?.code ?? ''} · مسؤول الفرع {board?.managerName ?? '—'} · {formatNumber(
					couriers.length
				)} مناديب
			</span>
			<div class="b-acts">
				<ToggleGroup.Root
					type="single"
					value={day}
					class="b-chips"
					aria-label="يوم مطابقة الصندوق: اليوم أو أمس"
					onValueChange={pickDay}
				>
					<ToggleGroup.Item value="today" class="b-chip">اليوم</ToggleGroup.Item>
					<ToggleGroup.Item value="yesterday" class="b-chip">أمس</ToggleGroup.Item>
				</ToggleGroup.Root>

				<Select.Root
					type="single"
					value={data.branchId ?? ''}
					onValueChange={pickBranch}
					items={branchItems}
				>
					<Select.Trigger class="b-select" aria-label="الفرع">
						<span>{branchLabel}</span>
						<ChevronDownIcon size={16} aria-hidden="true" />
					</Select.Trigger>
					<Select.Portal>
						<Select.Content class="b-menu" sideOffset={2}>
							<Select.Viewport>
								{#each branchItems as b (b.value)}
									<Select.Item value={b.value} label={b.label} class="b-mi">
										{b.label}
									</Select.Item>
								{/each}
							</Select.Viewport>
						</Select.Content>
					</Select.Portal>
				</Select.Root>

				<Button
					type="button"
					onclick={openPickup}
					disabled={merchants.length === 0}
					variant="outline"
				>
					استلام من تاجر
				</Button>
				<Button
					type="button"
					onclick={() => openHandover()}
					variant="default"
					disabled={couriers.length === 0}
				>
					تسليم عهدة
				</Button>
			</div>
		</div>

		{#if form?.error}
			<div class="b-alert" role="alert">{form.error}</div>
		{/if}

		{#if rows.length >= 300}
			<div class="banner warn" role="status" style="margin:0 20px 12px">
				أحدث 300 شحنة فقط؛ العدادات من هذه الصفوف.
			</div>
		{/if}

		<section class="b-kpis" aria-label="مؤشرات الفرع">
			{#each kpis as k (k.k)}
				<div class="b-kpi" class:alert={k.alert}>
					<span class="b-k">{k.k}</span>
					<span class="b-v" use:countTo={k.v}>{k.v.toLocaleString('en-US')}</span>
				</div>
			{/each}
		</section>

		<div class="b-cols">
			<section class="b-main" aria-label="شحنات الفرع">
				<div class="b-filters">
					<ToggleGroup.Root
						type="single"
						bind:value={tab}
						class="b-chips"
						aria-label="تصفية الشحنات"
						onValueChange={(v) => {
							if (!v) tab = 'all';
						}}
					>
						<ToggleGroup.Item value="all" class="b-chip">
							الكل<span class="b-c">{counts.all}</span>
						</ToggleGroup.Item>
						<ToggleGroup.Item value="inside" class="b-chip">
							داخل الفرع<span class="b-c">{counts.inside}</span>
						</ToggleGroup.Item>
						<ToggleGroup.Item value="returned" class="b-chip b-warn">
							مرتجعة<span class="b-c">{counts.returned}</span>
						</ToggleGroup.Item>
					</ToggleGroup.Root>

					<label class="b-search">
						<SearchIcon
							size={16}
							aria-hidden="true"
							class="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2"
						/>
						<span class="b-sr">تصفية شحنات الفرع</span>
						<Input
							bind:value={q}
							placeholder="رقم، تاجر، منطقة، خطوة…"
							autocomplete="off"
							class="ps-10"
						/>
					</label>
					<div class="b-count">عرض <b>{shown.length}</b> من {rows.length}</div>
				</div>

				<div class="b-scroll">
					<Table.Root>
						<colgroup>
							<col style="width: 126px" />
							<col style="width: 128px" />
							<col />
							<col style="width: 116px" />
							<col style="width: 92px" />
							<col style="width: 64px" />
							<col style="width: 176px" />
							<col style="width: 62px" />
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
							{#each table.getRowModel().rows as row (row.id)}
								{@const r = row.original}
								<Table.Row>
									<Table.Cell class="b-id">
										<a href={resolve('/shipment/[code]', { code: r.code })}>{r.code}</a>
									</Table.Cell>
									<Table.Cell>
										<span class="b-st b-{r.kind}"><i aria-hidden="true"></i>{r.label}</span>
									</Table.Cell>
									<Table.Cell class="b-merch">{r.merchant || '—'}</Table.Cell>
									<Table.Cell class="b-area">{r.area || '—'}</Table.Cell>
									<Table.Cell class="b-amt"><bdi>{money(r.cod)}</bdi></Table.Cell>
									<Table.Cell class={['b-age', r.ageMin >= 24 * 60 && 'hot']}>
										<bdi>{age(r.ageMin)}</bdi>
									</Table.Cell>
									<Table.Cell class="b-next">{r.nextStep}</Table.Cell>
									<Table.Cell class="b-act">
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
								<Table.Row class="b-empty">
									<Table.Cell colspan={8}>لا توجد شحنات مطابقة.</Table.Cell>
								</Table.Row>
							{/each}
						</Table.Body>
					</Table.Root>
				</div>
			</section>

			<aside class="b-side">
				<section class="b-block" aria-label="المناديب في الفرع">
					<div class="b-h2">
						<span>المناديب في الفرع</span>
						<span class="b-n">{formatNumber(couriers.length)}</span>
					</div>
					{#each couriers as c (c.id)}
						<div class="b-cr">
							<div class="b-cr-t">
								<span class="b-cr-n">{c.name}</span>
								<span
									class="b-st b-{c.status === 'available'
										? 'move'
										: c.status === 'busy'
											? 'wait'
											: 'off'}"
								>
									<i aria-hidden="true"></i>{COURIER_LABEL[c.status] ?? c.status}
								</span>
							</div>
							<div class="b-cr-b">
								<span class="b-mono b-cr-code">{c.code}</span>
								<span class="b-cr-m">{formatNumber(c.shipmentsOut)} شحنة في يده</span>
								<span class="b-cr-amt" class:zero={c.custody <= 0}>
									<bdi>{money(c.custody)}</bdi><span class="b-cur">ج.م</span>
								</span>
								<Button
									type="button"
									disabled={c.custody <= 0 || busy}
									onclick={() => openHandover(c.id)}
									variant="outline"
									size="sm"
								>
									تسليم
								</Button>
							</div>
						</div>
					{:else}
						<p class="b-none">لا يوجد مناديب مربوطون بهذا الفرع.</p>
					{/each}
				</section>

				<section class="b-block" aria-label="مطابقة الصندوق">
					<div class="b-h2">
						<span>مطابقة الصندوق</span>
						<span class="b-n b-mono">{formatTime(board?.reconcile.computedAt ?? Date.now())}</span>
					</div>
					<dl class="b-kv">
						<div>
							<dt>رصيد دفتري قبل اليوم</dt>
							<dd><bdi>{money(board?.reconcile.opening ?? 0)}</bdi></dd>
						</div>
						<div>
							<dt>وارد للصندوق اليوم (كل المدين)</dt>
							<dd><bdi>{money(board?.reconcile.inflow ?? 0)}</bdi></dd>
						</div>
						<div>
							<dt>صادر من الصندوق اليوم (كل الدائن)</dt>
							<dd><bdi>{money(board?.reconcile.outflow ?? 0)}</bdi></dd>
						</div>
						<div class="b-kv-sum">
							<dt>الرصيد الدفتري نهاية اليوم المعروض</dt>
							<dd><bdi>{money(board?.reconcile.ledgerAtDayEnd ?? 0)}</bdi></dd>
						</div>
						<div class="b-kv-sum">
							<dt>الرصيد الدفتري الآن (كل القيود)</dt>
							<dd><bdi>{money(board?.kpis.cash ?? 0)}</bdi></dd>
						</div>
					</dl>
					<p class="b-note">من دفتر القيود فقط — لا جرد نقدي فعلي.</p>
				</section>

				<section class="b-block" aria-label="طلبات الاستلام من التجار">
					<div class="b-h2">
						<span>طلبات الاستلام من التجار</span>
						<span class="b-n">{formatNumber(pickups.length)}</span>
					</div>
					{#each pickups as p (p.id)}
						<div class="b-pk">
							<div class="b-pk-t">
								<span class="b-pk-m">{p.merchantName}</span>
								<span class="b-st b-{PICKUP_KIND[p.status] ?? 'wait'}">
									<i aria-hidden="true"></i>{PICKUP_LABEL[p.status] ?? p.status}
								</span>
							</div>
							<div class="b-pk-meta">
								{p.area} · {formatNumber(p.shipmentCount)} شحنة · {formatWindow(
									p.windowStart,
									p.windowEnd,
									board?.now ?? Date.now()
								)}
							</div>
							<div class="b-pk-acts">
								{#if p.status === 'pending'}
									<form method="POST" action="?/pickupConfirm" use:enhance={afterPickup}>
										<input type="hidden" name="id" value={p.id} />
										<Button type="submit" disabled={busy} variant="outline" size="sm">تأكيد</Button>
									</form>
									<form method="POST" action="?/pickupCancel" use:enhance={afterPickup}>
										<input type="hidden" name="id" value={p.id} />
										<Button
											type="submit"
											disabled={busy}
											variant="outline"
											size="sm"
											class="b-quiet"
										>
											إلغاء
										</Button>
									</form>
								{:else if p.status === 'confirmed'}
									<form method="POST" action="?/pickupComplete" use:enhance={afterPickup}>
										<input type="hidden" name="id" value={p.id} />
										<Button type="submit" disabled={busy} variant="default" size="sm">
											تم الاستلام
										</Button>
									</form>
								{/if}
							</div>
						</div>
					{:else}
						<p class="b-none">لا توجد طلبات استلام لهذا الفرع.</p>
					{/each}
					<Button type="button" onclick={openPickup} variant="outline" size="sm" class="b-wide">
						+ طلب استلام
					</Button>
				</section>
			</aside>
		</div>
	</div>
</AppShell>

<Dialog.Root bind:open={handoverOpen}>
	<Dialog.Portal>
		<Dialog.Overlay class="b-scrim" />
		<Dialog.Content class="b-dlg" aria-describedby={undefined}>
			<Dialog.Title class="b-dlg-h">تسليم عهدة من مندوب</Dialog.Title>
			<form method="POST" action="?/handover" use:enhance={afterHandover}>
				<div class="b-dlg-b">
					<label class="b-lb" for="ho-courier">المندوب</label>
					<Select.Root
						type="single"
						value={handoverCourierId}
						onValueChange={(v) => (handoverCourierId = v)}
						items={handoverItems}
					>
						<Select.Trigger id="ho-courier" class="b-select b-select-full" aria-label="المندوب">
							<span>
								{handoverItems.find((c) => c.value === handoverCourierId)?.label ?? 'اختر'}
							</span>
							<ChevronDownIcon size={16} aria-hidden="true" />
						</Select.Trigger>
						<Select.Portal>
							<Select.Content class="b-menu" sideOffset={2}>
								<Select.Viewport>
									{#each handoverItems as c (c.value)}
										<Select.Item value={c.value} label={c.label} class="b-mi">
											{c.label}
										</Select.Item>
									{/each}
								</Select.Viewport>
							</Select.Content>
						</Select.Portal>
					</Select.Root>
					<input type="hidden" name="courierId" value={handoverCourierId} />

					<label class="b-lb" for="ho-amount">المبلغ المستلم (ج.م)</label>
					<Input
						id="ho-amount"
						class="b-in"
						name="amount"
						type="number"
						min={1}
						step={1}
						inputmode="numeric"
						required
						bind:value={handoverAmount}
						placeholder="0"
					/>
					<p class="b-note">
						العهدة الحالية: <span class="b-mono">{money(handoverCourier?.custody ?? 0)}</span> ج.م. يسجل
						القيد في صندوق الفرع ويخفض عهدة المندوب.
					</p>
				</div>
				<div class="b-dlg-f">
					<Button type="button" onclick={() => (handoverOpen = false)} variant="outline">
						إلغاء
					</Button>
					<Button type="submit" disabled={busy} variant="default">تأكيد التسليم</Button>
				</div>
			</form>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>

<Dialog.Root bind:open={pickupOpen}>
	<Dialog.Portal>
		<Dialog.Overlay class="b-scrim" />
		<Dialog.Content class="b-dlg" aria-describedby={undefined}>
			<Dialog.Title class="b-dlg-h">طلب استلام من تاجر</Dialog.Title>
			<form method="POST" action="?/pickupCreate" use:enhance={afterPickup}>
				<div class="b-dlg-b">
					<label class="b-lb" for="pk-merchant">التاجر</label>
					<Select.Root
						type="single"
						value={pickupMerchantId}
						onValueChange={(v) => (pickupMerchantId = v)}
						items={merchantItems}
					>
						<Select.Trigger id="pk-merchant" class="b-select b-select-full" aria-label="التاجر">
							<span>
								{merchantItems.find((m) => m.value === pickupMerchantId)?.label ?? 'اختر'}
							</span>
							<ChevronDownIcon size={16} aria-hidden="true" />
						</Select.Trigger>
						<Select.Portal>
							<Select.Content class="b-menu" sideOffset={2}>
								<Select.Viewport>
									{#each merchantItems as m (m.value)}
										<Select.Item value={m.value} label={m.label} class="b-mi">
											{m.label}
										</Select.Item>
									{/each}
								</Select.Viewport>
							</Select.Content>
						</Select.Portal>
					</Select.Root>
					<input type="hidden" name="merchantId" value={pickupMerchantId} />

					<div class="b-dlg-grid">
						<div>
							<label class="b-lb" for="pk-area">منطقة الاستلام</label>
							<Input id="pk-area" class="b-in" name="area" required placeholder="مدينة نصر" />
						</div>
						<div>
							<label class="b-lb" for="pk-count">عدد الشحنات</label>
							<Input
								id="pk-count"
								class="b-in"
								name="shipmentCount"
								type="number"
								min={1}
								max={5000}
								value="1"
								required
							/>
						</div>
						<div>
							<label class="b-lb" for="pk-from">من</label>
							<Input
								id="pk-from"
								class="b-in"
								name="windowStart"
								type="datetime-local"
								required
								bind:value={pickupStart}
							/>
						</div>
						<div>
							<label class="b-lb" for="pk-to">إلى</label>
							<Input
								id="pk-to"
								class="b-in"
								name="windowEnd"
								type="datetime-local"
								required
								bind:value={pickupEnd}
							/>
						</div>
					</div>
					<label class="b-lb" for="pk-note">ملاحظة</label>
					<Input id="pk-note" class="b-in" name="note" placeholder="اختياري" />
					<p class="b-note">الوقت بتوقيت القاهرة.</p>
				</div>
				<div class="b-dlg-f">
					<Button type="button" onclick={() => (pickupOpen = false)} variant="outline">
						إلغاء
					</Button>
					<Button type="submit" disabled={busy} variant="default">حفظ الطلب</Button>
				</div>
			</form>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>

<style>
	.b-page {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}
	.b-head {
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 14px 20px 12px;
		border-bottom: 1px solid var(--line-1);
		flex: none;
	}
	.b-head h2 {
		font-size: var(--fs-h1);
		font-weight: 500;
		margin: 0;
	}
	.b-sub {
		font-size: var(--fs-meta);
		color: var(--tx-3);
	}
	.b-acts {
		margin-inline-start: auto;
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.b-alert {
		padding: 8px 20px;
		border-bottom: 1px solid var(--line-2);
		color: var(--st-fail-tx);
		background: var(--danger-soft);
		font-size: var(--fs-meta);
	}

	.b-kpis {
		display: grid;
		grid-template-columns: repeat(6, 1fr);
		border-bottom: 1px solid var(--line-2);
		flex: none;
	}
	.b-kpi {
		padding: 12px 18px 11px;
		border-inline-start: 1px solid var(--line-1);
	}
	.b-kpi:first-child {
		border-inline-start: 0;
	}
	.b-k {
		display: block;
		font-size: var(--fs-label);
		color: var(--tx-3);
		margin-bottom: 6px;
		line-height: 1.35;
		min-height: 26px;
	}
	.b-v {
		display: block;
		font-family: var(--f-mono);
		font-weight: 500;
		font-size: var(--fs-kpi);
		line-height: 1;
		direction: ltr;
		text-align: end;
	}
	.b-kpi.alert .b-v {
		color: var(--brand-accent);
	}

	.b-cols {
		flex: 1;
		min-height: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr) 352px;
		overflow: hidden;
	}
	.b-main {
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		border-inline-end: 1px solid var(--line-2);
	}
	.b-filters {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 0 20px;
		height: 44px;
		border-bottom: 1px solid var(--line-1);
		flex: none;
	}
	.b-count {
		margin-inline-start: auto;
		font-size: 13px;
		color: var(--tx-3);
	}
	.b-count b {
		font-family: var(--f-mono);
		font-weight: 500;
		color: var(--tx-2);
	}
	.b-scroll {
		flex: 1;
		min-height: 0;
		overflow: auto;
	}

	:global(.b-chips) {
		display: flex;
		gap: 2px;
	}
	:global(.b-chip) {
		font: inherit;
		font-size: var(--fs-meta);
		color: var(--tx-2);
		padding: 5px 10px;
		border: 1px solid transparent;
		background: none;
		cursor: pointer;
		transition:
			color var(--dur-2) var(--ease-out),
			background var(--dur-2) var(--ease-out);
	}
	:global(.b-chip:hover) {
		color: var(--tx-1);
		background: var(--state-hover);
	}
	:global(.b-chip[data-state='on']) {
		color: var(--tx-1);
		border-color: var(--line-3);
		background: var(--bg-3);
	}
	:global(.b-chip.b-warn) {
		color: var(--brand-accent);
	}
	:global(.b-chip .b-c) {
		font-family: var(--f-mono);
		font-size: 13px;
		color: var(--tx-3);
		margin-inline-start: 4px;
	}
	:global(.b-select) {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		font: inherit;
		font-size: 15px;
		height: var(--field-h);
		padding-inline: var(--field-pad);
		border-radius: var(--field-radius);
		background: var(--card);
		border: 1px solid var(--input);
		color: var(--tx-1);
		cursor: pointer;
	}
	:global(.b-select:hover) {
		border-color: var(--line-3);
	}
	:global(.b-select:focus-visible) {
		border-color: var(--ring);
		box-shadow: 0 0 0 3px color-mix(in oklab, var(--ring) 50%, transparent);
		outline: none;
	}
	:global(.b-select-full) {
		width: 100%;
		justify-content: space-between;
	}
	:global(.b-menu) {
		z-index: 90;
		min-width: 200px;
		background: var(--bg-2);
		border: 1px solid var(--line-3);
		box-shadow: var(--shadow-pop);
		padding: 3px 0;
		font-size: 13px;
		color: var(--tx-1);
	}
	:global(.b-mi) {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 6px 10px;
		cursor: pointer;
		outline: none;
	}
	:global(.b-mi[data-highlighted]) {
		background: var(--bg-3);
		color: var(--tx-1);
	}
	:global(.b-mi[data-disabled]) {
		color: var(--state-disabled);
		cursor: not-allowed;
	}
	/* layout only: the Input owns the border/radius/ring, icon sits inside */
	:global(.b-search) {
		position: relative;
		display: block;
		color: var(--tx-3);
		min-width: 240px;
	}
	:global(.b-sr) {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	:global(.b-btn) {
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
		transition:
			color var(--dur-2) var(--ease-out),
			border-color var(--dur-2) var(--ease-out),
			background var(--dur-2) var(--ease-out);
	}
	:global(.b-btn:hover:not(:disabled)) {
		color: var(--tx-1);
		border-color: var(--line-3);
	}
	:global(.b-btn:disabled) {
		color: var(--state-disabled);
		cursor: not-allowed;
	}
	:global(.b-btn.b-a) {
		color: var(--brand-accent);
		border-color: var(--brand-accent);
	}
	:global(.b-btn.b-sm) {
		font-size: 13px;
		padding: 4px 8px;
	}
	:global(.b-btn.b-quiet) {
		color: var(--tx-3);
		border-color: transparent;
	}
	:global(.b-btn.b-wide) {
		width: calc(100% - 28px);
		margin: 10px 14px;
	}

	.b-table {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
	}
	thead th {
		position: sticky;
		top: 0;
		z-index: 1;
		height: 30px;
		padding: 0;
		background: var(--bg-2);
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
		height: 30px;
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
		padding: 0 var(--pad);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		font-size: var(--fs-body);
	}
	.b-id a {
		font-family: var(--f-mono);
		font-weight: var(--mono-weight);
		font-size: 13px;
		color: var(--tx-2);
		text-decoration: none;
		direction: ltr;
		unicode-bidi: isolate;
	}
	.b-id a:hover {
		color: var(--tx-1);
		text-decoration: underline;
	}
	.b-merch {
		color: var(--tx-1);
	}
	.b-area,
	.b-next {
		color: var(--tx-2);
	}
	.b-amt,
	.b-age {
		font-family: var(--f-mono);
		font-weight: var(--mono-weight);
		text-align: end;
	}
	.b-amt {
		font-size: 13px;
	}
	.b-age {
		font-size: 13px;
		color: var(--tx-2);
	}
	.b-age.hot {
		color: var(--brand-accent);
	}
	.b-act {
		text-align: end;
		overflow: visible;
	}
	.b-empty td {
		padding: 22px var(--pad);
		color: var(--tx-3);
		text-align: center;
	}

	.b-st {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		font-size: 13px;
		color: var(--tx-2);
	}
	.b-st i {
		width: 8px;
		height: 8px;
		display: block;
		flex: none;
	}
	.b-wait i {
		border: 1px solid var(--tx-2);
	}
	.b-move {
		color: var(--st-move-tx);
	}
	.b-move i {
		background: var(--st-move);
	}
	.b-done i {
		border: 1px solid var(--st-ok);
		border-radius: 50%;
		box-shadow:
			inset 0 0 0 2px var(--bg),
			inset 0 0 0 4px var(--st-ok);
	}
	.b-fail {
		color: var(--st-fail-tx);
	}
	.b-fail i {
		background: var(--st-fail);
		clip-path: polygon(
			45% 0,
			55% 0,
			55% 45%,
			100% 45%,
			100% 55%,
			55% 55%,
			55% 100%,
			45% 100%,
			45% 55%,
			0 55%,
			0 45%,
			45% 45%
		);
	}
	.b-off {
		color: var(--tx-3);
	}
	.b-off i {
		border: 1px solid var(--line-3);
		border-radius: 50%;
	}

	.b-side {
		min-height: 0;
		overflow: auto;
	}
	.b-block {
		border-bottom: 1px solid var(--line-2);
	}
	.b-h2 {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		height: 32px;
		padding: 0 14px;
		background: var(--bg-2);
		border-bottom: 1px solid var(--line-1);
		font-size: var(--fs-label);
		color: var(--tx-2);
	}
	.b-n {
		font-family: var(--f-mono);
		font-size: 13px;
		color: var(--tx-3);
	}
	.b-mono {
		font-family: var(--f-mono);
		font-weight: var(--mono-weight);
		direction: ltr;
		unicode-bidi: isolate;
	}
	.b-cr {
		padding: 8px 14px;
		border-bottom: 1px solid var(--line-1);
	}
	.b-cr:last-child {
		border-bottom: 0;
	}
	.b-cr-t {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
	}
	.b-cr-n {
		font-size: var(--fs-body);
		color: var(--tx-1);
	}
	.b-cr-b {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 4px;
		font-size: 13px;
		color: var(--tx-3);
	}
	.b-cr-code {
		font-size: 13px;
		color: var(--tx-3);
	}
	.b-cr-amt {
		margin-inline-start: auto;
		font-family: var(--f-mono);
		font-size: 13px;
		color: var(--tx-1);
	}
	.b-cr-amt.zero {
		color: var(--tx-3);
	}
	.b-cur {
		font-family: var(--f-ar);
		font-size: 13.5px;
		color: var(--tx-3);
		margin-inline-start: 3px;
	}
	.b-kv {
		margin: 0;
	}
	.b-kv > div {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 7px 14px;
		border-bottom: 1px solid var(--line-1);
		font-size: var(--fs-meta);
	}
	.b-kv > div:last-child {
		border-bottom: 0;
	}
	.b-kv dt {
		color: var(--tx-3);
	}
	.b-kv dd {
		margin: 0;
		font-family: var(--f-mono);
		font-weight: var(--mono-weight);
		font-size: 13px;
		color: var(--tx-1);
	}
	.b-kv-sum dt {
		color: var(--tx-1);
	}
	.b-kv-sum dd {
		color: var(--brand-accent);
	}
	.b-note {
		margin: 0;
		padding: 8px 14px;
		font-size: 13px;
		line-height: 1.55;
		color: var(--tx-3);
		border-top: 1px solid var(--line-1);
	}
	.b-pk {
		padding: 8px 14px;
		border-bottom: 1px solid var(--line-1);
	}
	.b-pk-t {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
	}
	.b-pk-m {
		font-size: var(--fs-body);
		color: var(--tx-1);
	}
	.b-pk-meta {
		margin-top: 3px;
		font-size: 13px;
		color: var(--tx-3);
	}
	.b-pk-acts {
		display: flex;
		gap: 6px;
		margin-top: 6px;
	}
	.b-pk-acts form {
		margin: 0;
	}
	.b-none {
		margin: 0;
		padding: 14px;
		font-size: var(--fs-meta);
		color: var(--tx-3);
	}

	:global(.b-scrim) {
		position: fixed;
		inset: 0;
		background: var(--scrim);
		z-index: 80;
	}
	:global(.b-dlg) {
		position: fixed;
		top: 50%;
		left: 50%;
		transform: translate(-50%, -50%);
		z-index: 81;
		width: min(430px, calc(100vw - 28px));
		background: var(--bg-2);
		border: 1px solid var(--line-3);
		box-shadow: var(--shadow-pop);
	}
	:global(.b-dlg-h) {
		margin: 0;
		padding: 11px 14px;
		border-bottom: 1px solid var(--line-2);
		font-size: var(--fs-title);
		font-weight: 500;
		color: var(--tx-1);
	}
	:global(.b-dlg-b) {
		padding: 12px 14px 14px;
		display: flex;
		flex-direction: column;
	}
	:global(.b-dlg-f) {
		display: flex;
		justify-content: flex-end;
		gap: 6px;
		padding: 10px 14px;
		border-top: 1px solid var(--line-2);
	}
	:global(.b-dlg-grid) {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: 0 10px;
	}
	:global(.b-dlg) {
		max-height: calc(100dvh - 28px);
		overflow-y: auto;
	}
	:global(.b-in) {
		min-width: 0;
	}
	:global(.b-lb) {
		display: block;
		margin: 10px 0 4px;
		font-size: 13px;
		color: var(--tx-3);
	}
	:global(.b-dlg-b > .b-lb:first-child) {
		margin-top: 0;
	}
	:global(.b-in) {
		width: 100%;
		height: 30px;
		padding: 0 8px;
		background: var(--bg);
		border: 1px solid var(--line-2);
		color: var(--tx-1);
		font: inherit;
		font-size: 13px;
		outline: none;
	}
	:global(.b-in:focus) {
		border-color: var(--brand-accent);
	}

	@media (max-width: 1180px) {
		.b-kpis {
			grid-template-columns: repeat(3, 1fr);
		}
		.b-kpi:nth-child(4) {
			border-inline-start: 0;
		}
		.b-cols {
			grid-template-columns: minmax(0, 1fr) 320px;
		}
	}
	@media (max-width: 820px) {
		.b-page {
			flex: none;
			overflow: visible;
		}
		.b-head {
			flex-wrap: wrap;
			gap: 6px 10px;
			padding: 11px 12px 10px;
		}
		.b-sub {
			order: 3;
			width: 100%;
		}
		.b-acts {
			order: 4;
			width: 100%;
			margin-inline-start: 0;
			flex-wrap: wrap;
		}
		.b-kpis {
			grid-template-columns: repeat(2, 1fr);
		}
		.b-kpi {
			padding: 10px 12px;
		}
		.b-kpi:nth-child(odd) {
			border-inline-start: 0;
		}
		.b-v {
			font-size: 17px;
		}
		.b-k {
			min-height: 0;
		}
		.b-cols {
			display: block;
			overflow: visible;
		}
		.b-main {
			border-inline-end: 0;
		}
		.b-filters {
			height: auto;
			flex-wrap: wrap;
			padding: 8px 12px;
			gap: 8px;
		}
		:global(.b-search) {
			flex: 1 0 100%;
			min-width: 0;
		}
		.b-count {
			margin-inline-start: 0;
		}
		.b-scroll,
		.b-side {
			overflow: visible;
		}
		/* the rail becomes a bottom dock here, so the last block needs room above it */
		.b-side {
			padding-bottom: calc(64px + env(safe-area-inset-bottom, 0px));
		}
		.b-table,
		.b-table tbody {
			display: block;
		}
		.b-table thead,
		.b-table colgroup {
			display: none;
		}
		.b-table tbody tr {
			display: grid;
			grid-template-columns: 1fr 1fr;
			gap: 6px 10px;
			height: auto;
			padding: 10px 12px;
			border-bottom: 1px solid var(--line-2);
		}
		.b-table td {
			padding: 0;
			white-space: normal;
		}
		.b-merch,
		.b-next,
		.b-act {
			grid-column: 1 / -1;
		}
		.b-amt,
		.b-age {
			text-align: start;
		}
		.b-amt::before {
			content: 'تحصيل ';
			color: var(--tx-3);
			font-family: var(--f-ar);
			font-size: 13px;
		}
		.b-act {
			text-align: start;
			margin-top: 4px;
		}
	}
</style>
