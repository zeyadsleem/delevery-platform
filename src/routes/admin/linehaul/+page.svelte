<script lang="ts">
	import { Label } from '#lib/components/ui/label/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import AppShell from '#lib/components/AppShell.svelte';
	import { formatDateTime, formatNumber, formatTime } from '#lib/format.ts';

	type FormState = { error?: string; ok?: boolean; message?: string } | null;
	let { data, form }: Omit<PageProps, 'form'> & { form: FormState } = $props();
	const f = $derived(form);

	const statusMeta: Record<string, { label: string; tone: string }> = {
		loading: { label: 'جاري التحميل', tone: 'warn' },
		in_transit: { label: 'في الطريق', tone: 'info' },
		arrived: { label: 'وصلت', tone: 'ok' },
		closed: { label: 'مغلقة', tone: 'neutral' },
		cancelled: { label: 'ملغاة', tone: 'danger' }
	};

	const detail = $derived(data.detail);
	const lh = $derived(detail?.linehaul ?? null);
	const items = $derived(detail?.items ?? []);
	const events = $derived(detail?.events ?? []);
	const status = $derived(lh?.status ?? '');
	const meta = $derived(statusMeta[status] ?? { label: status, tone: 'neutral' });
	const originCity = $derived((lh?.originName ?? '').replace(/^فرع\s+/, ''));
	const destCity = $derived((lh?.destName ?? '').replace(/^فرع\s+/, ''));
	const loadedCount = $derived(lh?.loadedCount ?? 0);
	const shipmentCount = $derived(lh?.shipmentCount ?? 0);
	const weightKg = $derived(((lh?.totalWeightG ?? 0) / 1000).toFixed(1));
	const lastDoneActor = $derived(
		[...events].reverse().find((e) => e.kind === 'done' && e.actorName)?.actorName ??
			lh?.createdByName ??
			'—'
	);

	function kg(grams: number): string {
		return (grams / 1000).toFixed(1);
	}

	function printManifest() {
		if (typeof window !== 'undefined') window.print();
	}
</script>

<svelte:head>
	<title>النقل بين الفروع · وصل</title>
</svelte:head>

<AppShell title="النقل بين الفروع" crumb="التشغيل · النقل" active="linehaul">
	<div class="page">
		<div class="phead">
			<div>
				<h2>
					{#if lh}
						رحلة {lh.code} · {originCity} ← {destCity}
					{:else}
						النقل بين الفروع
					{/if}
				</h2>
				<div class="sub">
					{#if lh}
						شاحنة واحدة · {formatNumber(shipmentCount)} شحنة · {lh.departedAt
							? `غادرت ${formatTime(lh.departedAt)}`
							: 'بانتظار المغادرة'} · الوصول التقديري {lh.expectedArrivalAt
							? formatDateTime(lh.expectedArrivalAt)
							: '—'}
					{:else}
						لا توجد رحلات نقل مسجلة بعد.
					{/if}
				</div>
			</div>
			<div class="act no-print">
				{#if lh}
					<Badge variant="secondary" class="pill {meta.tone}">{meta.label}</Badge>
					<Button type="button" onclick={printManifest} variant="outline">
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
						طباعة البيان
					</Button>
					{#if status === 'loading'}
						<form method="POST" action="?/depart">
							<input type="hidden" name="linehaulId" value={lh.id} />
							<Button type="submit" variant="default">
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
									<path d="M3.4 8.4l3 3 6.2-6.6" />
								</svg>
								إغلاق البيان ومغادرة
							</Button>
						</form>
					{:else if status === 'in_transit'}
						<form method="POST" action="?/arrive">
							<input type="hidden" name="linehaulId" value={lh.id} />
							<Button type="submit" variant="default">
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
									<path d="M3.4 8.4l3 3 6.2-6.6" />
								</svg>
								تسجيل الوصول
							</Button>
						</form>
					{:else if status === 'arrived'}
						<form method="POST" action="?/close">
							<input type="hidden" name="linehaulId" value={lh.id} />
							<Button type="submit" variant="default">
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
									<path d="M3.4 8.4l3 3 6.2-6.6" />
								</svg>
								إغلاق الرحلة
							</Button>
						</form>
					{/if}
				{/if}
			</div>
		</div>

		{#if f?.error}
			<div class="banner danger no-print" role="alert" style="margin-bottom:12px">
				<div>{f.error}</div>
			</div>
		{:else if f?.ok && f?.message}
			<div class="banner ok no-print" role="status" style="margin-bottom:12px">
				<div>{f.message}</div>
			</div>
		{/if}

		<div class="no-print" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px">
			{#each data.list as item (item.id)}
				<Button
					variant={lh?.id === item.id ? 'default' : 'outline'}
					href={resolve(`/admin/linehaul?id=${item.id}`)}
					aria-current={lh?.id === item.id ? 'page' : undefined}
					size="sm"
				>
					<span class="code">{item.code}</span>
					· {item.originName.replace(/^فرع\s+/, '')} ← {item.destName.replace(/^فرع\s+/, '')}
					<Badge variant="secondary" class="pill {statusMeta[item.status]?.tone ?? 'neutral'}">
						{statusMeta[item.status]?.label ?? item.status}
					</Badge>
				</Button>
			{/each}
			<details class="new-lh">
				<summary class="btn sm">+ نقلة جديدة</summary>
				<Card.Root class="new-lh-card">
					<Card.Header>
						<h3>إنشاء نقلة</h3>
					</Card.Header>
					<form method="POST" action="?/create" class="card-bd">
						<div class="form-grid">
							<div class="field">
								<Label for="lh-origin" class="mb-1.5">فرع المغادرة</Label>
								<div class="input">
									<select id="lh-origin" name="originBranchId" required>
										{#each data.branches as b (b.id)}
											<option value={b.id}>{b.name} · {b.city}</option>
										{/each}
									</select>
								</div>
							</div>
							<div class="field">
								<Label for="lh-dest" class="mb-1.5">فرع الوصول</Label>
								<div class="input">
									<select id="lh-dest" name="destBranchId" required>
										{#each data.branches as b (b.id)}
											<option value={b.id} selected={b.id === 'br_bsr'}>{b.name} · {b.city}</option>
										{/each}
									</select>
								</div>
							</div>
							<div class="field">
								<Label for="lh-plate" class="mb-1.5">رقم الشاحنة</Label>
								<div class="input">
									<Input id="lh-plate" name="truckPlate" required placeholder="BG-0000" />
								</div>
							</div>
							<div class="field">
								<Label for="lh-make" class="mb-1.5">نوع الشاحنة</Label>
								<div class="input">
									<Input id="lh-make" name="truckMake" placeholder="كيا K2700" />
								</div>
							</div>
							<div class="field">
								<Label for="lh-driver" class="mb-1.5">اسم السائق</Label>
								<div class="input">
									<Input id="lh-driver" name="driverName" required />
								</div>
							</div>
							<div class="field">
								<Label for="lh-seal" class="mb-1.5">رقم الشمع</Label>
								<div class="input">
									<Input id="lh-seal" name="sealNo" placeholder="SL-00000" />
								</div>
							</div>
							<div class="field">
								<Label for="lh-cap" class="mb-1.5">السعة (شحنة)</Label>
								<div class="input">
									<Input id="lh-cap" name="capacity" type="number" min={1} value="90" />
								</div>
							</div>
							<div class="field full" style="align-items:flex-end">
								<Button type="submit" variant="default">إنشاء النقلة</Button>
							</div>
						</div>
					</form>
				</Card.Root>
			</details>
		</div>

		{#if lh && detail}
			<Card.Root style="margin-bottom:12px">
				<Card.Content style="display:grid;grid-template-columns:repeat(5,1fr);gap:14px">
					<div>
						<div class="tiny muted">الشاحنة</div>
						<div class="b" style="font-size:14px;margin-top:2px">
							<span class="code">{lh.truckPlate}</span> · {lh.truckMake}
						</div>
					</div>
					<div>
						<div class="tiny muted">السائق</div>
						<div class="b" style="font-size:14px;margin-top:2px">{lh.driverName}</div>
					</div>
					<div>
						<div class="tiny muted">الحمولة</div>
						<div class="b" style="font-size:14px;margin-top:2px">
							{formatNumber(shipmentCount)} من {formatNumber(lh.capacity)} شحنة
						</div>
					</div>
					<div>
						<div class="tiny muted">الوزن</div>
						<div class="b" style="font-size:14px;margin-top:2px">
							<bdi>{weightKg}</bdi> كجم
						</div>
					</div>
					<div>
						<div class="tiny muted">رقم الشمع</div>
						<div class="b" style="font-size:14px;margin-top:2px">
							<span class="code">{lh.sealNo}</span>
						</div>
					</div>
				</Card.Content>
			</Card.Root>

			<div class="split">
				<div class="grid" style="gap:12px">
					<Card.Root>
						<Card.Header>
							<h3>بيان الشحنات</h3>
							<span class="sub">{formatNumber(loadedCount)} من {formatNumber(shipmentCount)}</span>
							<div class="r">
								{#if status === 'loading'}
									<form method="POST" action="?/scan" class="scan-form no-print">
										<input type="hidden" name="linehaulId" value={lh.id} />
										<Input
											name="code"
											placeholder="امسح الباركود أو اكتب الكود…"
											aria-label="مسح الباركود"
											required
										/>
										<button class="tag" type="submit">
											مسح الباركود
											<svg
												width="12"
												height="12"
												viewBox="0 0 16 16"
												fill="none"
												stroke="currentColor"
												stroke-width="1.5"
												stroke-linecap="round"
												stroke-linejoin="round"
												aria-hidden="true"
											>
												<path
													d="M2.6 6V3.4h2.8M13.4 6V3.4h-2.8M2.6 10v2.6h2.8M13.4 10v2.6h-2.8M5.6 8h4.8"
												/>
											</svg>
										</button>
									</form>
								{:else}
									<span class="tag">
										مسح الباركود
										<svg
											width="12"
											height="12"
											viewBox="0 0 16 16"
											fill="none"
											stroke="currentColor"
											stroke-width="1.5"
											stroke-linecap="round"
											stroke-linejoin="round"
											aria-hidden="true"
										>
											<path
												d="M2.6 6V3.4h2.8M13.4 6V3.4h-2.8M2.6 10v2.6h2.8M13.4 10v2.6h-2.8M5.6 8h4.8"
											/>
										</svg>
									</span>
								{/if}
							</div>
						</Card.Header>
						<Card.Content class="p-0">
							<Table.Root>
								<Table.Header>
									<Table.Row>
										<Table.Head style="width:34px">
											<input
												type="checkbox"
												checked={loadedCount > 0 && loadedCount === shipmentCount}
												disabled
												aria-label="حالة التحميل"
												style="accent-color:var(--primary)"
											/>
										</Table.Head>
										<Table.Head class="w-code">الكود</Table.Head>
										<Table.Head>التاجر</Table.Head>
										<Table.Head>الوجهة</Table.Head>
										<Table.Head class="ta-end">تحصيل</Table.Head>
										<Table.Head class="ta-end">الوزن</Table.Head>
										<Table.Head class="ta-center">مشحون</Table.Head>
										{#if status === 'loading'}<Table.Head class="ta-center no-print">
												حذف
											</Table.Head>{/if}
									</Table.Row>
								</Table.Header>
								<Table.Body>
									{#each items as item (item.shipmentId)}
										<Table.Row>
											<Table.Cell>
												{#if status === 'loading'}
													<form method="POST" action="?/load">
														<input type="hidden" name="linehaulId" value={lh.id} />
														<input type="hidden" name="shipmentId" value={item.shipmentId} />
														<input
															type="checkbox"
															name="loaded"
															value="1"
															checked={item.loaded}
															onchange={(e) => e.currentTarget.form?.requestSubmit()}
															aria-label={`تحميل الشحنة ${item.code}`}
															style="accent-color:var(--primary)"
														/>
													</form>
												{:else}
													<input
														type="checkbox"
														checked={item.loaded}
														disabled
														aria-label={`حالة تحميل الشحنة ${item.code}`}
														style="accent-color:var(--primary)"
													/>
												{/if}
											</Table.Cell>
											<Table.Cell>
												<a class="code" href={resolve('/shipment/[code]', { code: item.code })}>
													{item.code}
												</a>
											</Table.Cell>
											<Table.Cell>{item.merchantName}</Table.Cell>
											<Table.Cell class="muted">{item.destLabel}</Table.Cell>
											<Table.Cell class="ta-end">
												<span class="amount">
													<bdi>{formatNumber(item.codAmount)}</bdi><span class="cur">ج.م</span>
												</span>
											</Table.Cell>
											<Table.Cell class="ta-end">{kg(item.weightGrams)} كجم</Table.Cell>
											<Table.Cell class="ta-center">
												{#if item.loaded}
													<Badge variant="secondary" class="pill ok">تم</Badge>
												{:else}
													<Badge variant="secondary" class="pill warn">معلق</Badge>
												{/if}
											</Table.Cell>
											{#if status === 'loading'}
												<Table.Cell class="ta-center no-print">
													<form method="POST" action="?/remove">
														<input type="hidden" name="linehaulId" value={lh.id} />
														<input type="hidden" name="shipmentId" value={item.shipmentId} />
														<button
															class="iconbtn"
															type="submit"
															title={`إزالة ${item.code}`}
															aria-label={`إزالة ${item.code} من البيان`}
														>
															×
														</button>
													</form>
												</Table.Cell>
											{/if}
										</Table.Row>
									{:else}
										<Table.Row>
											<Table.Cell colspan={status === 'loading' ? 8 : 7}>
												<div class="empty">البيان فارغ — أضف شحنات من القائمة أدناه.</div>
											</Table.Cell>
										</Table.Row>
									{/each}
								</Table.Body>
							</Table.Root>
						</Card.Content>
					</Card.Root>

					{#if status === 'loading'}
						<Card.Root class="no-print">
							<Card.Header>
								<h3>شحنات جاهزة للإضافة</h3>
								<span class="sub">
									{formatNumber(data.available.length)} شحنة على مسار {originCity} ← {destCity}
								</span>
							</Card.Header>
							{#if data.available.length}}
								<form method="POST" action="?/add">
									<input type="hidden" name="linehaulId" value={lh.id} />
									<Card.Content class="p-0">
										<Table.Root>
											<Table.Header>
												<Table.Row>
													<Table.Head style="width:34px"></Table.Head>
													<Table.Head class="w-code">الكود</Table.Head>
													<Table.Head>التاجر</Table.Head>
													<Table.Head>الوجهة</Table.Head>
													<Table.Head class="ta-end">تحصيل</Table.Head>
													<Table.Head class="ta-end">الوزن</Table.Head>
												</Table.Row>
											</Table.Header>
											<Table.Body>
												{#each data.available as item (item.shipmentId)}
													<Table.Row>
														<Table.Cell>
															<input
																type="checkbox"
																name="shipmentIds"
																value={item.shipmentId}
																aria-label={`إضافة ${item.code}`}
																style="accent-color:var(--primary)"
															/>
														</Table.Cell>
														<Table.Cell>
															<a
																class="code"
																href={resolve('/shipment/[code]', { code: item.code })}
															>
																{item.code}
															</a>
														</Table.Cell>
														<Table.Cell>{item.merchantName}</Table.Cell>
														<Table.Cell class="muted">{item.destLabel}</Table.Cell>
														<Table.Cell class="ta-end">
															<span class="amount">
																<bdi>{formatNumber(item.codAmount)}</bdi><span class="cur">
																	ج.م
																</span>
															</span>
														</Table.Cell>
														<Table.Cell class="ta-end">{kg(item.weightGrams)} كجم</Table.Cell>
													</Table.Row>
												{/each}
											</Table.Body>
										</Table.Root>
									</Card.Content>
									<div class="card-foot">
										<Button type="submit" variant="default">إضافة المحدد إلى البيان</Button>
									</div>
								</form>
							{:else}
								<Card.Content>
									<div class="empty">
										لا توجد شحنات جاهزة على مسار {originCity} ← {destCity} حاليا.
									</div>
								</Card.Content>
							{/if}
						</Card.Root>
					{/if}
				</div>

				<div class="grid" style="gap:12px">
					<Card.Root>
						<Card.Header>
							<h3>إجماليات الرحلة</h3>
							<div class="r"><span class="tag">{lh.code}</span></div>
						</Card.Header>
						<Card.Content>
							<div style="display:flex;flex-direction:column">
								<div class="kv">
									<dt>عدد الشحنات</dt>
									<dd style="margin-inline-start:auto" class="b">
										{formatNumber(shipmentCount)}
									</dd>
								</div>
								<div class="kv">
									<dt>إجمالي التحصيل</dt>
									<dd style="margin-inline-start:auto" class="b">
										<span class="amount">
											<bdi>{formatNumber(lh.totalCod)}</bdi><span class="cur">ج.م</span>
										</span>
									</dd>
								</div>
								<div class="kv">
									<dt>إجمالي الوزن</dt>
									<dd style="margin-inline-start:auto" class="b">
										<bdi>{weightKg}</bdi> كجم
									</dd>
								</div>
								<div class="kv" style="border-bottom:0">
									<dt>رسوم النقل</dt>
									<dd style="margin-inline-start:auto" class="b">
										<span class="amount">
											<bdi>{formatNumber(lh.totalFees)}</bdi><span class="cur">ج.م</span>
										</span>
									</dd>
								</div>
							</div>
						</Card.Content>
					</Card.Root>

					<Card.Root>
						<Card.Header>
							<h3>مسار الرحلة</h3>
							<div class="r"></div>
						</Card.Header>
						<Card.Content>
							<ul class="tl">
								{#each events as ev (ev.id)}
									<li>
										<span class="node {ev.kind}">
											{#if ev.kind === 'done'}
												<svg
													width="12"
													height="12"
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
											{:else if ev.kind === 'now'}
												<svg
													width="12"
													height="12"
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
												</svg>
											{:else}
												<svg
													width="12"
													height="12"
													viewBox="0 0 16 16"
													fill="none"
													stroke="currentColor"
													stroke-width="1.5"
													stroke-linecap="round"
													stroke-linejoin="round"
													aria-hidden="true"
												>
													<path
														d="M8 14.5s4.5-4 4.5-7a4.5 4.5 0 10-9 0c0 3 4.5 7 4.5 7z M8 7.6a1.6 1.6 0 100-3.2 1.6 1.6 0 000 3.2z"
													/>
												</svg>
											{/if}
										</span>
										<h4>{ev.title}</h4>
										<div class="when">
											{ev.occurredAt ? formatDateTime(ev.occurredAt) : '—'}
											{#if ev.actorName}
												· {ev.actorName}
											{/if}
										</div>
										{#if ev.note}
											<div class="note">{ev.note}</div>
										{/if}
									</li>
								{:else}
									<li>
										<div class="empty">لا توجد أحداث مسجلة لهذه النقلة.</div>
									</li>
								{/each}
							</ul>
						</Card.Content>
					</Card.Root>

					<Card.Root>
						<Card.Header>
							<h3>تسليم واستلام</h3>
							<div class="r"></div>
						</Card.Header>
						<Card.Content>
							<div style="display:flex;gap:10px">
								<div style="flex:1">
									<div class="tiny muted">من سلم</div>
									<div style="border-bottom:1px dashed var(--line-2);height:34px"></div>
									<div class="tiny muted" style="margin-top:4px">{lastDoneActor}</div>
								</div>
								<div style="flex:1">
									<div class="tiny muted">المستلم</div>
									<div style="border-bottom:1px dashed var(--line-2);height:34px"></div>
									<div class="tiny muted" style="margin-top:4px">
										{lh.status === 'arrived' || lh.status === 'closed'
											? `مسؤول ${lh.destName}`
											: 'بانتظار الاستلام'}
									</div>
								</div>
							</div>
						</Card.Content>
					</Card.Root>
				</div>
			</div>
		{:else}
			<Card.Root>
				<Card.Content>
					<div class="empty">لا توجد رحلة محددة. أنشئ نقلة جديدة من الزر أعلاه.</div>
				</Card.Content>
			</Card.Root>
		{/if}
	</div>
	<div
		class="foot-note"
		style="padding:0 22px 18px;font-size: 13.5px;color:var(--ink-400);text-align:center"
	>
		بتوقيت القاهرة
	</div>
</AppShell>

<style>
	.scan-form {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.scan-form .input {
		height: 28px;
		font-size: 13.5px;
		width: 190px;
	}
	.new-lh {
		position: relative;
	}
	.new-lh > summary {
		list-style: none;
	}
	.new-lh > summary::-webkit-details-marker {
		display: none;
	}
	.new-lh-card {
		position: absolute;
		inset-inline-start: 0;
		top: 34px;
		z-index: 40;
		width: 560px;
		max-width: 86vw;
		box-shadow: var(--sh-2);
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
