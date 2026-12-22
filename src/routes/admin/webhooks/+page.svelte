<script lang="ts">
	import { Label } from '#lib/components/ui/label/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';
	import AppShell from '#lib/features/shell/AppShell.svelte';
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
	<title>Webhooks · وصل</title>
</svelte:head>

<AppShell title="Webhooks" crumb="النظام · التكامل" active="webhooks">
	<div class="page">
		<div class="phead">
			<div>
				<h2>Webhooks</h2>
			</div>
			<div class="act">
				<Button type="button" onclick={() => (logOpen = !logOpen)} variant="outline">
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
				</Button>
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
					</svg> نقطة نهاية
				</Button>
			</div>
		</div>

		{#if f?.error}
			<div class="banner danger" role="alert" style="margin-bottom:12px"><div>{f.error}</div></div>
		{:else if f?.ok && f?.message}
			<div class="banner ok" role="status" style="margin-bottom:12px"><div>{f.message}</div></div>
		{/if}

		{#if logOpen}
			<Card.Root style="margin-bottom:12px">
				<Card.Header>
					<h3>سجل الأحداث المدعومة</h3>
					<div class="r"><span class="tag">{page.events.length}</span></div>
				</Card.Header>
				<Card.Content>
					{#each page.events as ev (ev.key)}
						<div class="kv">
							<dt><span class="code">{ev.key}</span> — {ev.label}</dt>
							<dd style="margin-inline-start:auto">
								{formatNumber(endpoints.filter((e) => (e.events ?? []).includes(ev.key)).length)} نقطة
								نهاية
							</dd>
						</div>
					{/each}
				</Card.Content>
			</Card.Root>
		{/if}

		{#if endpoints.length === 0}
			<Card.Root style="margin-bottom:12px">
				<Card.Content>
					<div class="empty">لا توجد نقاط نهاية بعد. أضف أول ويبهوك.</div>
				</Card.Content>
			</Card.Root>
		{/if}

		<div class="g3 grid" style="margin-bottom:12px">
			{#each endpoints as ep (ep.id)}
				<Card.Root style="padding:12px 13px">
					<div style="display:flex;align-items:center;gap:7px">
						<span class="b" style="font-size:14px">{ep.name}</span>
						<span style="margin-inline-start:auto">
							<Badge
								variant="secondary"
								class="pill {ep.status === 'active'
									? 'ok'
									: ep.status === 'failing'
										? 'danger'
										: 'neutral'}"
							>
								{ep.status === 'active' ? 'نشط' : ep.status === 'failing' ? 'فشل' : 'معطل'}
							</Badge>
						</span>
					</div>
					<div
						class="code"
						style="font-size: 13px;color:var(--ink-500);margin-top:5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"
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
						style="display:flex;align-items:center;gap:10px;margin-top:10px;padding-top:9px;border-top:1px solid var(--line);font-size: 13px;color:var(--ink-500)"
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
							<Button type="submit" variant="outline" size="sm">اختبار</Button>
						</form>
						<form method="POST" action="?/status" use:enhance>
							<input type="hidden" name="id" value={ep.id} />
							<input
								type="hidden"
								name="status"
								value={ep.status === 'active' ? 'disabled' : 'active'}
							/>
							<Button type="submit" variant="outline" size="sm">
								{ep.status === 'active' ? 'تعطيل' : 'تفعيل'}
							</Button>
						</form>
					</div>
				</Card.Root>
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
					X-Wasl-Signature
				</span>)، وإذا فقد فأنشئ نقطة نهاية جديدة.
			</div>
		</div>

		<div
			style="margin:14px 20px 0;padding:10px 12px;border:1px solid var(--line-2);font-size:13px;line-height:1.7;color:var(--ink-700)"
		>
			كل صف طلب مُرسل فعليًا وموقّع بـ X-Wasl-Signature؛ نقاط الاختبار صدى محلي.
		</div>

		<div class="split">
			<div class="grid" style="gap:12px">
				<Card.Root>
					<Card.Header>
						<h3>آخر المحاولات</h3>
						<span class="sub">
							يعرض {formatNumber(deliveries.length)} من أحدث المحاولات · الإجمالي المسجل
							{formatNumber(page.totalDeliveries)}
						</span>
						<div class="r"></div>
					</Card.Header>
					<Card.Content class="p-0">
						<Table.Root>
							<Table.Header>
								<Table.Row>
									<Table.Head style="width:60px">الوقت</Table.Head><Table.Head>
										الحدث
									</Table.Head><Table.Head class="w-code">الشحنة</Table.Head><Table.Head>
										نقطة النهاية
									</Table.Head>
									<Table.Head class="ta-center">المدة</Table.Head><Table.Head>
										النتيجة
									</Table.Head><Table.Head>ملاحظة</Table.Head><Table.Head class="w-act"
									></Table.Head>
								</Table.Row>
							</Table.Header>
							<Table.Body>
								{#each deliveries as d (d.id)}
									<Table.Row class={[selectedDelivery?.id === d.id && 'selected']}>
										<Table.Cell class="code">{formatTime(d.createdAt)}</Table.Cell>
										<Table.Cell>{eventLabel[d.eventType] ?? d.eventType}</Table.Cell>
										<Table.Cell class="code">{d.shipmentCode || '—'}</Table.Cell>
										<Table.Cell>{d.endpointName}</Table.Cell>
										<Table.Cell class="ta-center">{formatNumber(d.durationMs)}ms</Table.Cell>
										<Table.Cell>
											<Badge variant="secondary" class="pill {statusPill[d.status] ?? 'warn'}">
												{statusLabel[d.status] ?? d.status}
											</Badge>
										</Table.Cell>
										<Table.Cell class="muted tiny">{d.note || '—'}</Table.Cell>
										<Table.Cell>
											<form method="POST" action="?/retry" use:enhance>
												<input type="hidden" name="id" value={d.id} />
												<Button type="submit" disabled={d.attempt >= 6} variant="outline" size="sm">
													إعادة
												</Button>
											</form>
										</Table.Cell>
									</Table.Row>
								{:else}
									<Table.Row>
										<Table.Cell colspan={8}>
											<div class="empty">لا توجد محاولات تسليم بعد.</div>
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
						<h3>جسم الطلب</h3>
						<div class="r">
							{#if selectedDelivery?.payload}
								<Button
									type="button"
									aria-label="نسخ"
									onclick={() =>
										navigator.clipboard?.writeText(
											JSON.stringify(selectedDelivery.payload, null, 2)
										)}
									variant="outline"
									size="sm"
								>
									navigator.clipboard?.writeText( JSON.stringify(selectedDelivery.payload, null, 2)
									)} >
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
								</Button>
							{/if}
						</div>
					</Card.Header>
					<Card.Content>
						{#if selectedDelivery?.payload}
							<div
								class="mono"
								style="direction:ltr;text-align:left;background:var(--surface-2);border:1px solid var(--line);border-radius:10px;padding:10px 11px;font-size: 13px;line-height:1.7;color:var(--ink-700);white-space:pre-wrap;overflow:auto;"
							>
								{JSON.stringify(selectedDelivery.payload, null, 2)}
							</div>
						{:else}
							<div class="empty">لا يوجد جسم طلب لهذه المحاولة.</div>
						{/if}
					</Card.Content>
				</Card.Root>
				<Card.Root>
					<Card.Header>
						<h3>إعادة المحاولة</h3>
						<div class="r"></div>
					</Card.Header>
					<Card.Content>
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

{#if createOpen}
	<div
		class="modal-backdrop"
		role="presentation"
		onclick={(e) => e.target === e.currentTarget && (createOpen = false)}
	>
		<div class="modal" role="dialog" aria-modal="true" aria-label="نقطة نهاية جديدة">
			<div class="modal-hd">
				<h3>نقطة نهاية جديدة</h3>
				<Button type="button" onclick={() => (createOpen = false)} variant="outline" size="sm">
					إغلاق
				</Button>
			</div>
			<form method="POST" action="?/create" use:enhance={closeCreate}>
				<div class="modal-bd">
					<div class="form-grid">
						<div class="field full">
							<Label for="wh-name" class="mb-1.5">الاسم</Label>
							<div class="input">
								<Input id="wh-name" name="name" required placeholder="orders.rhma.iq" />
							</div>
						</div>
						<div class="field full">
							<Label for="wh-url" class="mb-1.5">الرابط (https)</Label>
							<div class="input">
								<Input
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
									<label style="display:flex;align-items:center;gap:8px;font-size:13px">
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
					<Button type="button" onclick={() => (createOpen = false)} variant="outline">
						إلغاء
					</Button>
					<Button type="submit" variant="default">إنشاء نقطة النهاية</Button>
				</div>
			</form>
		</div>
	</div>
{/if}
