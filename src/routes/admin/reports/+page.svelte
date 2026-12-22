<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import AppShell from '#lib/features/shell/AppShell.svelte';
	import { formatNumber } from '#lib/format.ts';

	let { data }: PageProps = $props();

	const r = $derived(data.report);
	const days = $derived(r.days);
	const branchCount = $derived(r.branches.filter((b) => b.shipments > 0).length);

	const chartW = 744;
	const gap = 6;
	const barW = $derived((chartW - gap * (r.daily.length - 1)) / Math.max(1, r.daily.length));
	const maxVal = $derived(Math.max(1, ...r.daily.map((d) => d.registered)));
	const bars = $derived(
		r.daily.map((d, i) => {
			const h = (d.registered / maxVal) * 125;
			return {
				...d,
				x: i * (barW + gap),
				y: 150 - h,
				h,
				fill: i === r.daily.length - 1 ? '#B9741F' : '#16324B'
			};
		})
	);

	const areaColors = ['var(--primary)', '#2F5D7C', '#4A6B4F', '#8A5A34', '#6B4A6E', '#7C5A2F'];
	const topAreas = $derived(r.areas.slice(0, 6));

	function printReport() {
		if (typeof window !== 'undefined') window.print();
	}
</script>

<svelte:head>
	<title>التقارير · وصل</title>
</svelte:head>

<AppShell title="التقارير" crumb="المال · التقارير" active="reports">
	<div class="page">
		<div class="phead">
			<div>
				<h2>التقارير</h2>
				<div class="sub">
					آخر {formatNumber(days)} يوم · {formatNumber(branchCount)} فرع به شحنات في الفترة · المعدلات
					من الشحنات المسجلة في الفترة
				</div>
			</div>
			<div class="act no-print">
				<div class="seg">
					<a href={resolve(`/admin/reports?days=7${data.branch ? `&branch=${data.branch}` : ''}`)}>
						<button class={days === 7 ? 'on' : ''}>7 أيام</button>
					</a>
					<a href={resolve(`/admin/reports?days=14${data.branch ? `&branch=${data.branch}` : ''}`)}>
						<button class={days === 14 ? 'on' : ''}>14 يوم</button>
					</a>
					<a href={resolve(`/admin/reports?days=30${data.branch ? `&branch=${data.branch}` : ''}`)}>
						<button class={days === 30 ? 'on' : ''}>30 يوم</button>
					</a>
				</div>
				<Button type="button" onclick={printReport} variant="outline">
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
						<path d="M8 3v7M5 7.4L8 10.4l3-3M3 12.8h10" />
					</svg>
					طباعة
				</Button>
			</div>
		</div>

		<div class="g4 grid" style="margin-bottom:12px">
			<div class="kpi">
				<div class="lab">معدل التسليم</div>
				<div class="val">{r.kpis.deliveryRate.toFixed(1)}<span class="u">%</span></div>
				<div class="foot">
					{#if r.kpis.deliveryRateDeltaPts === null}
						<span>لا شحنات في الفترة السابقة للمقارنة</span>
					{:else if r.kpis.deliveryRateDeltaPts === 0}
						<span>لا تغيّر عن الفترة السابقة</span>
					{:else}
						<span class="delta {r.kpis.deliveryRateDeltaPts > 0 ? 'up' : 'down'}">
							{r.kpis.deliveryRateDeltaPts > 0 ? '▲' : '▼'}
							{Math.abs(r.kpis.deliveryRateDeltaPts).toFixed(1)} نقطة
						</span><span>عن الفترة السابقة</span>
					{/if}
				</div>
			</div>
			<div class="kpi">
				<div class="lab">متوسط زمن التسليم</div>
				<div class="val">
					{r.kpis.avgDeliveryHours.toFixed(1)}<span class="u">ساعة</span>
				</div>
				<div class="foot">
					<span>
						{#if r.kpis.avgDeliveryDeltaHours === null}
							لا تسليمات موقوتة في إحدى الفترتين للمقارنة
						{:else if r.kpis.avgDeliveryDeltaHours === 0}
							نفس متوسط الفترة السابقة
						{:else if r.kpis.avgDeliveryDeltaHours < 0}
							أسرع بـ {Math.abs(r.kpis.avgDeliveryDeltaHours).toFixed(1)} ساعة من الفترة السابقة
						{:else}
							أبطأ بـ {r.kpis.avgDeliveryDeltaHours.toFixed(1)} ساعة من الفترة السابقة
						{/if}
					</span>
				</div>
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
						<path d="M2.2 4.6h11.6v6.8H2.2zM8 9.6a1.6 1.6 0 100-3.2 1.6 1.6 0 000 3.2z" />
					</svg><span>متوسط التحصيل لكل شحنة مسلمة</span>
				</div>
				<div class="val">{formatNumber(r.kpis.avgCod)}<span class="u">ج.م</span></div>
				<div class="foot">
					<span>
						{formatNumber(r.kpis.totalShipments)} شحنة · {formatNumber(r.kpis.deliveredCount)} مسلمة
					</span>
				</div>
			</div>
			<div class="kpi">
				<div class="lab">نسبة حالتها الآن تعذر التسليم</div>
				<div class="val">{r.kpis.failureRate.toFixed(1)}<span class="u">%</span></div>
				<div class="foot">
					<span>
						{#if r.kpis.failureRateDeltaPts === null}
							لا شحنات في الفترة السابقة للمقارنة
						{:else if r.kpis.failureRateDeltaPts === 0}
							لا تغيّر عن الفترة السابقة
						{:else if r.kpis.failureRateDeltaPts < 0}
							أقل بـ {Math.abs(r.kpis.failureRateDeltaPts).toFixed(1)} نقطة عن الفترة السابقة
						{:else}
							أعلى بـ {r.kpis.failureRateDeltaPts.toFixed(1)} نقطة عن الفترة السابقة
						{/if}
					</span>
				</div>
			</div>
		</div>

		<div class="split">
			<div class="grid" style="gap:12px">
				<Card.Root>
					<Card.Header>
						<h3>الشحنات اليومية</h3>
						<span class="sub">{formatNumber(days)} يوم</span>
						<div class="r"></div>
					</Card.Header>
					<Card.Content>
						<div dir="ltr" style="margin-top:2px">
							<svg
								viewBox="0 0 744 150"
								width="100%"
								height="150"
								style="display:block"
								role="img"
								aria-label="الشحنات اليومية"
							>
								{#each bars as b (b.key)}
									<rect
										x={b.x.toFixed(1)}
										y={b.y.toFixed(1)}
										width={barW.toFixed(1)}
										height={b.h.toFixed(1)}
										rx="3"
										fill={b.fill}
									>
										<title>{b.label}: {b.registered} شحنة</title>
									</rect>
								{/each}
							</svg>
						</div>
						<div
							dir="ltr"
							class="r-xlabels"
							style="display:flex;justify-content:space-between;font-size: 13px;color:var(--ink-400);margin-top:6px"
						>
							{#each r.daily as d, i (d.key)}
								<span>{days <= 14 || i % 3 === 0 || i === r.daily.length - 1 ? d.label : ''}</span>
							{/each}
						</div>
						<div class="legend" style="margin-top:10px">
							<span><i style="background:var(--primary)"></i>شحنات مسجلة</span>
							<span><i style="background:var(--brand)"></i>اليوم</span>
							<span>اليوم بلا تسجيل يظهر صفرا</span>
						</div>
					</Card.Content>
				</Card.Root>

				<Card.Root>
					<Card.Header>
						<h3>أداء الفروع</h3>
						<div class="r"></div>
					</Card.Header>
					<Card.Content class="p-0">
						<Table.Root>
							<Table.Header>
								<Table.Row>
									<Table.Head>الفرع</Table.Head>
									<Table.Head class="ta-end">شحنات</Table.Head>
									<Table.Head class="ta-end">تم التسليم</Table.Head>
									<Table.Head class="ta-end">تعذر</Table.Head>
									<Table.Head class="ta-end">المعدل</Table.Head>
									<Table.Head class="ta-end">تحصيل COD</Table.Head>
								</Table.Row>
							</Table.Header>
							<Table.Body>
								{#each r.branches as b (b.id)}
									<Table.Row>
										<Table.Cell class="b">
											<a href={resolve(`/admin/branch?branch=${b.id}`)}>{b.name}</a>
										</Table.Cell>
										<Table.Cell class="ta-end">{formatNumber(b.shipments)}</Table.Cell>
										<Table.Cell class="ta-end">{formatNumber(b.delivered)}</Table.Cell>
										<Table.Cell class="ta-end">{formatNumber(b.failed)}</Table.Cell>
										<Table.Cell class="ta-end">{b.rate.toFixed(1)}%</Table.Cell>
										<Table.Cell class="ta-end b">
											<span class="amount">
												<bdi>{formatNumber(b.cod)}</bdi><span class="cur">ج.م</span>
											</span>
										</Table.Cell>
									</Table.Row>
								{:else}
									<Table.Row>
										<Table.Cell colspan={6}>
											<div class="empty">لا توجد بيانات فروع في هذه الفترة.</div>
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
						<h3>أعلى المناطق وجهة</h3>
						<div class="r"><span class="tag">حسب الوجهة</span></div>
					</Card.Header>
					<Card.Content>
						<div class="tiny muted" style="margin-bottom:8px">
							النسبة من مجموع شحنات أعلى 8 مناطق في الفترة، لا من كل الشحنات.
						</div>
						<div style="display:flex;flex-direction:column;gap:10px">
							{#each topAreas as a, i (a.name)}
								<div>
									<div style="display:flex;font-size:13px;margin-bottom:3px">
										<span>{a.name}</span>
										<span style="margin-inline-start:auto" class="b">{a.sharePct.toFixed(0)}%</span>
									</div>
									<div class="bar thin">
										<i
											style={`width:${Math.max(2, a.sharePct)}%;background:${areaColors[i % areaColors.length]}`}
										></i>
									</div>
								</div>
							{:else}
								<div class="empty">لا توجد شحنات في هذه الفترة.</div>
							{/each}
						</div>
					</Card.Content>
				</Card.Root>

				<Card.Root>
					<Card.Header>
						<h3>أعلى التجار</h3>
						<div class="r"></div>
					</Card.Header>
					<Card.Content class="p-0">
						<Table.Root>
							<Table.Header>
								<Table.Row>
									<Table.Head>التاجر</Table.Head>
									<Table.Head class="ta-end">شحنات</Table.Head>
									<Table.Head class="ta-end">مستحق حاليا (كل الفترات)</Table.Head>
									<Table.Head class="ta-end">معدل التسليم</Table.Head>
								</Table.Row>
							</Table.Header>
							<Table.Body>
								{#each r.merchants as m (m.id)}
									<Table.Row>
										<Table.Cell class="b">{m.name}</Table.Cell>
										<Table.Cell class="ta-end">{formatNumber(m.shipments)}</Table.Cell>
										<Table.Cell class="ta-end">
											<span class="amount">
												<bdi>{formatNumber(m.payable)}</bdi><span class="cur">ج.م</span>
											</span>
										</Table.Cell>
										<Table.Cell class="ta-end">{m.deliveryRate.toFixed(1)}%</Table.Cell>
									</Table.Row>
								{:else}
									<Table.Row>
										<Table.Cell colspan={4}>
											<div class="empty">لا توجد بيانات تجار.</div>
										</Table.Cell>
									</Table.Row>
								{/each}
							</Table.Body>
						</Table.Root>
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

<style>
	@media (max-width: 560px) {
		/* 14 date labels cannot share 320px; keep every other one */
		.r-xlabels span:nth-child(even):not(:last-child) {
			visibility: hidden;
		}
	}
	@media print {
		:global(.side),
		:global(.top),
		.no-print {
			display: none !important;
		}
		:global(.main) {
			margin: 0 !important;
		}
		:global(.page) {
			padding: 0 !important;
		}
	}
</style>
