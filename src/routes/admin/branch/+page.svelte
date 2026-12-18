<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import AppShell from '#lib/components/AppShell.svelte';
	import { formatNumber, formatTime, formatWindow } from '#lib/format.ts';
	import { tonePill } from '#lib/status.ts';

	type FormState = { error?: string; ok?: boolean; message?: string } | null;
	let { data, form }: Omit<PageProps, 'form'> & { form: FormState } = $props();
	const f = $derived(form);

	const board = $derived(data.board);
	const day = $derived(data.day);
	const tab = $derived(data.tab);
	function dayHref(d: string): `/admin/branch?${string}` {
		return `/admin/branch?branch=${data.branchId ?? ''}&day=${d}&tab=${tab}`;
	}
	function tabHref(t: string): `/admin/branch?${string}` {
		return `/admin/branch?branch=${data.branchId ?? ''}&day=${day}&tab=${t}`;
	}

	const rows = $derived.by(() => {
		if (!board) return [];
		if (tab === 'inside') {
			return board.table.filter((t) =>
				['picked_up', 'at_branch', 'arrived_branch'].includes(t.status)
			);
		}
		if (tab === 'returned') {
			return board.table.filter((t) =>
				['failed_delivery', 'returned_to_branch', 'out_for_return', 'returned'].includes(t.status)
			);
		}
		return board.table;
	});
	const visibleRows = $derived(rows.slice(0, 40));

	const avatarClass = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'];
	const courierStatusLabel: Record<string, string> = {
		available: 'متاح',
		busy: 'مشغول',
		offline: 'غير متصل'
	};
	const pickupStatusLabel: Record<string, string> = {
		pending: 'بانتظار التأكيد',
		confirmed: 'مؤكد',
		completed: 'تم الاستلام',
		cancelled: 'ملغي'
	};
	const pickupPill: Record<string, string> = {
		pending: 'warn',
		confirmed: 'info',
		completed: 'ok',
		cancelled: 'neutral'
	};

	let handoverOpen = $state(false);
	let handoverCourierId = $state('');
	let pickupOpen = $state(false);

	const closeOnSuccess: SubmitFunction = () => {
		return async ({ result, update }) => {
			if (result.type === 'success') {
				handoverOpen = false;
				pickupOpen = false;
			}
			await update();
		};
	};

	const closeOnSuccessPickup: SubmitFunction = () => {
		return async ({ result, update }) => {
			if (result.type === 'success') pickupOpen = false;
			await update();
		};
	};

	function openHandover(courierId: string) {
		handoverCourierId = courierId;
		handoverOpen = true;
	}

	function cashText(n: number): string {
		return formatNumber(n);
	}
</script>

<svelte:head>
	<title>لوحة الفرع · شركة النور للتوصيل</title>
</svelte:head>

<AppShell title="لوحة الفرع" crumb="الشركاء · الفروع" active="branch">
	<div class="page">
		<div class="phead">
			<div>
				<h2>{board ? board.branch.name : 'لوحة الفرع'}</h2>
				<div class="sub">
					{#if board}
						{day === 'today' ? 'وردية اليوم' : 'أمس'} · مسؤول الفرع: {board.managerName} · {formatNumber(
							board.couriers.length
						)} مناديب مربوطين
					{:else}
						لا يوجد فرع محدد.
					{/if}
				</div>
			</div>
			<div class="act">
				{#if data.branches.length > 1}
					<div class="input" style="min-width:150px">
						<select
							aria-label="اختيار الفرع"
							value={data.branchId}
							onchange={(e) =>
								(window.location.href = `/admin/branch?branch=${e.currentTarget.value}&day=${day}`)}
						>
							{#each data.branches as b (b.id)}
								<option value={b.id}>{b.name}</option>
							{/each}
						</select>
					</div>
				{/if}
				<div class="seg">
					<a href={resolve(dayHref('today'))}>
						<button class={day === 'today' ? 'on' : ''}>اليوم</button>
					</a>
					<a href={resolve(dayHref('yesterday'))}>
						<button class={day === 'yesterday' ? 'on' : ''}>أمس</button>
					</a>
				</div>
				<button class="btn" type="button" onclick={() => (pickupOpen = true)}>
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
						<path d="M2 6.2L3.2 2.5h9.6L14 6.2M2 6.2h12M2 6.2v7.3h12V6.2M6.4 13.5V9.4h3.2v4.1" />
					</svg> استلام من تاجر
				</button>
				<button
					class="btn pri"
					type="button"
					onclick={() => openHandover(data.board?.couriers[0]?.id ?? '')}
					disabled={!board || board.couriers.length === 0}
				>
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
						<path
							d="M2 4.8h10.5a1.5 1.5 0 011.5 1.5v5.2a1.5 1.5 0 01-1.5 1.5H3.5A1.5 1.5 0 012 11.5zM2 4.8V4a1 1 0 011-1h8M11 9h1.5"
						/>
					</svg> تسليم عهدة
				</button>
			</div>
		</div>

		{#if f?.error}
			<div class="banner danger" role="alert" style="margin-bottom:12px">
				<div>{f.error}</div>
			</div>
		{:else if f?.ok && f?.message}
			<div class="banner ok" role="status" style="margin-bottom:12px">
				<div>{f.message}</div>
			</div>
		{/if}

		{#if board}
			<div class="g4 grid" style="margin-bottom:12px">
				<div class="kpi hero">
					<div class="lab">نقدية الصندوق</div>
					<div class="val">{formatNumber(board.kpis.cash)}<span class="u">د.ع</span></div>
					<div class="foot"></div>
				</div>
				<div class="kpi">
					<div class="lab">
						<svg
							width="13"
							height="13"
							viewBox="0 0 16 16"
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path d="M2.5 5.2l5.5-2.7 5.5 2.7v5.6L8 13.5 2.5 10.8zM2.5 5.2L8 8l5.5-2.8M8 8v5.5" />
						</svg><span>داخل الفرع</span>
					</div>
					<div class="val">{formatNumber(board.kpis.insideBranch)}<span class="u">شحنة</span></div>
					<div class="foot"></div>
				</div>
				<div class="kpi">
					<div class="lab">
						<svg
							width="13"
							height="13"
							viewBox="0 0 16 16"
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path
								d="M1.5 4.5h7v6.2h-7zM8.5 6.6h2.8l2.2 2.2v1.9h-5zM4 12.6a1.2 1.2 0 100-2.4 1.2 1.2 0 000 2.4zM11.2 12.6a1.2 1.2 0 100-2.4 1.2 1.2 0 000 2.4z"
							/>
						</svg><span>مع المناديب</span>
					</div>
					<div class="val">{formatNumber(board.kpis.withCouriers)}<span class="u">شحنة</span></div>
					<div class="foot"></div>
				</div>
				<div class="kpi">
					<div class="lab">
						<svg
							width="13"
							height="13"
							viewBox="0 0 16 16"
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path d="M2 6.2L3.2 2.5h9.6L14 6.2M2 6.2h12M2 6.2v7.3h12V6.2M6.4 13.5V9.4h3.2v4.1" />
						</svg><span>بانتظار الاستلام</span>
					</div>
					<div class="val">
						{formatNumber(board.kpis.awaitingPickup)}<span class="u">شحنة</span>
					</div>
					<div class="foot"></div>
				</div>
			</div>

			<div class="split">
				<div class="grid" style="gap:12px">
					<section class="card">
						<div class="card-hd">
							<h3>طاولة الفرع</h3>
							<span class="sub">
								{formatNumber(visibleRows.length)} من {formatNumber(board.counts.all)}
							</span>
							<div class="r">
								<div class="seg">
									<a href={resolve(tabHref('all'))}>
										<button class={tab === 'all' ? 'on' : ''}>الكل</button>
									</a>
									<a href={resolve(tabHref('inside'))}>
										<button class={tab === 'inside' ? 'on' : ''}>داخل الفرع</button>
									</a>
									<a href={resolve(tabHref('returned'))}>
										<button class={tab === 'returned' ? 'on' : ''}>مرتجعة</button>
									</a>
								</div>
							</div>
						</div>
						<div class="card-bd flush">
							<table class="tbl">
								<thead>
									<tr>
										<th class="w-code">الكود</th><th>التاجر</th><th>المنطقة</th><th class="ta-end">
											تحصيل
										</th><th>الحالة</th><th>الخطوة التالية</th>
									</tr>
								</thead>
								<tbody>
									{#each visibleRows as row (row.id)}
										<tr>
											<td>
												<a class="code" href={resolve('/shipment/[code]', { code: row.code })}>
													{row.code}
												</a>
											</td>
											<td>{row.merchantName}</td>
											<td>{row.areaName}</td>
											<td class="ta-end">
												<span class="amount">
													<bdi>{formatNumber(row.codAmount)}</bdi><span class="cur">د.ع</span>
												</span>
											</td>
											<td><span class="pill {tonePill(row.tone)}">{row.statusLabel}</span></td>
											<td class="muted">{row.nextStep}</td>
										</tr>
									{:else}
										<tr>
											<td colspan="6"><div class="empty">لا توجد شحنات في هذا التصنيف.</div></td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					</section>

					<section class="card">
						<div class="card-hd">
							<h3>طلبات الاستلام من التجار</h3>
							<span class="sub">{formatNumber(data.pickups.length)} طلب</span>
							<div class="r">
								<button class="btn sm" type="button" onclick={() => (pickupOpen = true)}>
									+ طلب استلام
								</button>
							</div>
						</div>
						<div class="card-bd flush">
							<table class="tbl compact">
								<thead>
									<tr>
										<th>التاجر</th><th>المنطقة</th><th class="ta-end">شحنات</th><th>النافذة</th><th>
											الحالة
										</th><th class="ta-end">إجراء</th>
									</tr>
								</thead>
								<tbody>
									{#each data.pickups as p (p.id)}
										<tr>
											<td class="b">{p.merchantName}</td>
											<td>{p.area}</td>
											<td class="ta-end">{formatNumber(p.shipmentCount)}</td>
											<td class="muted">{formatWindow(p.windowStart, p.windowEnd)}</td>
											<td>
												<span class="pill {pickupPill[p.status]}">
													{pickupStatusLabel[p.status]}
												</span>
											</td>
											<td class="ta-end">
												{#if p.status === 'pending'}
													<form method="POST" action="?/pickupConfirm" style="display:inline">
														<input type="hidden" name="id" value={p.id} />
														<button class="btn sm" type="submit">تأكيد</button>
													</form>
													<form method="POST" action="?/pickupCancel" style="display:inline">
														<input type="hidden" name="id" value={p.id} />
														<button class="btn sm" type="submit">إلغاء</button>
													</form>
												{:else if p.status === 'confirmed'}
													<form method="POST" action="?/pickupComplete" style="display:inline">
														<input type="hidden" name="id" value={p.id} />
														<button class="btn sm pri" type="submit">تم الاستلام</button>
													</form>
												{:else}
													<span class="muted">—</span>
												{/if}
											</td>
										</tr>
									{:else}
										<tr>
											<td colspan="6"><div class="empty">لا توجد طلبات استلام لهذا الفرع.</div></td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					</section>
				</div>

				<div class="grid" style="gap:12px">
					<section class="card">
						<div class="card-hd">
							<h3>المناديب في الفرع</h3>
							<div class="r"><span class="tag">{formatNumber(board.couriers.length)}</span></div>
						</div>
						<div class="card-bd">
							{#each board.couriers as c, i (c.id)}
								<div class="person">
									<div class="avatar {avatarClass[i % avatarClass.length]}">
										{c.name.slice(0, 1)}
									</div>
									<div>
										<div class="nm">{c.name}</div>
										<div class="mt">
											<span class="code">{c.code}</span> · {courierStatusLabel[c.status] ??
												c.status} ·
											{formatNumber(c.shipmentsOut)} شحنة · عهدة
											<span class="amount">
												<bdi>{formatNumber(c.custody)}</bdi><span class="cur">د.ع</span>
											</span>
										</div>
									</div>
									<div class="end">
										<button
											class="btn sm"
											type="button"
											onclick={() => openHandover(c.id)}
											disabled={c.custody <= 0}
										>
											تسليم عهدة
										</button>
									</div>
								</div>
							{:else}
								<div class="empty">لا يوجد مناديب مربوطين بهذا الفرع.</div>
							{/each}
						</div>
					</section>
					<section class="card">
						<div class="card-hd">
							<h3>مطابقة الصندوق</h3>
							<div class="r"><span class="tag">{formatTime(board.reconcile.computedAt)}</span></div>
						</div>
						<div class="card-bd">
							<div style="display:flex;flex-direction:column">
								<div class="kv">
									<dt>رصيد افتتاحي</dt>
									<dd style="margin-inline-start:auto" class="b">
										<span class="amount">
											<bdi>{formatNumber(board.reconcile.opening)}</bdi><span class="cur">د.ع</span>
										</span>
									</dd>
								</div>
								<div class="kv">
									<dt>تحصيل نقدي</dt>
									<dd style="margin-inline-start:auto" class="b">
										<span class="amount">
											<bdi>{formatNumber(board.reconcile.inflow)}</bdi><span class="cur">د.ع</span>
										</span>
									</dd>
								</div>
								<div class="kv">
									<dt>مسلم للمناديب / مصروفات</dt>
									<dd style="margin-inline-start:auto" class="b">
										<span class="amount">
											<bdi>{formatNumber(board.reconcile.outflow)}</bdi><span class="cur">د.ع</span>
										</span>
									</dd>
								</div>
								<div class="kv" style="border-bottom:0">
									<dt>المتوقع في الصندوق</dt>
									<dd style="margin-inline-start:auto" class="b">
										<span class="amount">
											<bdi>{formatNumber(board.reconcile.expected)}</bdi><span class="cur">
												د.ع
											</span>
										</span>
									</dd>
								</div>
							</div>
							<div
								class="banner {board.reconcile.difference === 0 ? 'ok' : 'danger'}"
								style="margin-top:10px"
							>
								<svg
									width="15"
									height="15"
									viewBox="0 0 16 16"
									fill="none"
									stroke="currentColor"
									stroke-width="1.5"
									stroke-linecap="round"
									stroke-linejoin="round"
									aria-hidden="true"
								>
									<path d="M3.4 8.4l3 3 6.2-6.6" />
								</svg>
								<div>
									<b>{board.reconcile.difference === 0 ? 'مطابق' : 'فرق في الصندوق'}</b>
									<div class="tiny" style="opacity:.85">
										الفرق {formatNumber(board.reconcile.difference)} د.ع · آخر مطابقة {formatTime(
											board.reconcile.computedAt
										)}
									</div>
								</div>
							</div>
						</div>
					</section>
				</div>
			</div>
		{:else}
			<div class="card"><div class="card-bd"><div class="empty">اختر فرعاً صالحاً.</div></div></div>
		{/if}
	</div>
	<div
		class="foot-note"
		style="padding:0 22px 18px;font-size:11px;color:var(--ink-400);text-align:center"
	>
		كل الأوقات بتوقيت بغداد (UTC+3) · البيانات المعروضة من قاعدة بيانات التشغيل
	</div>
</AppShell>

{#if handoverOpen && board}
	<div
		class="modal-backdrop"
		role="presentation"
		onclick={(e) => e.target === e.currentTarget && (handoverOpen = false)}
	>
		<div class="modal" role="dialog" aria-modal="true" aria-label="تسليم عهدة">
			<div class="modal-hd">
				<h3>تسليم عهدة من مندوب</h3>
				<button class="btn sm" type="button" onclick={() => (handoverOpen = false)}>إغلاق</button>
			</div>
			<form method="POST" action="?/handover" use:enhance={closeOnSuccess}>
				<div class="modal-bd">
					<div class="field">
						<label class="lb" for="handover-courier">المندوب</label>
						<div class="input">
							<select
								id="handover-courier"
								name="courierId"
								bind:value={handoverCourierId}
								required
							>
								{#each board.couriers as c (c.id)}
									<option value={c.id}>
										{c.name} ({c.code}) · عهدة {cashText(c.custody)} د.ع
									</option>
								{/each}
							</select>
						</div>
					</div>
					<div class="field" style="margin-top:10px">
						<label class="lb" for="handover-amount">المبلغ المستلم (د.ع)</label>
						<div class="input">
							<input
								id="handover-amount"
								name="amount"
								type="number"
								min="1"
								step="250"
								inputmode="numeric"
								required
								placeholder="0"
							/>
						</div>
					</div>
					<p class="tiny muted" style="margin:8px 0 0">
						يسجل القيد في حساب الصندوق ويخفض عهدة المندوب.
					</p>
				</div>
				<div class="modal-ft">
					<button class="btn" type="button" onclick={() => (handoverOpen = false)}>إلغاء</button>
					<button class="btn pri" type="submit">تأكيد التسليم</button>
				</div>
			</form>
		</div>
	</div>
{/if}

{#if pickupOpen && board}
	<div
		class="modal-backdrop"
		role="presentation"
		onclick={(e) => e.target === e.currentTarget && (pickupOpen = false)}
	>
		<div class="modal" role="dialog" aria-modal="true" aria-label="استلام من تاجر">
			<div class="modal-hd">
				<h3>طلب استلام من تاجر</h3>
				<button class="btn sm" type="button" onclick={() => (pickupOpen = false)}>إغلاق</button>
			</div>
			<form method="POST" action="?/pickupCreate" use:enhance={closeOnSuccessPickup}>
				<div class="modal-bd">
					<div class="form-grid">
						<div class="field full">
							<label class="lb" for="pickup-merchant">التاجر</label>
							<div class="input">
								<select id="pickup-merchant" name="merchantId" required>
									{#each data.merchants as m (m.id)}
										<option value={m.id}>{m.name}</option>
									{/each}
								</select>
							</div>
						</div>
						<div class="field">
							<label class="lb" for="pickup-area">منطقة الاستلام</label>
							<div class="input">
								<input id="pickup-area" name="area" required placeholder="الكرادة" />
							</div>
						</div>
						<div class="field">
							<label class="lb" for="pickup-count">عدد الشحنات</label>
							<div class="input">
								<input
									id="pickup-count"
									name="shipmentCount"
									type="number"
									min="1"
									max="5000"
									value="1"
									required
								/>
							</div>
						</div>
						<div class="field">
							<label class="lb" for="pickup-from">من</label>
							<div class="input">
								<input id="pickup-from" name="windowStart" type="datetime-local" required />
							</div>
						</div>
						<div class="field">
							<label class="lb" for="pickup-to">إلى</label>
							<div class="input">
								<input id="pickup-to" name="windowEnd" type="datetime-local" required />
							</div>
						</div>
						<div class="field full">
							<label class="lb" for="pickup-note">ملاحظة</label>
							<div class="input">
								<input id="pickup-note" name="note" placeholder="اختياري" />
							</div>
						</div>
					</div>
				</div>
				<div class="modal-ft">
					<button class="btn" type="button" onclick={() => (pickupOpen = false)}>إلغاء</button>
					<button class="btn pri" type="submit">حفظ الطلب</button>
				</div>
			</form>
		</div>
	</div>
{/if}
