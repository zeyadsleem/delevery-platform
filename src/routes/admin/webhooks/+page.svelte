<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';
	import AppShell from '#lib/components/AppShell.svelte';
	import { formatNumber, formatTime, relativeAge } from '#lib/format.ts';

	type FormState = {
		error?: string;
		ok?: boolean;
		message?: string;
		createdId?: string;
	} | null;
	let { data, form }: Omit<PageProps, 'form'> & { form: FormState } = $props();
	const f = $derived(form);

	const page = $derived(data);
	const endpoints = $derived(page.endpoints);
	const deliveries = $derived(page.deliveries);
	const selectedDelivery = $derived(
		deliveries.find((d) => d.id === (data.selectedId ?? '')) ?? deliveries[0] ?? null
	);

	const eventLabel: Record<string, string> = {
		'order.created': 'إنشاء طلب',
		'shipment.delivered': 'تم التسليم',
		'shipment.failed': 'تعذر التسليم',
		'shipment.returned': 'مرتجعة',
		'settlement.paid': 'دفع تسوية',
		'webhook.test': 'اختبار الاتصال'
	};
	const statusPill: Record<string, string> = {
		success: 'ok',
		failed: 'danger',
		rate_limited: 'warn',
		pending: 'warn'
	};
	const statusLabel: Record<string, string> = {
		success: 'نجح',
		failed: 'فشل',
		rate_limited: 'محدود',
		pending: 'معلق'
	};

	let createOpen = $state(false);
	let logOpen = $state(false);

	const closeCreate = () => {
		return async ({
			result,
			update
		}: {
			result: { type: string };
			update: () => Promise<void>;
		}) => {
			if (result.type === 'success') createOpen = false;
			await update();
		};
	};
</script>

<svelte:head>
	<title>Webhooks · شركة النور للتوصيل</title>
</svelte:head>

<AppShell title="Webhooks" crumb="النظام · التكامل" active="webhooks">
	<div class="page">
		<div class="phead">
			<div>
				<h2>Webhooks</h2>
				<div class="sub">إشعارات فورية لأنظمة التجار عند تغير حالة الشحنة</div>
			</div>
			<div class="act">
				<button class="btn" type="button" onclick={() => (logOpen = !logOpen)}>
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
							d="M1.8 8S4.2 3.8 8 3.8 14.2 8 14.2 8 11.8 12.2 8 12.2 1.8 8 1.8 8zM8 9.8a1.8 1.8 0 100-3.6 1.8 1.8 0 000 3.6z"
						/>
					</svg>
					{logOpen ? 'إخفاء السجل' : 'سجل الأحداث'}
				</button>
				<button class="btn pri" type="button" onclick={() => (createOpen = true)}>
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
					</svg> نقطة نهاية
				</button>
			</div>
		</div>

		{#if f?.error}
			<div class="banner danger" role="alert" style="margin-bottom:12px"><div>{f.error}</div></div>
		{:else if f?.ok && f?.message}
			<div class="banner ok" role="status" style="margin-bottom:12px"><div>{f.message}</div></div>
		{/if}

		{#if logOpen}
			<section class="card" style="margin-bottom:12px">
				<div class="card-hd">
					<h3>سجل الأحداث المدعومة</h3>
					<div class="r"><span class="tag">{page.events.length}</span></div>
				</div>
				<div class="card-bd">
					{#each page.events as ev (ev.key)}
						<div class="kv">
							<dt><span class="code">{ev.key}</span> — {ev.label}</dt>
							<dd style="margin-inline-start:auto">
								{formatNumber(endpoints.filter((e) => (e.events ?? []).includes(ev.key)).length)} نقطة
								نهاية
							</dd>
						</div>
					{/each}
				</div>
			</section>
		{/if}

		{#if endpoints.length === 0}
			<div class="card" style="margin-bottom:12px">
				<div class="card-bd"><div class="empty">لا توجد نقاط نهاية بعد. أضف أول ويبهوك.</div></div>
			</div>
		{/if}

		<div class="g3 grid" style="margin-bottom:12px">
			{#each endpoints as ep (ep.id)}
				<div class="card" style="padding:12px 13px">
					<div style="display:flex;align-items:center;gap:7px">
						<span class="b" style="font-size:12.5px">{ep.name}</span>
						<span style="margin-inline-start:auto">
							<span
								class="pill {ep.status === 'active'
									? 'ok'
									: ep.status === 'failing'
										? 'danger'
										: 'neutral'}"
							>
								{ep.status === 'active' ? 'نشط' : ep.status === 'failing' ? 'فشل' : 'معطل'}
							</span>
						</span>
					</div>
					<div
						class="code"
						style="font-size:10.5px;color:var(--ink-500);margin-top:5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"
						title={ep.url}
					>
						{ep.url}
					</div>
					<div style="display:flex;gap:4px;margin-top:8px;flex-wrap:wrap">
						{#each ep.events ?? [] as ev (ev)}
							<span class="tag mono">{ev}</span>
						{/each}
					</div>
					<div
						style="display:flex;align-items:center;gap:10px;margin-top:10px;padding-top:9px;border-top:1px solid var(--line);font-size:10.5px;color:var(--ink-500)"
					>
						<span>
							{#if ep.totalDeliveries > 0}
								نجاح <b style="color:var(--ink-800)">{ep.successRate.toFixed(1)}%</b>
								من {formatNumber(ep.totalDeliveries)} محاولة
							{:else}
								لا محاولات إرسال بعد
							{/if}
						</span>
						<span>آخر إرسال {ep.lastDeliveryAt ? relativeAge(ep.lastDeliveryAt) : '—'}</span>
					</div>
					<div style="display:flex;gap:6px;margin-top:9px">
						<form method="POST" action="?/test" use:enhance>
							<input type="hidden" name="id" value={ep.id} />
							<button class="btn sm" type="submit">اختبار</button>
						</form>
						<form method="POST" action="?/status" use:enhance>
							<input type="hidden" name="id" value={ep.id} />
							<input
								type="hidden"
								name="status"
								value={ep.status === 'active' ? 'disabled' : 'active'}
							/>
							<button class="btn sm" type="submit">
								{ep.status === 'active' ? 'تعطيل' : 'تفعيل'}
							</button>
						</form>
					</div>
				</div>
			{/each}
		</div>

		<div class="banner warn" style="margin-bottom:12px">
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
				<path d="M8 2.4l6 11H2zM8 6.4v3.2M8 11.4h.01" />
			</svg>
			<div>
				<b>سر التوقيع لا يظهر بعد الإنشاء.</b> التوقيع يستخدم للتحقق من كل طلب (<span class="code">
					X-Nour-Signature
				</span>)، وإذا فقد فأنشئ نقطة نهاية جديدة.
			</div>
		</div>

		<div
			style="margin:14px 20px 0;padding:10px 12px;border:1px solid var(--line-2);font-size:12px;line-height:1.7;color:var(--ink-700)"
		>
			<b>الطلبات تخرج من هذا النظام فعلًا.</b> كل صف أدناه طلب أُرسل إلى عنوان نقطة النهاية وموقّع بـ X-Nour-Signature،
			والرمز والمدة هما ما ردّ به الخادم. نقاط الاختبار المهيّأة في البيانات التجريبية تشير إلى صدى محلي
			على هذا الجهاز، فنجاحها يعني أن الطلب خرج ووصل إلى ذلك الصدى، لا أن خادم تاجر استلمه.
		</div>

		<div class="split">
			<div class="grid" style="gap:12px">
				<section class="card">
					<div class="card-hd">
						<h3>آخر المحاولات</h3>
						<span class="sub">
							يعرض {formatNumber(deliveries.length)} من أحدث المحاولات · الإجمالي المسجل
							{formatNumber(page.totalDeliveries)}
						</span>
						<div class="r"></div>
					</div>
					<div class="card-bd flush">
						<table class="tbl compact">
							<thead>
								<tr>
									<th style="width:60px">الوقت</th><th>الحدث</th><th class="w-code">الشحنة</th><th>
										نقطة النهاية
									</th>
									<th class="ta-center">المدة</th><th>النتيجة</th><th>ملاحظة</th><th class="w-act"
									></th>
								</tr>
							</thead>
							<tbody>
								{#each deliveries as d (d.id)}
									<tr class:selected={selectedDelivery?.id === d.id}>
										<td class="code">{formatTime(d.createdAt)}</td>
										<td>{eventLabel[d.eventType] ?? d.eventType}</td>
										<td class="code">{d.shipmentCode || '—'}</td>
										<td>{d.endpointName}</td>
										<td class="ta-center">{formatNumber(d.durationMs)}ms</td>
										<td>
											<span class="pill {statusPill[d.status] ?? 'warn'}">
												{statusLabel[d.status] ?? d.status}
											</span>
										</td>
										<td class="muted tiny">{d.note || '—'}</td>
										<td>
											<form method="POST" action="?/retry" use:enhance>
												<input type="hidden" name="id" value={d.id} />
												<button class="btn sm" type="submit" disabled={d.attempt >= 6}>
													إعادة
												</button>
											</form>
										</td>
									</tr>
								{:else}
									<tr><td colspan="8"><div class="empty">لا توجد محاولات تسليم بعد.</div></td></tr>
								{/each}
							</tbody>
						</table>
					</div>
				</section>
			</div>

			<div class="grid" style="gap:12px">
				<section class="card">
					<div class="card-hd">
						<h3>جسم الطلب</h3>
						<div class="r">
							{#if selectedDelivery?.payload}
								<button
									class="btn sm"
									type="button"
									aria-label="نسخ"
									onclick={() =>
										navigator.clipboard?.writeText(
											JSON.stringify(selectedDelivery.payload, null, 2)
										)}
								>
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
										<path d="M5.6 5.6h7v7h-7zM3.4 10.4V3.4h7" />
									</svg>
								</button>
							{/if}
						</div>
					</div>
					<div class="card-bd">
						{#if selectedDelivery?.payload}
							<div
								class="mono"
								style="direction:ltr;text-align:left;background:var(--surface-2);border:1px solid var(--line);border-radius:10px;padding:10px 11px;font-size:10.5px;line-height:1.7;color:var(--ink-700);white-space:pre-wrap;overflow:auto;"
							>
								{JSON.stringify(selectedDelivery.payload, null, 2)}
							</div>
						{:else}
							<div class="empty">لا يوجد جسم طلب لهذه المحاولة.</div>
						{/if}
					</div>
				</section>
				<section class="card">
					<div class="card-hd">
						<h3>إعادة المحاولة</h3>
						<div class="r"></div>
					</div>
					<div class="card-bd">
						<div style="display:flex;flex-direction:column">
							<div class="kv">
								<dt>الجدول</dt>
								<dd style="margin-inline-start:auto">تصاعدي</dd>
							</div>
							<div class="kv">
								<dt>الحد الأقصى</dt>
								<dd style="margin-inline-start:auto">6 محاولات</dd>
							</div>
							<div class="kv" style="border-bottom:0">
								<dt>المهلة</dt>
								<dd style="margin-inline-start:auto">10 ثوان</dd>
							</div>
						</div>
					</div>
				</section>
			</div>
		</div>
	</div>
	<div
		class="foot-note"
		style="padding:0 22px 18px;font-size:11px;color:var(--ink-400);text-align:center"
	>
		كل الأوقات بتوقيت القاهرة · البيانات المعروضة من قاعدة بيانات التشغيل
	</div>
</AppShell>

{#if createOpen}
	<div
		class="modal-backdrop"
		role="presentation"
		onclick={(e) => e.target === e.currentTarget && (createOpen = false)}
	>
		<div class="modal" role="dialog" aria-modal="true" aria-label="نقطة نهاية جديدة">
			<div class="modal-hd">
				<h3>نقطة نهاية جديدة</h3>
				<button class="btn sm" type="button" onclick={() => (createOpen = false)}>إغلاق</button>
			</div>
			<form method="POST" action="?/create" use:enhance={closeCreate}>
				<div class="modal-bd">
					<div class="form-grid">
						<div class="field full">
							<label class="lb" for="wh-name">الاسم</label>
							<div class="input">
								<input id="wh-name" name="name" required placeholder="orders.rhma.iq" />
							</div>
						</div>
						<div class="field full">
							<label class="lb" for="wh-url">الرابط (https)</label>
							<div class="input">
								<input
									id="wh-url"
									name="url"
									type="url"
									required
									placeholder="https://api.example.iq/hooks/nour"
									dir="ltr"
								/>
							</div>
						</div>
						<div class="field full">
							<div class="lb">الأحداث المشتركة</div>
							<div
								class="input"
								style="display:flex;flex-direction:column;gap:6px;padding:8px 10px"
							>
								{#each page.events as ev (ev.key)}
									<label style="display:flex;align-items:center;gap:8px;font-size:12px">
										<input
											type="checkbox"
											name="events"
											value={ev.key}
											checked={ev.key === 'shipment.delivered'}
										/>
										<span class="code">{ev.key}</span><span class="muted">{ev.label}</span>
									</label>
								{/each}
							</div>
						</div>
					</div>
				</div>
				<div class="modal-ft">
					<button class="btn" type="button" onclick={() => (createOpen = false)}>إلغاء</button>
					<button class="btn pri" type="submit">إنشاء نقطة النهاية</button>
				</div>
			</form>
		</div>
	</div>
{/if}
