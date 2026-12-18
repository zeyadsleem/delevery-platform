<script lang="ts">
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
	const weightKg = $derived(Math.round((lh?.totalWeightG ?? 0) / 1000));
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
	<title>النقل بين الفروع · شركة النور للتوصيل</title>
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
							: 'بانتظار المغادرة'} · الوصول المتوقع {lh.expectedArrivalAt
							? formatTime(lh.expectedArrivalAt)
							: '—'}
					{:else}
						لا توجد رحلات نقل مسجلة بعد.
					{/if}
				</div>
			</div>
			<div class="act no-print">
				{#if lh}
					<span class="pill {meta.tone}">{meta.label}</span>
					<button class="btn" type="button" onclick={printManifest}>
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
					</button>
					{#if status === 'loading'}
						<form method="POST" action="?/depart">
							<input type="hidden" name="linehaulId" value={lh.id} />
							<button class="btn pri" type="submit">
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
							</button>
						</form>
					{:else if status === 'in_transit'}
						<form method="POST" action="?/arrive">
							<input type="hidden" name="linehaulId" value={lh.id} />
							<button class="btn pri" type="submit">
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
							</button>
						</form>
					{:else if status === 'arrived'}
						<form method="POST" action="?/close">
							<input type="hidden" name="linehaulId" value={lh.id} />
							<button class="btn pri" type="submit">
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
							</button>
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
				<a
					class="btn sm"
					class:pri={lh?.id === item.id}
					href={resolve(`/admin/linehaul?id=${item.id}`)}
					aria-current={lh?.id === item.id ? 'page' : undefined}
				>
					<span class="code">{item.code}</span>
					· {item.originName.replace(/^فرع\s+/, '')} ← {item.destName.replace(/^فرع\s+/, '')}
					<span class="pill {statusMeta[item.status]?.tone ?? 'neutral'}">
						{statusMeta[item.status]?.label ?? item.status}
					</span>
				</a>
			{/each}
			<details class="new-lh">
				<summary class="btn sm">+ نقلة جديدة</summary>
				<div class="card new-lh-card">
					<div class="card-hd">
						<h3>إنشاء نقلة</h3>
					</div>
					<form method="POST" action="?/create" class="card-bd">
						<div class="form-grid">
							<div class="field">
								<label class="lb" for="lh-origin">فرع المغادرة</label>
								<div class="input">
									<select id="lh-origin" name="originBranchId" required>
										{#each data.branches as b (b.id)}
											<option value={b.id}>{b.name} · {b.city}</option>
										{/each}
									</select>
								</div>
							</div>
							<div class="field">
								<label class="lb" for="lh-dest">فرع الوصول</label>
								<div class="input">
									<select id="lh-dest" name="destBranchId" required>
										{#each data.branches as b (b.id)}
											<option value={b.id} selected={b.id === 'br_bsr'}>{b.name} · {b.city}</option>
										{/each}
									</select>
								</div>
							</div>
							<div class="field">
								<label class="lb" for="lh-plate">رقم الشاحنة</label>
								<div class="input">
									<input id="lh-plate" name="truckPlate" required placeholder="BG-0000" />
								</div>
							</div>
							<div class="field">
								<label class="lb" for="lh-make">نوع الشاحنة</label>
								<div class="input">
									<input id="lh-make" name="truckMake" placeholder="كيا K2700" />
								</div>
							</div>
							<div class="field">
								<label class="lb" for="lh-driver">اسم السائق</label>
								<div class="input">
									<input id="lh-driver" name="driverName" required />
								</div>
							</div>
							<div class="field">
								<label class="lb" for="lh-seal">رقم الشمع</label>
								<div class="input">
									<input id="lh-seal" name="sealNo" placeholder="SL-00000" />
								</div>
							</div>
							<div class="field">
								<label class="lb" for="lh-cap">السعة (شحنة)</label>
								<div class="input">
									<input id="lh-cap" name="capacity" type="number" min="1" value="90" />
								</div>
							</div>
							<div class="field full" style="align-items:flex-end">
								<button class="btn pri" type="submit">إنشاء النقلة</button>
							</div>
						</div>
					</form>
				</div>
			</details>
		</div>

		{#if lh && detail}
			<div class="card" style="margin-bottom:12px">
				<div class="card-bd" style="display:grid;grid-template-columns:repeat(5,1fr);gap:14px">
					<div>
						<div class="tiny muted">الشاحنة</div>
						<div class="b" style="font-size:12.5px;margin-top:2px">
							<span class="code">{lh.truckPlate}</span> · {lh.truckMake}
						</div>
					</div>
					<div>
						<div class="tiny muted">السائق</div>
						<div class="b" style="font-size:12.5px;margin-top:2px">{lh.driverName}</div>
					</div>
					<div>
						<div class="tiny muted">الحمولة</div>
						<div class="b" style="font-size:12.5px;margin-top:2px">
							{formatNumber(shipmentCount)} من {formatNumber(lh.capacity)} شحنة
						</div>
					</div>
					<div>
						<div class="tiny muted">الوزن</div>
						<div class="b" style="font-size:12.5px;margin-top:2px">
							{formatNumber(weightKg)} كجم
						</div>
					</div>
					<div>
						<div class="tiny muted">رقم الشمع</div>
						<div class="b" style="font-size:12.5px;margin-top:2px">
							<span class="code">{lh.sealNo}</span>
						</div>
					</div>
				</div>
			</div>

			<div class="split">
				<div class="grid" style="gap:12px">
					<section class="card">
						<div class="card-hd">
							<h3>بيان الشحنات</h3>
							<span class="sub">{formatNumber(loadedCount)} من {formatNumber(shipmentCount)}</span>
							<div class="r">
								{#if status === 'loading'}
									<form method="POST" action="?/scan" class="scan-form no-print">
										<input type="hidden" name="linehaulId" value={lh.id} />
										<input
											name="code"
											class="input"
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
						</div>
						<div class="card-bd flush">
							<table class="tbl compact">
								<thead>
									<tr>
										<th style="width:34px">
											<input
												type="checkbox"
												checked={loadedCount > 0 && loadedCount === shipmentCount}
												disabled
												aria-label="حالة التحميل"
												style="accent-color:var(--primary)"
											/>
										</th>
										<th class="w-code">الكود</th>
										<th>التاجر</th>
										<th>الوجهة</th>
										<th class="ta-end">تحصيل</th>
										<th class="ta-end">الوزن</th>
										<th class="ta-center">مشحون</th>
										{#if status === 'loading'}<th class="ta-center no-print">حذف</th>{/if}
									</tr>
								</thead>
								<tbody>
									{#each items as item (item.shipmentId)}
										<tr>
											<td>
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
											</td>
											<td>
												<a class="code" href={resolve('/shipment/[code]', { code: item.code })}>
													{item.code}
												</a>
											</td>
											<td>{item.merchantName}</td>
											<td class="muted">{item.destLabel}</td>
											<td class="ta-end">
												<span class="amount">
													<bdi>{formatNumber(item.codAmount)}</bdi><span class="cur">د.ع</span>
												</span>
											</td>
											<td class="ta-end">{kg(item.weightGrams)} كجم</td>
											<td class="ta-center">
												{#if item.loaded}
													<span class="pill ok">تم</span>
												{:else}
													<span class="pill warn">معلق</span>
												{/if}
											</td>
											{#if status === 'loading'}
												<td class="ta-center no-print">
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
												</td>
											{/if}
										</tr>
									{:else}
										<tr>
											<td colspan={status === 'loading' ? 8 : 7}>
												<div class="empty">البيان فارغ — أضف شحنات من القائمة أدناه.</div>
											</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					</section>

					{#if status === 'loading'}
						<section class="card no-print">
							<div class="card-hd">
								<h3>شحنات جاهزة للإضافة</h3>
								<span class="sub">
									{formatNumber(data.available.length)} شحنة على مسار {originCity} ← {destCity}
								</span>
							</div>
							{#if data.available.length}}
								<form method="POST" action="?/add">
									<input type="hidden" name="linehaulId" value={lh.id} />
									<div class="card-bd flush">
										<table class="tbl compact">
											<thead>
												<tr>
													<th style="width:34px"></th>
													<th class="w-code">الكود</th>
													<th>التاجر</th>
													<th>الوجهة</th>
													<th class="ta-end">تحصيل</th>
													<th class="ta-end">الوزن</th>
												</tr>
											</thead>
											<tbody>
												{#each data.available as item (item.shipmentId)}
													<tr>
														<td>
															<input
																type="checkbox"
																name="shipmentIds"
																value={item.shipmentId}
																aria-label={`إضافة ${item.code}`}
																style="accent-color:var(--primary)"
															/>
														</td>
														<td>
															<a
																class="code"
																href={resolve('/shipment/[code]', { code: item.code })}
															>
																{item.code}
															</a>
														</td>
														<td>{item.merchantName}</td>
														<td class="muted">{item.destLabel}</td>
														<td class="ta-end">
															<span class="amount">
																<bdi>{formatNumber(item.codAmount)}</bdi><span class="cur">
																	د.ع
																</span>
															</span>
														</td>
														<td class="ta-end">{kg(item.weightGrams)} كجم</td>
													</tr>
												{/each}
											</tbody>
										</table>
									</div>
									<div class="card-foot">
										<button class="btn pri" type="submit">إضافة المحدد إلى البيان</button>
									</div>
								</form>
							{:else}
								<div class="card-bd">
									<div class="empty">
										لا توجد شحنات جاهزة على مسار {originCity} ← {destCity} حالياً.
									</div>
								</div>
							{/if}
						</section>
					{/if}
				</div>

				<div class="grid" style="gap:12px">
					<section class="card">
						<div class="card-hd">
							<h3>إجماليات الرحلة</h3>
							<div class="r"><span class="tag">{lh.code}</span></div>
						</div>
						<div class="card-bd">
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
											<bdi>{formatNumber(lh.totalCod)}</bdi><span class="cur">د.ع</span>
										</span>
									</dd>
								</div>
								<div class="kv">
									<dt>إجمالي الوزن</dt>
									<dd style="margin-inline-start:auto" class="b">
										{formatNumber(weightKg)} كجم
									</dd>
								</div>
								<div class="kv" style="border-bottom:0">
									<dt>رسوم النقل</dt>
									<dd style="margin-inline-start:auto" class="b">
										<span class="amount">
											<bdi>{formatNumber(lh.totalFees)}</bdi><span class="cur">د.ع</span>
										</span>
									</dd>
								</div>
							</div>
						</div>
					</section>

					<section class="card">
						<div class="card-hd">
							<h3>مسار الرحلة</h3>
							<div class="r"></div>
						</div>
						<div class="card-bd">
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
						</div>
					</section>

					<section class="card">
						<div class="card-hd">
							<h3>تسليم واستلام</h3>
							<div class="r"></div>
						</div>
						<div class="card-bd">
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
						</div>
					</section>
				</div>
			</div>
		{:else}
			<div class="card">
				<div class="card-bd">
					<div class="empty">لا توجد رحلة محددة. أنشئ نقلة جديدة من الزر أعلاه.</div>
				</div>
			</div>
		{/if}
	</div>
	<div
		class="foot-note"
		style="padding:0 22px 18px;font-size:11px;color:var(--ink-400);text-align:center"
	>
		كل الأوقات بتوقيت بغداد (UTC+3) · البيانات المعروضة من قاعدة بيانات التشغيل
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
		font-size: 11px;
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
