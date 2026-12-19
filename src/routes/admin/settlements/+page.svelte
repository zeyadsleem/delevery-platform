<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import AppShell from '#lib/components/AppShell.svelte';
	import { formatDateTime, formatNumber } from '#lib/format.ts';

	type FormState = { error?: string; ok?: boolean; message?: string; createdId?: string } | null;
	let { data, form }: Omit<PageProps, 'form'> & { form: FormState } = $props();
	const f = $derived(form);

	const items = $derived(data.items);
	const counts = $derived(data.counts);
	const status = $derived(data.status);
	const createdId = $derived(f?.createdId ?? '');

	const filters = $derived([
		{ key: 'all', label: 'الكل', count: counts.all },
		{ key: 'draft', label: 'مسودة', count: counts.draft },
		{ key: 'approved', label: 'معتمدة', count: counts.approved },
		{ key: 'paid', label: 'مدفوعة', count: counts.paid }
	]);

	const statusLabel: Record<string, string> = {
		draft: 'مسودة',
		approved: 'معتمدة',
		paid: 'مدفوعة'
	};
	const statusTone: Record<string, string> = {
		draft: 'warn',
		approved: 'info',
		paid: 'ok'
	};

	let createOpen = $state(false);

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

	const totals = $derived({
		shipments: items.reduce((s, r) => s + r.shipmentCount, 0),
		cod: items.reduce((s, r) => s + r.codCollected, 0),
		fees: items.reduce((s, r) => s + r.fees, 0),
		net: items.reduce((s, r) => s + r.netPayable, 0)
	});
</script>

<svelte:head>
	<title>إقفال الورديات والتسويات · شركة النور للتوصيل</title>
</svelte:head>

<AppShell title="إقفال الورديات والتسويات" crumb="المال · التسويات" active="settlements">
	<div class="page">
		<div class="phead">
			<div>
				<h2>إقفال الورديات والتسويات</h2>
				<div class="sub">
					تسوية تحصيلات الدفع عند الاستلام مع التجار: إنشاء، اعتماد، ثم دفع وترحيل القيد المحاسبي
				</div>
			</div>
			<div class="act">
				<div class="seg">
					{#each filters as ft (ft.key)}
						<a
							href={resolve(
								ft.key === 'all' ? '/admin/settlements' : `/admin/settlements?status=${ft.key}`
							)}
						>
							<button class={status === ft.key ? 'on' : ''}>
								{ft.label}
								{formatNumber(ft.count)}
							</button>
						</a>
					{/each}
				</div>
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
					</svg>
					تسوية جديدة
				</button>
			</div>
		</div>

		{#if f?.error}
			<div class="banner danger" role="alert" style="margin-bottom:12px"><div>{f.error}</div></div>
		{:else if f?.ok && f?.message}
			<div class="banner ok" role="status" style="margin-bottom:12px"><div>{f.message}</div></div>
		{/if}

		<div class="g4 grid" style="margin-bottom:12px">
			<!-- KPIs sum the rows below, so under a status filter they are that filter's totals -->
			<div class="kpi">
				<div class="lab">عدد التسويات المعروضة</div>
				<div class="val">{formatNumber(items.length)}<span class="u">تسوية</span></div>
				<div class="foot">{status === 'all' ? 'كل الحالات' : (statusLabel[status] ?? status)}</div>
			</div>
			<div class="kpi">
				<div class="lab">شحنات التسويات المعروضة</div>
				<div class="val">{formatNumber(totals.shipments)}<span class="u">شحنة</span></div>
			</div>
			<div class="kpi">
				<div class="lab">تحصيل التسويات المعروضة</div>
				<div class="val">{formatNumber(totals.cod)}<span class="u">ج.م</span></div>
				<div class="foot">رسومها {formatNumber(totals.fees)} ج.م</div>
			</div>
			<div class="kpi brand">
				<div class="lab">صافي التسويات المعروضة</div>
				<div class="val">{formatNumber(totals.net)}<span class="u">ج.م</span></div>
				<div class="foot">يشمل المدفوع وغير المدفوع حسب التصفية</div>
			</div>
		</div>

		<section class="card">
			<div class="card-hd">
				<h3>قائمة التسويات</h3>
				<div class="r"><span class="tag">{formatNumber(items.length)} سجل</span></div>
			</div>
			<div class="card-bd flush">
				<table class="tbl">
					<thead>
						<tr>
							<th>الكود</th>
							<th>التاجر</th>
							<th>الفترة</th>
							<th class="ta-end">الشحنات</th>
							<th class="ta-end">التحصيل</th>
							<th class="ta-end">الرسوم</th>
							<th class="ta-end">الصافي</th>
							<th>الحالة</th>
							<th>إجراء</th>
						</tr>
					</thead>
					<tbody>
						{#each items as s (s.id)}
							<tr class={s.id === createdId ? 'selected' : ''}>
								<td>
									<a class="code" href={resolve('/settlement/[id]', { id: s.id })}>{s.code}</a>
								</td>
								<td>{s.merchantName}</td>
								<td>{formatDateTime(s.periodStart)} ← {formatDateTime(s.periodEnd)}</td>
								<td class="ta-end">{formatNumber(s.shipmentCount)}</td>
								<td class="ta-end">{formatNumber(s.codCollected)}</td>
								<td class="ta-end">{formatNumber(s.fees)}</td>
								<td class="ta-end b">{formatNumber(s.netPayable)}</td>
								<td>
									<span class="pill {statusTone[s.status] ?? 'neutral'}">
										{statusLabel[s.status] ?? s.status}
									</span>
								</td>
								<td>
									<div style="display:flex;align-items:center;gap:6px">
										{#if s.status === 'draft'}
											<form method="POST" action="?/approve" use:enhance>
												<input type="hidden" name="id" value={s.id} />
												<button class="btn sm" type="submit">اعتماد</button>
											</form>
										{:else if s.status === 'approved'}
											<form method="POST" action="?/pay" use:enhance>
												<input type="hidden" name="id" value={s.id} />
												<button class="btn sm pri" type="submit">دفع</button>
											</form>
										{/if}
										<a class="btn sm" href={resolve('/settlement/[id]', { id: s.id })}>تفاصيل</a>
									</div>
								</td>
							</tr>
						{:else}
							<tr>
								<td colspan="9" class="muted" style="text-align:center;padding:22px">
									لا توجد تسويات مطابقة. أنشئ تسوية جديدة من زر «تسوية جديدة».
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	</div>

	{#if createOpen}
		<div
			class="modal-backdrop"
			role="presentation"
			onclick={(e) => e.target === e.currentTarget && (createOpen = false)}
		>
			<div class="modal" role="dialog" aria-modal="true" aria-label="تسوية جديدة">
				<div class="modal-hd">
					<h3>تسوية جديدة</h3>
					<button class="btn sm" type="button" onclick={() => (createOpen = false)}>إغلاق</button>
				</div>
				<form method="POST" action="?/generate" use:enhance={closeCreate}>
					<div class="modal-bd">
						<div class="form-grid">
							<div class="field full">
								<label class="lb" for="stl-merchant">التاجر</label>
								<div class="input">
									<select id="stl-merchant" name="merchantId" required>
										<option value="" disabled selected>اختر التاجر</option>
										{#each data.merchants as m (m.id)}
											<option value={m.id}>{m.name}</option>
										{/each}
									</select>
								</div>
							</div>
							<div class="field full">
								<label class="lb" for="stl-days">آخر عدد أيام (تنتهي الفترة الآن)</label>
								<div class="input">
									<input
										id="stl-days"
										name="days"
										type="number"
										min="1"
										max="90"
										step="1"
										value="7"
										required
									/>
								</div>
								<div class="hint">
									الشحنات المسلمة تدخل في الفترة التي لم تتم تسويتها بعد، بسعر اللقطة المحفوظ مع كل شحنة.
								</div>
							</div>
						</div>
					</div>
					<div class="modal-ft">
						<button class="btn" type="button" onclick={() => (createOpen = false)}>إلغاء</button>
						<button class="btn pri" type="submit">إنشاء مسودة التسوية</button>
					</div>
				</form>
			</div>
		</div>
	{/if}
</AppShell>
