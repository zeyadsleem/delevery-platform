<script lang="ts">
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import AppShell from '#lib/components/AppShell.svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { STATUS_META, statusLabel, type ShipmentStatus } from '#lib/status.ts';
	import { formatDateTime, formatNumber } from '#lib/format.ts';

	let { data }: PageProps = $props();
	const detail = $derived(data.detail);
	const s = $derived(detail.shipment);
	const recomputed = $derived(data.recomputed);
	const events = $derived(detail.events);

	const diff = $derived(recomputed ? recomputed.totalFee - s.totalFee : 0);
	const weightKg = $derived((s.weightGrams / 1000).toFixed(s.weightGrams % 1000 === 0 ? 0 : 1));

	function eventTitle(toStatus: string): string {
		if (toStatus in STATUS_META) return statusLabel(toStatus);
		return toStatus || 'تحديث';
	}

	function eventNode(toStatus: string): string {
		if (toStatus === 'delivered') return 'done';
		if (
			toStatus === 'failed_delivery' ||
			toStatus === 'returned_to_branch' ||
			toStatus === 'out_for_return' ||
			toStatus === 'cancelled'
		)
			return 'fail';
		return '';
	}
</script>

<svelte:head>
	<title>الشحنة {s.code} · شركة النور للتوصيل</title>
</svelte:head>

<AppShell title={`الشحنة ${s.code}`} crumb="التشغيل · الشحنات" active="dispatch">
	<div class="page">
		<div class="phead">
			<div>
				<h2>
					الشحنة <span class="code">{s.code}</span>
					<StatusPill status={s.status} />
				</h2>
				<div class="sub">
					{#if s.orderRef}مرجع الطلب <span class="code">{s.orderRef}</span> ·
					{/if}
					سُجّلت {formatDateTime(s.createdAt)} بواسطة {s.createdBy}
				</div>
			</div>
			<div class="act">
				<a
					class="btn"
					href={resolve('/t/[token]', { token: s.trackingToken })}
					target="_blank"
					rel="noopener"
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
							d="M9.6 2.6h3.8v3.8M13.4 2.6L7.4 8.6M6.6 4.4H3.2a.8.8 0 00-.8.8v7.6a.8.8 0 00.8.8h7.6a.8.8 0 00.8-.8V9.4"
						/>
					</svg>
					صفحة التتبع
				</a>
				{#if s.linehaulId}
					<a class="btn" href={resolve(`/admin/linehaul?id=${s.linehaulId}`)}>رحلة النقل</a>
				{/if}
				<a class="btn" href={resolve('/admin/dispatch')}>لوحة التوزيع</a>
			</div>
		</div>

		<div class="g4 grid" style="margin-bottom:12px">
			<div class="kpi">
				<div class="lab">الدفع عند الاستلام</div>
				<div class="val">{formatNumber(s.codAmount)}<span class="u">ج.م</span></div>
			</div>
			<div class="kpi">
				<div class="lab">إجمالي الرسوم المحتسبة</div>
				<div class="val">{formatNumber(s.totalFee)}<span class="u">ج.م</span></div>
			</div>
			<div class="kpi">
				<div class="lab">الوزن</div>
				<div class="val">{weightKg}<span class="u">كجم</span></div>
			</div>
			<div class="kpi">
				<div class="lab">محاولات التسليم</div>
				<div class="val">{formatNumber(s.attempts)}<span class="u">محاولة</span></div>
			</div>
		</div>

		<div class="split" style="margin-bottom:12px">
			<section class="card">
				<div class="card-hd">
					<h3>بيانات الشحنة</h3>
					<div class="r">
						<span class="tag">{detail.area?.city ?? ''} · {detail.area?.name ?? '—'}</span>
					</div>
				</div>
				<div class="card-bd">
					<div class="kv">
						<dt>التاجر</dt>
						<dd class="b">{detail.merchant?.name ?? '—'}</dd>
					</div>
					<div class="kv">
						<dt>المستلم</dt>
						<dd class="b">{s.recipientName}</dd>
					</div>
					<div class="kv">
						<dt>هاتف المستلم</dt>
						<dd dir="ltr">{s.recipientPhone}</dd>
					</div>
					<div class="kv">
						<dt>العنوان</dt>
						<dd>{s.recipientAddress || '—'}</dd>
					</div>
					<div class="kv">
						<dt>المنطقة</dt>
						<dd>{detail.area?.name ?? '—'} — {detail.area?.city ?? '—'}</dd>
					</div>
					<div class="kv">
						<dt>فرع الاستلام</dt>
						<dd>{detail.originBranch?.name ?? '—'}</dd>
					</div>
					<div class="kv">
						<dt>فرع الوجهة</dt>
						<dd>{detail.destBranch?.name ?? '—'}</dd>
					</div>
					<div class="kv">
						<dt>المندوب</dt>
						<dd>
							{detail.courier ? `${detail.courier.name} · ${detail.courier.phone}` : 'غير مُسند'}
						</dd>
					</div>
					<div class="kv">
						<dt>سبب التعذر</dt>
						<dd class="b">{s.failureReason || '—'}</dd>
					</div>
				</div>
			</section>

			<section class="card">
				<div class="card-hd">
					<h3>الأوقات</h3>
					<div class="r">
						<span class="tag">
							{s.status in STATUS_META ? STATUS_META[s.status as ShipmentStatus].label : s.status}
						</span>
					</div>
				</div>
				<div class="card-bd">
					<div class="kv">
						<dt>وقت التسجيل</dt>
						<dd>{formatDateTime(s.createdAt)}</dd>
					</div>
					<div class="kv">
						<dt>آخر تغيير للحالة</dt>
						<dd>{formatDateTime(s.statusChangedAt)}</dd>
					</div>
					<div class="kv">
						<dt>الاستلام من التاجر</dt>
						<dd>{s.pickedUpAt ? formatDateTime(s.pickedUpAt) : '—'}</dd>
					</div>
					<div class="kv">
						<dt>التسليم</dt>
						<dd class="b">{s.deliveredAt ? formatDateTime(s.deliveredAt) : '—'}</dd>
					</div>
					<div class="kv">
						<dt>رمز التتبع</dt>
						<dd><span class="code">{s.trackingToken}</span></dd>
					</div>
					{#if s.linehaulId}
						<div class="kv">
							<dt>رحلة النقل</dt>
							<dd>
								<a class="code" href={resolve(`/admin/linehaul?id=${s.linehaulId}`)}>
									{s.linehaulId}
								</a>
							</dd>
						</div>
					{/if}
				</div>
			</section>
		</div>

		{#if !recomputed}
			<div class="banner warn" role="status" style="margin-bottom:12px">
				<div>
					لا توجد تعريفة مسجلة حالياً لمنطقة {detail.area?.name ?? 'الشحنة'}، لذا تعذّرت إعادة حساب
					السعر.
				</div>
			</div>
		{:else if diff === 0 && s.codFee === recomputed.codFee && s.returnFee === recomputed.returnFee}
			<div class="banner ok" role="status" style="margin-bottom:12px">
				<div>لقطة السعر مطابقة للتعريفة الحالية لمنطقة {detail.area?.name ?? ''}.</div>
			</div>
		{:else}
			<div class="banner warn" role="status" style="margin-bottom:12px">
				<div>
					لقطة السعر تختلف عن التعريفة الحالية لمنطقة {detail.area?.name ?? ''} بفارق
					{formatNumber(diff)} ج.م في إجمالي الرسوم. الشحنة تحتفظ بالسعر المحتسب وقت الإنشاء.
				</div>
			</div>
		{/if}

		<div class="split" style="margin-bottom:12px;align-items:start">
			<section class="card">
				<div class="card-hd">
					<h3>لقطة السعر وقت الإنشاء</h3>
					<div class="r"><span class="tag">محفوظة مع الشحنة</span></div>
				</div>
				<div class="card-bd flush">
					<table class="tbl">
						<thead>
							<tr>
								<th>البند</th>
								<th class="ta-end">وقت الإنشاء (ج.م)</th>
								<th class="ta-end">التعريفة الحالية (ج.م)</th>
								<th class="ta-end">الفرق</th>
							</tr>
						</thead>
						<tbody>
							<tr>
								<td>
									أجرة التوصيل
									<span class="muted" style="font-size:11px;display:block">
										الأساسية + وزن إضافي {recomputed ? formatNumber(recomputed.extraKg) : '—'} كجم
									</span>
								</td>
								<td class="ta-end">{formatNumber(s.deliveryFee)}</td>
								<td class="ta-end">
									{recomputed ? formatNumber(recomputed.baseFee + recomputed.weightFee) : '—'}
								</td>
								<td class="ta-end">
									{recomputed
										? formatNumber(recomputed.baseFee + recomputed.weightFee - s.deliveryFee)
										: '—'}
								</td>
							</tr>
							<tr>
								<td>
									عمولة تحصيل COD
									<span class="muted" style="font-size:11px;display:block">
										{recomputed
											? `${formatNumber(recomputed.codFee)} ج.م من ${formatNumber(s.codAmount)} ج.م`
											: ''}
									</span>
								</td>
								<td class="ta-end">{formatNumber(s.codFee)}</td>
								<td class="ta-end">{recomputed ? formatNumber(recomputed.codFee) : '—'}</td>
								<td class="ta-end">
									{recomputed ? formatNumber(recomputed.codFee - s.codFee) : '—'}
								</td>
							</tr>
							<tr>
								<td>
									أجرة الإرجاع
									<span class="muted" style="font-size:11px;display:block">
										لا تدخل في إجمالي رسوم التوصيل
									</span>
								</td>
								<td class="ta-end">{formatNumber(s.returnFee)}</td>
								<td class="ta-end">{recomputed ? formatNumber(recomputed.returnFee) : '—'}</td>
								<td class="ta-end">
									{recomputed ? formatNumber(recomputed.returnFee - s.returnFee) : '—'}
								</td>
							</tr>
						</tbody>
						<tfoot>
							<tr>
								<td class="b">إجمالي الرسوم المحتسبة</td>
								<td class="ta-end b">{formatNumber(s.totalFee)}</td>
								<td class="ta-end b">{recomputed ? formatNumber(recomputed.totalFee) : '—'}</td>
								<td class="ta-end b">{recomputed ? formatNumber(diff) : '—'}</td>
							</tr>
						</tfoot>
					</table>
				</div>
			</section>

			<section class="card">
				<div class="card-hd">
					<h3>سجل الأحداث</h3>
					<div class="r"><span class="tag">{formatNumber(events.length)} حدث</span></div>
				</div>
				<div class="card-bd">
					{#if events.length === 0}
						<div class="empty">لا توجد أحداث مسجلة لهذه الشحنة.</div>
					{:else}
						<ul class="tl">
							{#each events as ev (ev.id)}
								<li>
									<span class="node {eventNode(ev.toStatus ?? '')}">
										{#if ev.toStatus === 'delivered'}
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
										{:else if eventNode(ev.toStatus ?? '') === 'fail'}
											<svg
												width="11"
												height="11"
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
										{:else}
											<svg
												width="11"
												height="11"
												viewBox="0 0 16 16"
												fill="none"
												stroke="currentColor"
												stroke-width="1.5"
												stroke-linecap="round"
												stroke-linejoin="round"
												aria-hidden="true"
											>
												<path d="M8 2.6a5.4 5.4 0 100 10.8 5.4 5.4 0 000-10.8zM8 5v3.2l2.2 1.4" />
											</svg>
										{/if}
									</span>
									<h4>
										{ev.toStatus ? eventTitle(ev.toStatus) : ev.type}
										{#if ev.fromStatus && ev.fromStatus !== ev.toStatus}
											<span class="muted" style="font-weight:400">
												· من {ev.fromStatus in STATUS_META
													? statusLabel(ev.fromStatus)
													: ev.fromStatus}
											</span>
										{/if}
									</h4>
									<div class="when">
										{ev.actorName} · {formatDateTime(ev.createdAt)}
									</div>
									{#if ev.note}<div class="note">{ev.note}</div>{/if}
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			</section>
		</div>
	</div>
</AppShell>
