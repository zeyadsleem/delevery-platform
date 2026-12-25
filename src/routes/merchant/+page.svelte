<script lang="ts">
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import MerchantShell from '#lib/features/shell/MerchantShell.svelte';
	import { tonePill } from '#lib/status.ts';
	import { formatDayMonth, formatNumber, formatWindow } from '#lib/format.ts';

	type FormState = {
		error?: string;
		ok?: boolean;
		message?: string;
		createdCode?: string;
		createdId?: string;
		createdPickupId?: string;
	} | null;
	let { data, form }: Omit<PageProps, 'form'> & { form: FormState } = $props();
	const f = $derived(form);
	const page = $derived(data);
	const board = $derived(page.board);
	const merchant = $derived(board.merchant);
	const kpis = $derived(board.kpis);
	const wallet = $derived(board.wallet);
	const counts = $derived(board.counts);

	const filters = $derived([
		{ key: 'all', label: 'الكل', count: counts.all },
		{ key: 'in_transit', label: 'قيد التوصيل', count: counts.inTransit },
		{ key: 'returned', label: 'مرتجعة', count: counts.returned }
	]);

	const pickupStatusLabel: Record<string, string> = {
		pending: 'بانتظار التأكيد',
		confirmed: 'تم التأكيد',
		completed: 'مكتملة',
		cancelled: 'ملغاة'
	};
	const pickupTone: Record<string, string> = {
		pending: 'warn',
		confirmed: 'info',
		completed: 'ok',
		cancelled: 'neutral'
	};
	const settlementStatusLabel: Record<string, string> = {
		draft: 'مسودة',
		approved: 'معتمدة',
		paid: 'مدفوعة'
	};
	const settlementTone: Record<string, string> = {
		draft: 'warn',
		approved: 'info',
		paid: 'ok'
	};

	let createOpen = $state(false);

	let createKey = '';
	let creating = $state(false);
	const afterCreate = ({ formData }: { formData: FormData }) => {
		if (!createKey) createKey = crypto.randomUUID();
		formData.set('idempotencyKey', createKey);
		creating = true;
		return async ({
			result,
			update
		}: {
			result: { type: string };
			update: () => Promise<void>;
		}) => {
			creating = false;
			if (result.type === 'success') {
				createOpen = false;
				createKey = '';
			}
			await update();
		};
	};
</script>

<svelte:head>
	<title>واجهة التاجر · وصل</title>
</svelte:head>

<MerchantShell merchantName={merchant.name} active={page.tab} payable={kpis.payable}>
	<div class="page">
		<div class="phead">
			<div>
				<h2>
					{#if page.tab === 'requests'}طلبات الاستلام{:else if page.tab === 'wallet'}المحفظة
					{:else if page.tab === 'reports'}تقارير {merchant.name}{:else}شحنات {merchant.name}{/if}
				</h2>
				<div class="sub">
					كود التاجر <span class="code">{merchant.code}</span> · الفرع المرتبط: {board.branchName}
					· حد الائتمان {formatNumber(merchant.creditLimit)} ج.م
				</div>
			</div>
			<div class="act">
				{#if page.tab === 'shipments'}
					<div class="seg">
						{#each filters as fl (fl.key)}
							<a
								href={resolve(`/merchant?tab=shipments&filter=${fl.key}`)}
								style="text-decoration:none;color:inherit"
							>
								<button class={page.filter === fl.key ? 'on' : ''}>{fl.label}</button>
							</a>
						{/each}
					</div>
				{/if}
				<Button type="button" onclick={() => (createOpen = true)} variant="default">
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
						<path d="M8 3.2v9.6M3.2 8h9.6" />
					</svg> شحنة جديدة
				</Button>
			</div>
		</div>

		{#if f?.error}
			<div class="banner danger" role="alert" style="margin-bottom:12px">{f.error}</div>
		{:else if f?.ok}
			<div class="banner ok" role="status" style="margin-bottom:12px">{f.message}</div>
		{/if}

		{#if page.tab === 'shipments'}
			<div class="g4 grid" style="margin-bottom:12px">
				<div class="kpi hero">
					<div class="lab">مستحق لك</div>
					<div class="val">{formatNumber(kpis.payable)}<span class="u">ج.م</span></div>
					<div class="foot"></div>
				</div>
				<div class="kpi">
					<div class="lab">شحنات هذا الشهر</div>
					<div class="val">{formatNumber(kpis.monthShipments)}<span class="u">شحنة</span></div>
					<div class="foot">
						{#if kpis.prevMonthShipments === 0}
							<span>لا شحنات الشهر السابق</span>
						{:else}
							<span
								class="delta"
								class:up={kpis.monthDeltaPct >= 0}
								class:down={kpis.monthDeltaPct < 0}
								dir="ltr"
							>
								{kpis.monthDeltaPct >= 0 ? '▲' : '▼'}
								{Math.abs(kpis.monthDeltaPct).toFixed(1)}%
							</span><span>عن الشهر السابق</span>
						{/if}
					</div>
				</div>
				<div class="kpi">
					<div class="lab">قيد التوصيل</div>
					<div class="val">{formatNumber(kpis.inTransit)}<span class="u">شحنة</span></div>
					<div class="foot"></div>
				</div>
				<div class="kpi">
					<div class="lab">تم التسليم</div>
					<div class="val">{formatNumber(kpis.delivered)}<span class="u">شحنة</span></div>
					<div class="foot">
						<span dir="ltr">{kpis.deliveryRate.toFixed(1)}%</span><span>معدل التسليم</span>
					</div>
				</div>
			</div>

			<div class="split">
				<div class="grid" style="gap:12px">
					<Card.Root>
						<Card.Header>
							<h3>آخر الشحنات</h3>
							<span class="sub">{page.shipments.length} من {page.matchingTotal}</span>
							<div class="r"></div>
						</Card.Header>
						<Card.Content class="p-0">
							<Table.Root>
								<Table.Header>
									<Table.Row>
										<Table.Head class="w-code">الكود</Table.Head><Table.Head>المستلم</Table.Head><Table.Head>المنطقة</Table.Head><Table.Head class="ta-end">
											تحصيل
										</Table.Head><Table.Head class="ta-end">رسوم</Table.Head><Table.Head>الحالة</Table.Head><Table.Head>رمز المتابعة</Table.Head><Table.Head
											class="w-act"
										></Table.Head>
									</Table.Row>
								</Table.Header>
								<Table.Body>
									{#each page.shipments as s (s.id)}
										<Table.Row>
											<Table.Cell><span class="code">{s.code}</span></Table.Cell>
											<Table.Cell>{s.recipientName}</Table.Cell>
											<Table.Cell>{s.areaName}</Table.Cell>
											<Table.Cell class="ta-end">
												<span class="amount">
													<bdi>{formatNumber(s.codAmount)}</bdi><span class="cur">ج.م</span>
												</span>
											</Table.Cell>
											<Table.Cell class="ta-end">
												<span class="amount">
													<bdi>{formatNumber(s.totalFee)}</bdi><span class="cur">ج.م</span>
												</span>
											</Table.Cell>
											<Table.Cell><Badge variant="secondary" class="pill {tonePill(s.tone)}">{s.statusLabel}</Badge></Table.Cell>
											<Table.Cell>
												<a
													class="code"
													href={resolve('/t/[token]', { token: s.trackingToken })}
													style="color:var(--primary)"
												>
													{s.trackingToken}
												</a>
											</Table.Cell>
											<Table.Cell>
												<a
													class="dots"
													href={resolve('/t/[token]', { token: s.trackingToken })}
													aria-label={`تتبع الشحنة ${s.code}`}
													style="display:inline-flex;align-items:center;justify-content:center;text-decoration:none"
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
														<path d="M8 3.4h.01M8 8h.01M8 12.6h.01" />
													</svg>
												</a>
											</Table.Cell>
										</Table.Row>
									{:else}
										<Table.Row>
											<Table.Cell colspan={8} class="muted" style="text-align:center;padding:22px">
												لا توجد شحنات مطابقة.
											</Table.Cell>
										</Table.Row>
									{/each}
								</Table.Body>
							</Table.Root>
						</Card.Content>
					</Card.Root>
				</div>
				<div class="grid" style="gap:12px">
					<Card.Root>
						<Card.Header>
							<h3>طلب استلام جديد</h3>
							<div class="r"><span class="tag">مجاني</span></div>
						</Card.Header>
						<Card.Content>
							<form method="POST" action="?/createPickup" use:enhance>
								<div style="display:flex;flex-direction:column;gap:11px">
									<label class="field" style="margin:0">
										<span class="lb">عدد الشحنات</span>
										<div class="input">
											<Input
												type="number"
												name="shipmentCount"
												min={1}
												max={5000}
												value={Math.max(
													1,
													Math.min(5000, counts.all > 0 ? Math.min(counts.all, 12) : 1)
												)}
												required
											/>
										</div>
									</label>
									<label class="field" style="margin:0">
										<span class="lb">منطقة الاستلام</span>
										<div class="input">
											<select name="area" required>
												<option value="">اختر المنطقة</option>
												{#each board.areas as a (a.id)}
													<option value={a.name}>{a.name}</option>
												{/each}
											</select>
										</div>
									</label>
									<div class="field" style="margin:0">
										<span class="lb">وقت الاستلام المناسب</span>
										<div class="row2">
											<label class="input">
												<Input
													type="datetime-local"
													name="windowStart"
													value={page.pickupDefaults.windowStart}
													required
													aria-label="من"
												 />
											</label>
											<label class="input">
												<Input
													type="datetime-local"
													name="windowEnd"
													value={page.pickupDefaults.windowEnd}
													required
													aria-label="إلى"
												 />
											</label>
										</div>
									</div>
									<Button type="submit" variant="default" class="w-full">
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
												d="M1.5 4.5h7v6.2h-7zM8.5 6.6h2.8l2.2 2.2v1.9h-5zM4 12.6a1.2 1.2 0 100-2.4 1.2 1.2 0 000 2.4zM11.2 12.6a1.2 1.2 0 100-2.4 1.2 1.2 0 000 2.4z"
											/>
										</svg> اطلب استلام
									</Button>
									<div class="tiny muted" style="text-align:center">
										المندوب يمر خلال ساعتين من تأكيد الطلب
									</div>
								</div>
							</form>
						</Card.Content>
					</Card.Root>
					<Card.Root>
						<Card.Header>
							<h3>ملخص المحفظة</h3>
							<div class="r"><span class="tag">{wallet.monthLabel}</span></div>
						</Card.Header>
						<Card.Content>
							<div style="display:flex;flex-direction:column">
								<div class="kv">
									<dt>تحصيل شحنات هذا الشهر المسلمة</dt>
									<dd style="margin-inline-start:auto" class="b">
										<span class="amount">
											<bdi>{formatNumber(wallet.collectedDeliveredThisMonth)}</bdi><span class="cur">ج.م</span>
										</span>
									</dd>
								</div>
								<div class="kv">
									<dt>تحصيل داخل تسويات مدفوعة هذا الشهر</dt>
									<dd style="margin-inline-start:auto" class="b">
										<span class="amount">
											<bdi>{formatNumber(wallet.collectedInPaidSettlementsThisMonth)}</bdi><span class="cur">ج.م</span>
										</span>
									</dd>
								</div>
								<div class="kv">
									<dt>رسوم شحنات هذا الشهر</dt>
									<dd style="margin-inline-start:auto" class="b">
										<span class="amount">
											<bdi>{formatNumber(wallet.deliveryFees)}</bdi><span class="cur">ج.م</span>
										</span>
									</dd>
								</div>
								<div class="kv">
									<dt>صافي تسويات مدفوعة هذا الشهر</dt>
									<dd style="margin-inline-start:auto" class="b">
										<span class="amount">
											<bdi>{formatNumber(wallet.settlementsPaid)}</bdi><span class="cur">ج.م</span>
										</span>
									</dd>
								</div>
								<div class="kv" style="border-bottom:0">
									<dt>المستحق الآن (كل الفترات)</dt>
									<dd style="margin-inline-start:auto" class="b">
										<span class="amount">
											<bdi>{formatNumber(wallet.payable)}</bdi><span class="cur">ج.م</span>
										</span>
									</dd>
								</div>
							</div>
						</Card.Content>
					</Card.Root>
				</div>
			</div>
		{:else if page.tab === 'requests'}
			<div class="split">
				<div class="grid" style="gap:12px">
					<Card.Root>
						<Card.Header>
							<h3>طلبات الاستلام</h3>
							<span class="sub">{formatNumber(board.pickups.length)} طلب</span>
							<div class="r"></div>
						</Card.Header>
						<Card.Content class="p-0">
							<Table.Root>
								<Table.Header>
									<Table.Row>
										<Table.Head>المنطقة</Table.Head><Table.Head>عدد الشحنات</Table.Head><Table.Head>الوقت</Table.Head><Table.Head>العنوان</Table.Head><Table.Head>
											الحالة
										</Table.Head>
									</Table.Row>
								</Table.Header>
								<Table.Body>
									{#each board.pickups as p (p.id)}
										<Table.Row>
											<Table.Cell>{p.area}</Table.Cell>
											<Table.Cell>{formatNumber(p.shipmentCount)}</Table.Cell>
											<Table.Cell>{formatWindow(p.windowStart, p.windowEnd)}</Table.Cell>
											<Table.Cell>{p.address}</Table.Cell>
											<Table.Cell>
												<Badge variant="secondary" class="pill {pickupTone[p.status] ?? 'neutral'}">
													{pickupStatusLabel[p.status] ?? p.status}
												</Badge>
											</Table.Cell>
										</Table.Row>
									{:else}
										<Table.Row>
											<Table.Cell colspan={5} class="muted" style="text-align:center;padding:22px">
												لا توجد طلبات استلام بعد.
											</Table.Cell>
										</Table.Row>
									{/each}
								</Table.Body>
							</Table.Root>
						</Card.Content>
					</Card.Root>
				</div>
				<div class="grid" style="gap:12px">
					<Card.Root>
						<Card.Header>
							<h3>طلب استلام جديد</h3>
							<div class="r"><span class="tag">مجاني</span></div>
						</Card.Header>
						<Card.Content>
							<form method="POST" action="?/createPickup" use:enhance>
								<div style="display:flex;flex-direction:column;gap:11px">
									<label class="field" style="margin:0">
										<span class="lb">عدد الشحنات</span>
										<div class="input">
											<Input
												type="number"
												name="shipmentCount"
												min={1}
												max={5000}
												value="1"
												required
											 />
										</div>
									</label>
									<label class="field" style="margin:0">
										<span class="lb">منطقة الاستلام</span>
										<div class="input">
											<select name="area" required>
												<option value="">اختر المنطقة</option>
												{#each board.areas as a (a.id)}
													<option value={a.name}>{a.name}</option>
												{/each}
											</select>
										</div>
									</label>
									<div class="field" style="margin:0">
										<span class="lb">وقت الاستلام المناسب</span>
										<div class="row2">
											<label class="input">
												<Input
													type="datetime-local"
													name="windowStart"
													value={page.pickupDefaults.windowStart}
													required
													aria-label="من"
												 />
											</label>
											<label class="input">
												<Input
													type="datetime-local"
													name="windowEnd"
													value={page.pickupDefaults.windowEnd}
													required
													aria-label="إلى"
												 />
											</label>
										</div>
									</div>
									<label class="field" style="margin:0">
										<span class="lb">ملاحظة (اختياري)</span>
										<div class="input">
											<Input type="text" name="note" maxlength={200}  />
										</div>
									</label>
									<Button type="submit" variant="default" class="w-full">اطلب استلام</Button>
									<div class="tiny muted" style="text-align:center">
										المندوب يمر خلال ساعتين من تأكيد الطلب
									</div>
								</div>
							</form>
						</Card.Content>
					</Card.Root>
				</div>
			</div>
		{:else if page.tab === 'wallet'}
			<div class="split">
				<div class="grid" style="gap:12px">
					<Card.Root>
						<Card.Header>
							<h3>التسويات</h3>
							<span class="sub">{formatNumber(board.settlements.length)} تسوية</span>
							<div class="r"></div>
						</Card.Header>
						<Card.Content class="p-0">
							<Table.Root>
								<Table.Header>
									<Table.Row>
										<Table.Head>الكود</Table.Head><Table.Head>الفترة</Table.Head><Table.Head>الشحنات</Table.Head><Table.Head class="ta-end">التحصيل</Table.Head><Table.Head
											class="ta-end"
										>
											الرسوم
										</Table.Head><Table.Head class="ta-end">الصافي</Table.Head><Table.Head>الحالة</Table.Head>
									</Table.Row>
								</Table.Header>
								<Table.Body>
									{#each board.settlements as s (s.id)}
										<Table.Row>
											<Table.Cell>
												<a class="code" href={resolve('/settlement/[id]', { id: s.id })}>
													{s.code}
												</a>
											</Table.Cell>
											<Table.Cell>{formatDayMonth(s.periodStart)} – {formatDayMonth(s.periodEnd)}</Table.Cell>
											<Table.Cell>{formatNumber(s.shipmentCount)}</Table.Cell>
											<Table.Cell class="ta-end">{formatNumber(s.codCollected)}</Table.Cell>
											<Table.Cell class="ta-end">{formatNumber(s.fees)}</Table.Cell>
											<Table.Cell class="ta-end b">{formatNumber(s.netPayable)}</Table.Cell>
											<Table.Cell>
												<Badge variant="secondary" class="pill {settlementTone[s.status] ?? 'neutral'}">
													{settlementStatusLabel[s.status] ?? s.status}
												</Badge>
											</Table.Cell>
										</Table.Row>
									{:else}
										<Table.Row>
											<Table.Cell colspan={7} class="muted" style="text-align:center;padding:22px">
												لا توجد تسويات بعد.
											</Table.Cell>
										</Table.Row>
									{/each}
								</Table.Body>
							</Table.Root>
						</Card.Content>
					</Card.Root>
				</div>
				<div class="grid" style="gap:12px">
					<Card.Root>
						<Card.Header>
							<h3>ملخص المحفظة</h3>
							<div class="r"><span class="tag">{wallet.monthLabel}</span></div>
						</Card.Header>
						<Card.Content>
							<div style="display:flex;flex-direction:column">
								<div class="kv">
									<dt>تحصيل شحنات هذا الشهر المسلمة</dt>
									<dd style="margin-inline-start:auto" class="b">
										{formatNumber(wallet.collectedDeliveredThisMonth)} ج.م
									</dd>
								</div>
								<div class="kv">
									<dt>تحصيل داخل تسويات مدفوعة هذا الشهر</dt>
									<dd style="margin-inline-start:auto" class="b">
										{formatNumber(wallet.collectedInPaidSettlementsThisMonth)} ج.م
									</dd>
								</div>
								<div class="kv">
									<dt>رسوم شحنات هذا الشهر</dt>
									<dd style="margin-inline-start:auto" class="b">
										{formatNumber(wallet.deliveryFees)} ج.م
									</dd>
								</div>
								<div class="kv">
									<dt>صافي تسويات مدفوعة هذا الشهر</dt>
									<dd style="margin-inline-start:auto" class="b">
										{formatNumber(wallet.settlementsPaid)} ج.م
									</dd>
								</div>
								<div class="kv" style="border-bottom:0">
									<dt>المستحق الآن (كل الفترات)</dt>
									<dd style="margin-inline-start:auto" class="b">
										{formatNumber(wallet.payable)} ج.م
									</dd>
								</div>
							</div>
						</Card.Content>
					</Card.Root>
				</div>
			</div>
		{:else}
			<div class="g4 grid" style="margin-bottom:12px">
				<div class="kpi hero">
					<div class="lab">
						{board.totalShipments >= 400 ? 'أحدث الشحنات المعروضة' : 'إجمالي الشحنات'}
					</div>
					<div class="val">{formatNumber(board.totalShipments)}<span class="u">شحنة</span></div>
					<div class="foot">
						{#if board.totalShipments >= 400}
							<span>العدادات من أحدث 400 شحنة فقط</span>
						{/if}
					</div>
				</div>
				<div class="kpi">
					<div class="lab">تم التسليم</div>
					<div class="val">{formatNumber(page.reports.delivered)}<span class="u">شحنة</span></div>
					<div class="foot"><span>معدل التسليم {kpis.deliveryRate.toFixed(1)}%</span></div>
				</div>
				<div class="kpi">
					<div class="lab">تحصيل الشحنات المسلمة</div>
					<div class="val">{formatNumber(page.reports.totalCod)}<span class="u">ج.م</span></div>
					<div class="foot"></div>
				</div>
				<div class="kpi">
					<div class="lab">إجمالي الرسوم</div>
					<div class="val">{formatNumber(page.reports.totalFees)}<span class="u">ج.م</span></div>
					<div class="foot"></div>
				</div>
			</div>
			<div class="split">
				<div class="grid" style="gap:12px">
					<Card.Root>
						<Card.Header>
							<h3>التوزيع حسب المنطقة</h3>
							<span class="sub">{formatNumber(page.reports.byArea.length)} منطقة</span>
							<div class="r"></div>
						</Card.Header>
						<Card.Content class="p-0">
							<Table.Root>
								<Table.Header>
									<Table.Row>
										<Table.Head>المنطقة</Table.Head><Table.Head>الشحنات</Table.Head><Table.Head class="ta-end">تحصيل من استلم</Table.Head><Table.Head
											class="ta-end"
										>
											الرسوم
										</Table.Head>
									</Table.Row>
								</Table.Header>
								<Table.Body>
									{#each page.reports.byArea as a (a.name)}
										<Table.Row>
											<Table.Cell>{a.name}</Table.Cell>
											<Table.Cell>{formatNumber(a.count)}</Table.Cell>
											<Table.Cell class="ta-end">{formatNumber(a.cod)} ج.م</Table.Cell>
											<Table.Cell class="ta-end">{formatNumber(a.fees)} ج.م</Table.Cell>
										</Table.Row>
									{:else}
										<Table.Row>
											<Table.Cell colspan={4} class="muted" style="text-align:center;padding:22px">
												لا توجد بيانات.
											</Table.Cell>
										</Table.Row>
									{/each}
								</Table.Body>
							</Table.Root>
						</Card.Content>
					</Card.Root>
				</div>
				<div class="grid" style="gap:12px">
					<Card.Root>
						<Card.Header>
							<h3>حالة الشحنات</h3>
							<div class="r"></div>
						</Card.Header>
						<Card.Content>
							<div style="display:flex;flex-direction:column">
								<div class="kv">
									<dt>قيد التوصيل</dt>
									<dd style="margin-inline-start:auto" class="b">
										{formatNumber(page.reports.inTransit)}
									</dd>
								</div>
								<div class="kv">
									<dt>تم التسليم</dt>
									<dd style="margin-inline-start:auto" class="b">
										{formatNumber(page.reports.delivered)}
									</dd>
								</div>
								<div class="kv" style="border-bottom:0">
									<dt>مرتجعة</dt>
									<dd style="margin-inline-start:auto" class="b">
										{formatNumber(page.reports.returned)}
									</dd>
								</div>
							</div>
						</Card.Content>
					</Card.Root>
				</div>
			</div>
		{/if}
	</div>
	<div style="padding:0 22px 18px;font-size: 13.5px;color:var(--ink-400)">
		كل الأوقات بتوقيت القاهرة · للاستفسار 0100 000 0000
	</div>
</MerchantShell>

{#if createOpen}
	<div
		class="modal-backdrop"
		role="presentation"
		onclick={(e) => e.target === e.currentTarget && (createOpen = false)}
	>
		<div class="modal" role="dialog" aria-modal="true" aria-label="شحنة جديدة">
			<div class="modal-hd">
				<h3>شحنة جديدة</h3>
				<button
					class="iconbtn"
					type="button"
					aria-label="إغلاق"
					onclick={() => (createOpen = false)}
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
						<path d="M4 4l8 8M12 4l-8 8" />
					</svg>
				</button>
			</div>
			<form method="POST" action="?/createShipment" use:enhance={afterCreate}>
				<div class="modal-bd">
					<div class="form-grid">
						<label class="field">
							<span class="lb">اسم المستلم</span>
							<div class="input">
								<Input type="text" name="recipientName" minlength={2} maxlength={80} required  />
							</div>
						</label>
						<label class="field">
							<span class="lb">هاتف المستلم</span>
							<div class="input">
								<Input
									type="tel"
									name="recipientPhone"
									minlength={9}
									maxlength={18}
									placeholder="07XXXXXXXXX"
									required
									dir="ltr"
								 />
							</div>
						</label>
						<label class="field full">
							<span class="lb">عنوان المستلم</span>
							<div class="input">
								<Input type="text" name="recipientAddress" minlength={3} maxlength={200} required  />
							</div>
						</label>
						<label class="field">
							<span class="lb">المنطقة</span>
							<div class="input">
								<select name="areaId" required>
									<option value="">اختر المنطقة</option>
									{#each board.areas as a (a.id)}
										<option value={a.id}>{a.name}</option>
									{/each}
								</select>
							</div>
						</label>
						<label class="field">
							<span class="lb">مبلغ التحصيل (ج.م)</span>
							<div class="input">
								<Input
									type="number"
									name="codAmount"
									min={0}
									max={50000000}
									step={1000}
									value="0"
									required
									dir="ltr"
								 />
							</div>
						</label>
						<label class="field">
							<span class="lb">الوزن (غرام)</span>
							<div class="input">
								<Input
									type="number"
									name="weightGrams"
									min={1}
									max={100000}
									value="500"
									required
									dir="ltr"
								 />
							</div>
						</label>
						<label class="field">
							<span class="lb">رقم الطلب (اختياري)</span>
							<div class="input"><Input type="text" name="orderRef" maxlength={60}  /></div>
						</label>
						<label class="field full">
							<span class="lb">سبب قبول العنوان خارج قائمة المنطقة (عند الحاجة)</span>
							<div class="input">
								<Input
									type="text"
									name="addressOverride"
									maxlength={200}
									placeholder="يُطلب فقط إن لم يكن العنوان في شوارع المنطقة المختارة"
								 />
							</div>
						</label>
					</div>
				</div>
				<div class="modal-ft">
					<Button type="button" onclick={() => (createOpen = false)} variant="outline">إلغاء</Button>
					<Button type="submit" variant="default" disabled={creating}>إنشاء الشحنة</Button>
				</div>
			</form>
		</div>
	</div>
{/if}
