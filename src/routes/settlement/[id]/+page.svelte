<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import AppShell from '#lib/components/AppShell.svelte';
	import MerchantShell from '#lib/components/MerchantShell.svelte';
	import { formatDateTime, formatLongDateAr, formatNumber } from '#lib/format.ts';

	type FormState = { error?: string; ok?: boolean; message?: string; code?: string } | null;
	let { data, form }: Omit<PageProps, 'form'> & { form: FormState } = $props();
	const f = $derived(form);

	const detail = $derived(data.detail);
	const settlement = $derived(detail.settlement);
	const lines = $derived(detail.lines);
	const journal = $derived(detail.journal);
	const journalLines = $derived(data.journalLines);
	const isStaff = $derived(data.isStaff);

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

	const journalDebit = $derived(journalLines.reduce((s, l) => s + l.debit, 0));
	const journalCredit = $derived(journalLines.reduce((s, l) => s + l.credit, 0));
	const linesCod = $derived(lines.reduce((s, l) => s + l.cod, 0));
	const linesFee = $derived(lines.reduce((s, l) => s + l.fee, 0));
	const linesNet = $derived(lines.reduce((s, l) => s + l.net, 0));
</script>

<svelte:head>
	<title>التسوية {settlement.code} · شركة النور للتوصيل</title>
</svelte:head>

{#snippet content()}
	<div class="page">
		<div class="phead">
			<div>
				<h2>
					التسوية <span class="code">{settlement.code}</span>
					<span class="pill {statusTone[settlement.status] ?? 'neutral'}">
						{statusLabel[settlement.status] ?? settlement.status}
					</span>
				</h2>
				<div class="sub">
					{settlement.merchantName}
					{#if detail.branch}· فرع {detail.branch.name}{/if}
					· الفترة من {formatDateTime(settlement.periodStart)} إلى {formatDateTime(
						settlement.periodEnd
					)}
				</div>
			</div>
			<div class="act">
				{#if isStaff}
					{#if settlement.status === 'draft'}
						<form method="POST" action="?/approve" use:enhance>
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
								اعتماد التسوية
							</button>
						</form>
					{:else if settlement.status === 'approved'}
						<form method="POST" action="?/pay" use:enhance>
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
									<path
										d="M2 4.8h10.5a1.5 1.5 0 011.5 1.5v5.2a1.5 1.5 0 01-1.5 1.5H3.5A1.5 1.5 0 012 11.5zM2 4.8V4a1 1 0 011-1h8M11 9h1.5"
									/>
								</svg>
								دفع التسوية
							</button>
						</form>
					{/if}
					<a class="btn" href={resolve('/admin/settlements')}>كل التسويات</a>
				{:else}
					<a class="btn" href={resolve('/merchant?tab=wallet')}>العودة إلى المحفظة</a>
				{/if}
			</div>
		</div>

		{#if f?.error}
			<div class="banner danger" role="alert" style="margin-bottom:12px"><div>{f.error}</div></div>
		{:else if f?.ok && f?.message}
			<div class="banner ok" role="status" style="margin-bottom:12px"><div>{f.message}</div></div>
		{/if}

		<div class="g4 grid" style="margin-bottom:12px">
			<div class="kpi">
				<div class="lab">عدد الشحنات</div>
				<div class="val">{formatNumber(settlement.shipmentCount)}<span class="u">شحنة</span></div>
			</div>
			<div class="kpi">
				<div class="lab">التحصيل (COD)</div>
				<div class="val">{formatNumber(settlement.codCollected)}<span class="u">د.ع</span></div>
			</div>
			<div class="kpi">
				<div class="lab">الرسوم</div>
				<div class="val">{formatNumber(settlement.fees)}<span class="u">د.ع</span></div>
			</div>
			<div class="kpi brand">
				<div class="lab">الصافي المستحق للتاجر</div>
				<div class="val">{formatNumber(settlement.netPayable)}<span class="u">د.ع</span></div>
			</div>
		</div>

		<div class="split" style="margin-bottom:12px;align-items:start">
			<section class="card">
				<div class="card-hd">
					<h3>شحنات التسوية</h3>
					<div class="r"><span class="tag">{formatNumber(lines.length)} سطر</span></div>
				</div>
				<div class="card-bd flush">
					<table class="tbl">
						<thead>
							<tr>
								<th>الشحنة</th>
								<th>المستلم</th>
								<th class="ta-end">التحصيل</th>
								<th class="ta-end">الرسوم</th>
								<th class="ta-end">الصافي</th>
								<th>تاريخ التسليم</th>
							</tr>
						</thead>
						<tbody>
							{#each lines as line (line.id)}
								<tr>
									<td>
										<a class="code" href={resolve('/shipment/[code]', { code: line.code })}>
											{line.code}
										</a>
									</td>
									<td>{line.recipientName || '—'}</td>
									<td class="ta-end">{formatNumber(line.cod)}</td>
									<td class="ta-end">{formatNumber(line.fee)}</td>
									<td class="ta-end b">{formatNumber(line.net)}</td>
									<td>{line.deliveredAt ? formatDateTime(line.deliveredAt) : '—'}</td>
								</tr>
							{:else}
								<tr>
									<td colspan="6" class="muted" style="text-align:center;padding:22px">
										لا توجد سطور في هذه التسوية.
									</td>
								</tr>
							{/each}
						</tbody>
						{#if lines.length > 0}
							<tfoot>
								<tr>
									<td class="b" colspan="2">المجموع</td>
									<td class="ta-end b">{formatNumber(linesCod)}</td>
									<td class="ta-end b">{formatNumber(linesFee)}</td>
									<td class="ta-end b">{formatNumber(linesNet)}</td>
									<td></td>
								</tr>
							</tfoot>
						{/if}
					</table>
				</div>
			</section>

			<section class="card">
				<div class="card-hd">
					<h3>بيانات التسوية</h3>
				</div>
				<div class="card-bd">
					<div class="kv">
						<dt>الكود</dt>
						<dd><span class="code">{settlement.code}</span></dd>
					</div>
					<div class="kv">
						<dt>التاجر</dt>
						<dd class="b">{settlement.merchantName}</dd>
					</div>
					{#if detail.merchant}
						<div class="kv">
							<dt>بريد التاجر</dt>
							<dd dir="ltr">{detail.merchant.email}</dd>
						</div>
					{/if}
					<div class="kv">
						<dt>الفرع</dt>
						<dd>{detail.branch?.name ?? '—'}</dd>
					</div>
					<div class="kv">
						<dt>بداية الفترة</dt>
						<dd>
							{formatLongDateAr(settlement.periodStart)} · {formatDateTime(settlement.periodStart)}
						</dd>
					</div>
					<div class="kv">
						<dt>نهاية الفترة</dt>
						<dd>
							{formatLongDateAr(settlement.periodEnd)} · {formatDateTime(settlement.periodEnd)}
						</dd>
					</div>
					<div class="kv">
						<dt>تاريخ الإنشاء</dt>
						<dd>{formatDateTime(settlement.createdAt)}</dd>
					</div>
					<div class="kv">
						<dt>تاريخ الدفع</dt>
						<dd class="b">{settlement.paidAt ? formatDateTime(settlement.paidAt) : '—'}</dd>
					</div>
					<div class="kv">
						<dt>القيد المحاسبي</dt>
						<dd>
							{#if journal}
								<span class="code">{journal.entry.entryNo}</span>
							{:else}
								<span class="muted">لم يُرحّل بعد</span>
							{/if}
						</dd>
					</div>
				</div>
			</section>
		</div>

		<section class="card">
			<div class="card-hd">
				<h3>القيد المحاسبي</h3>
				{#if journal}
					<div class="r">
						<span class="tag">
							{journal.entry.entryNo} · {formatDateTime(journal.entry.postedAt)}
						</span>
					</div>
				{/if}
			</div>
			{#if journal}
				<div class="card-bd" style="padding-bottom:0">
					<div class="sub">{journal.entry.description}</div>
				</div>
				<div class="card-bd flush">
					<table class="tbl">
						<thead>
							<tr>
								<th>الحساب</th>
								<th>الوصف</th>
								<th class="ta-end">مدين</th>
								<th class="ta-end">دائن</th>
							</tr>
						</thead>
						<tbody>
							{#each journalLines as line (line.id)}
								<tr>
									<td><span class="code">{line.accountCode}</span> {line.accountName}</td>
									<td class="muted">{line.memo || '—'}</td>
									<td class="ta-end">{line.debit ? formatNumber(line.debit) : '—'}</td>
									<td class="ta-end">{line.credit ? formatNumber(line.credit) : '—'}</td>
								</tr>
							{/each}
						</tbody>
						<tfoot>
							<tr>
								<td class="b" colspan="2">المجموع</td>
								<td class="ta-end b">{formatNumber(journalDebit)}</td>
								<td class="ta-end b">{formatNumber(journalCredit)}</td>
							</tr>
						</tfoot>
					</table>
				</div>
			{:else}
				<div class="card-bd">
					<div class="empty">
						{#if settlement.status === 'paid'}
							لم يُرحّل قيد لهذه التسوية (التحصيل صفر أو لم يُسجّل بعد).
						{:else}
							لم يُرحّل قيد بعد — يُرحّل القيد المحاسبي تلقائياً عند دفع التسوية.
						{/if}
					</div>
				</div>
			{/if}
		</section>
	</div>
{/snippet}

{#if isStaff}
	<AppShell title="تفاصيل التسوية" crumb="المال · التسويات" active="settlements">
		{@render content()}
	</AppShell>
{:else}
	<MerchantShell
		merchantName={detail.merchant?.name ?? settlement.merchantName}
		active="wallet"
		initials={data.shell?.initials ?? 'ت'}
	>
		{@render content()}
	</MerchantShell>
{/if}
