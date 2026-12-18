<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import AppShell from '#lib/components/AppShell.svelte';
	import { formatNumber, formatTime } from '#lib/format.ts';

	type FormState = { error?: string; ok?: boolean; message?: string } | null;
	let { data, form }: Omit<PageProps, 'form'> & { form: FormState } = $props();
	const f = $derived(form);

	const page = $derived(data);
	const selected = $derived(page.selected);
	const items = $derived(page.items);
	const selectedId = $derived(selected?.id ?? '');

	const channelLabel: Record<string, string> = {
		sms: 'SMS',
		whatsapp: 'WhatsApp',
		webhook: 'Webhook'
	};
	const statusPill: Record<string, string> = { sent: 'ok', failed: 'danger', pending: 'warn' };
	const statusLabel: Record<string, string> = {
		sent: 'تم الإرسال',
		failed: 'فشل',
		pending: 'قيد الانتظار'
	};

	function filterHref(key: string): `/admin/notifications?${string}` {
		const id = selectedId ? `&id=${selectedId}` : '';
		return `/admin/notifications?filter=${key}${id}`;
	}
	function rowHref(id: string): `/admin/notifications?${string}` {
		return `/admin/notifications?filter=${page.filter}&id=${id}`;
	}
</script>

<svelte:head>
	<title>صندوق الرسائل · شركة النور للتوصيل</title>
</svelte:head>

<AppShell title="صندوق الرسائل" crumb="النظام · الرسائل" active="notifications">
	<div class="page">
		<div class="phead">
			<div>
				<h2>صندوق الرسائل</h2>
				<div class="sub">قناة الإرسال، عدد المحاولات، وآخر خطأ لكل رسالة</div>
			</div>
			<div class="act">
				<div class="seg">
					<a href={resolve(filterHref('all'))}>
						<button class={page.filter === 'all' ? 'on' : ''}>الكل</button>
					</a>
					<a href={resolve(filterHref('failed'))}>
						<button class={page.filter === 'failed' ? 'on' : ''}>فشل {page.counts.failed}</button>
					</a>
					<a href={resolve(filterHref('pending'))}>
						<button class={page.filter === 'pending' ? 'on' : ''}>
							قيد الانتظار {page.counts.pending}
						</button>
					</a>
					<a href={resolve(filterHref('sent'))}>
						<button class={page.filter === 'sent' ? 'on' : ''}>تم الإرسال</button>
					</a>
				</div>
				<form method="POST" action="?/resendAll" use:enhance>
					<button class="btn" type="submit" disabled={page.counts.failed === 0}>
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
							<path d="M13.2 8a5.2 5.2 0 11-1.6-3.7M13.4 2.6v3.2h-3.2" />
						</svg> إعادة الفاشل
					</button>
				</form>
			</div>
		</div>

		{#if f?.error}
			<div class="banner danger" role="alert" style="margin-bottom:12px"><div>{f.error}</div></div>
		{:else if f?.ok && f?.message}
			<div class="banner ok" role="status" style="margin-bottom:12px"><div>{f.message}</div></div>
		{/if}

		<div class="g4 grid" style="margin-bottom:12px">
			<div class="kpi">
				<div class="lab">رسائل اليوم</div>
				<div class="val">{formatNumber(page.kpis.today)}<span class="u">رسالة</span></div>
				<div class="foot">
					<span class="delta {page.kpis.todayDeltaPct >= 0 ? 'up' : 'down'}" dir="ltr">
						{page.kpis.todayDeltaPct >= 0 ? '▲' : '▼'}
						{Math.abs(page.kpis.todayDeltaPct).toFixed(1)}%
					</span>
				</div>
			</div>
			<div class="kpi">
				<div class="lab">تم الإرسال</div>
				<div class="val">{formatNumber(page.kpis.sentToday)}<span class="u">رسالة</span></div>
				<div class="foot">
					<span class="delta up" dir="ltr">▲ {page.kpis.sentRate.toFixed(1)}%</span><span>
						نسبة النجاح
					</span>
				</div>
			</div>
			<div class="kpi">
				<div class="lab">فشل نهائي</div>
				<div class="val">{formatNumber(page.kpis.failed)}<span class="u">رسالة</span></div>
				<div class="foot">
					<span class="delta {page.kpis.failedDelta > 0 ? 'down' : 'flat'}" dir="ltr">
						• {page.kpis.failedDelta}
					</span><span>عن أمس</span>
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
						<path d="M8 2.6a5.4 5.4 0 100 10.8 5.4 5.4 0 000-10.8zM8 5v3.2l2.2 1.4" />
					</svg><span>قيد الانتظار</span>
				</div>
				<div class="val">{formatNumber(page.kpis.pending)}<span class="u">رسالة</span></div>
				<div class="foot"></div>
			</div>
		</div>

		<div class="split">
			<div class="grid" style="gap:12px">
				<section class="card">
					<div class="card-hd">
						<h3>الرسائل</h3>
						<span class="sub">{formatNumber(items.length)} من {formatNumber(page.total)}</span>
						<div class="r"></div>
					</div>
					<div class="card-bd flush">
						<table class="tbl compact">
							<thead>
								<tr>
									<th style="width:60px">الوقت</th><th>القناة</th><th>المستلم</th><th>القالب</th>
									<th>الحالة</th><th class="ta-center">المحاولات</th><th>آخر خطأ</th><th
										class="w-act"
									></th>
								</tr>
							</thead>
							<tbody>
								{#each items as n (n.id)}
									<tr class:selected={n.id === selectedId}>
										<td class="code">{formatTime(n.createdAt)}</td>
										<td><span class="tag">{channelLabel[n.channel] ?? n.channel}</span></td>
										<td>
											<div class="cell-2">
												<div class="avatar sm a6">{n.recipientName.slice(0, 1) || '؟'}</div>
												<div class="txt">
													<b>{n.recipientName || '—'}</b><span class="code">{n.recipient}</span>
												</div>
											</div>
										</td>
										<td>{n.templateName}</td>
										<td>
											<span class="pill {statusPill[n.status]}">{statusLabel[n.status]}</span>
										</td>
										<td class="ta-center">{n.attempts}</td>
										<td class="muted tiny">{n.lastError ?? '—'}</td>
										<td>
											<a class="btn sm" href={resolve(rowHref(n.id))} aria-label="تفاصيل الرسالة">
												عرض
											</a>
										</td>
									</tr>
								{:else}
									<tr>
										<td colspan="8"><div class="empty">لا توجد رسائل في هذا التصنيف.</div></td>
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
						<h3>تفصيل الرسالة</h3>
						<div class="r"></div>
					</div>
					<div class="card-bd">
						{#if selected}
							<div style="display:flex;align-items:center;gap:7px">
								<span class="code" style="font-size:11.5px">{selected.msgId}</span>
								<span class="tag">{channelLabel[selected.channel] ?? selected.channel}</span>
								<span style="margin-inline-start:auto">
									<span class="pill {statusPill[selected.status]}">
										{statusLabel[selected.status]}
									</span>
								</span>
							</div>
							<div style="margin-top:9px">
								<div class="tiny muted">النص المرسل</div>
								<div
									style="font-size:12px;line-height:1.7;background:var(--surface-2);border:1px solid var(--line);
       border-radius:10px;padding:9px 11px;margin-top:4px;white-space:pre-wrap"
								>
									{selected.body}
								</div>
							</div>
							<div style="margin-top:10px">
								<div class="tiny muted">سجل المحاولات</div>
								{#if page.attempts.length === 0}
									<div class="tiny muted" style="margin-top:6px">لا توجد محاولات مسجلة بعد.</div>
								{:else}
									<ul class="tl" style="margin-top:7px">
										{#each page.attempts as a (a.id)}
											<li>
												<span
													class="node {a.status === 'success'
														? 'done'
														: a.status === 'failed'
															? 'fail'
															: ''}"
												>
													{#if a.status === 'success'}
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
													{:else if a.status === 'failed'}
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
															<path
																d="M8 2.6a5.4 5.4 0 100 10.8 5.4 5.4 0 000-10.8zM8 5v3.2l2.2 1.4"
															/>
														</svg>
													{/if}
												</span>
												<h4>
													{a.status === 'success'
														? 'تم الإرسال'
														: a.status === 'failed'
															? 'فشل'
															: 'قيد الانتظار'}
													{a.error ? ` · ${a.error}` : ''}
												</h4>
												<div class="when">
													<bdi>{formatTime(a.createdAt)}</bdi> · محاولة {a.attemptNo}
													{#if a.response}
														· {a.response}{/if}
												</div>
											</li>
										{/each}
									</ul>
								{/if}
							</div>
							{#if selected.status !== 'sent'}
								<form method="POST" action="?/resend" use:enhance style="margin-top:10px">
									<input type="hidden" name="id" value={selected.id} />
									<button class="btn sm pri" type="submit">إعادة إرسال هذه الرسالة</button>
								</form>
							{/if}
						{:else}
							<div class="empty">اختر رسالة من القائمة لعرض تفاصيلها.</div>
						{/if}
					</div>
				</section>
				<section class="card">
					<div class="card-hd">
						<h3>قنوات الإرسال</h3>
						<div class="r"><span class="tag">{page.channels.length}</span></div>
					</div>
					<div class="card-bd">
						{#each page.channels as c (c.key)}
							<div class="kv">
								<dt>{c.label}</dt>
								<dd style="margin-inline-start:auto">
									<span
										class="pill {c.status === 'ok'
											? 'ok'
											: c.status === 'warn'
												? 'warn'
												: 'danger'}"
									>
										{c.status === 'ok' ? 'مفعل' : c.status === 'warn' ? 'قيد الانتظار' : 'فشل جزئي'}
									</span>
								</dd>
							</div>
						{/each}
					</div>
				</section>
			</div>
		</div>
	</div>
	<div
		class="foot-note"
		style="padding:0 22px 18px;font-size:11px;color:var(--ink-400);text-align:center"
	>
		كل الأوقات بتوقيت بغداد (UTC+3) · البيانات المعروضة من قاعدة بيانات التشغيل
	</div>
</AppShell>
