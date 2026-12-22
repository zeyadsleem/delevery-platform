<script lang="ts">
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import AppShell from '#lib/features/shell/AppShell.svelte';
	import MerchantShell from '#lib/features/shell/MerchantShell.svelte';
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
	<title>التسوية {settlement.code} · وصل</title>
</svelte:head>

{#snippet content()}
	<div class="page">
		<div class="phead">
			<div>
				<h2>
					التسوية <span class="code">{settlement.code}</span>
					<Badge variant="secondary" class="pill {statusTone[settlement.status] ?? 'neutral'}">
						{statusLabel[settlement.status] ?? settlement.status}
					</Badge>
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
								اعتماد التسوية
							</Button>
						</form>
					{:else if settlement.status === 'approved'}
						<form method="POST" action="?/pay" use:enhance>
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
									<path
										d="M2 4.8h10.5a1.5 1.5 0 011.5 1.5v5.2a1.5 1.5 0 01-1.5 1.5H3.5A1.5 1.5 0 012 11.5zM2 4.8V4a1 1 0 011-1h8M11 9h1.5"
									/>
								</svg>
								دفع التسوية
							</Button>
						</form>
					{/if}
					<Button href={resolve('/admin/settlements')} variant="outline">كل التسويات</Button>
				{:else}
					<Button href={resolve('/merchant?tab=wallet')} variant="outline">
						العودة إلى المحفظة
					</Button>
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
				<div class="val">{formatNumber(settlement.codCollected)}<span class="u">ج.م</span></div>
			</div>
			<div class="kpi">
				<div class="lab">الرسوم</div>
				<div class="val">{formatNumber(settlement.fees)}<span class="u">ج.م</span></div>
			</div>
			<div class="kpi brand">
				<div class="lab">الصافي المستحق للتاجر</div>
				<div class="val">{formatNumber(settlement.netPayable)}<span class="u">ج.م</span></div>
			</div>
		</div>

		<div class="split" style="margin-bottom:12px;align-items:start">
			<Card.Root>
				<Card.Header>
					<h3>شحنات التسوية</h3>
					<div class="r"><span class="tag">{formatNumber(lines.length)} سطر</span></div>
				</Card.Header>
				<Card.Content class="p-0">
					<Table.Root>
						<Table.Header>
							<Table.Row>
								<Table.Head>الشحنة</Table.Head>
								<Table.Head>المستلم</Table.Head>
								<Table.Head class="ta-end">التحصيل</Table.Head>
								<Table.Head class="ta-end">الرسوم</Table.Head>
								<Table.Head class="ta-end">الصافي</Table.Head>
								<Table.Head>تاريخ التسليم</Table.Head>
							</Table.Row>
						</Table.Header>
						<Table.Body>
							{#each lines as line (line.id)}
								<Table.Row>
									<Table.Cell>
										<a class="code" href={resolve('/shipment/[code]', { code: line.code })}>
											{line.code}
										</a>
									</Table.Cell>
									<Table.Cell>{line.recipientName || '—'}</Table.Cell>
									<Table.Cell class="ta-end">{formatNumber(line.cod)}</Table.Cell>
									<Table.Cell class="ta-end">{formatNumber(line.fee)}</Table.Cell>
									<Table.Cell class="ta-end b">{formatNumber(line.net)}</Table.Cell>
									<Table.Cell>
										{line.deliveredAt ? formatDateTime(line.deliveredAt) : '—'}
									</Table.Cell>
								</Table.Row>
							{:else}
								<Table.Row>
									<Table.Cell colspan={6} class="muted" style="text-align:center;padding:22px">
										لا توجد سطور في هذه التسوية.
									</Table.Cell>
								</Table.Row>
							{/each}
						</Table.Body>
						{#if lines.length > 0}
							<Table.Footer>
								<Table.Row>
									<Table.Cell class="b" colspan={2}>المجموع</Table.Cell>
									<Table.Cell class="ta-end b">{formatNumber(linesCod)}</Table.Cell>
									<Table.Cell class="ta-end b">{formatNumber(linesFee)}</Table.Cell>
									<Table.Cell class="ta-end b">{formatNumber(linesNet)}</Table.Cell>
									<Table.Cell></Table.Cell>
								</Table.Row>
							</Table.Footer>
						{/if}
					</Table.Root>
				</Card.Content>
			</Card.Root>

			<Card.Root>
				<Card.Header>
					<h3>بيانات التسوية</h3>
				</Card.Header>
				<Card.Content>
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
								<span class="muted">لم يتم ترحيله بعد</span>
							{/if}
						</dd>
					</div>
				</Card.Content>
			</Card.Root>
		</div>

		<Card.Root>
			<Card.Header>
				<h3>القيد المحاسبي</h3>
				{#if journal}
					<div class="r">
						<span class="tag">
							{journal.entry.entryNo} · {formatDateTime(journal.entry.postedAt)}
						</span>
					</div>
				{/if}
			</Card.Header>
			{#if journal}
				<Card.Content style="padding-bottom:0">
					<div class="sub">{journal.entry.description}</div>
				</Card.Content>
				<Card.Content class="p-0">
					<Table.Root>
						<Table.Header>
							<Table.Row>
								<Table.Head>الحساب</Table.Head>
								<Table.Head>الوصف</Table.Head>
								<Table.Head class="ta-end">مدين</Table.Head>
								<Table.Head class="ta-end">دائن</Table.Head>
							</Table.Row>
						</Table.Header>
						<Table.Body>
							{#each journalLines as line (line.id)}
								<Table.Row>
									<Table.Cell>
										<span class="code">{line.accountCode}</span>
										{line.accountName}
									</Table.Cell>
									<Table.Cell class="muted">{line.memo || '—'}</Table.Cell>
									<Table.Cell class="ta-end">
										{line.debit ? formatNumber(line.debit) : '—'}
									</Table.Cell>
									<Table.Cell class="ta-end">
										{line.credit ? formatNumber(line.credit) : '—'}
									</Table.Cell>
								</Table.Row>
							{/each}
						</Table.Body>
						<Table.Footer>
							<Table.Row>
								<Table.Cell class="b" colspan={2}>المجموع</Table.Cell>
								<Table.Cell class="ta-end b">{formatNumber(journalDebit)}</Table.Cell>
								<Table.Cell class="ta-end b">{formatNumber(journalCredit)}</Table.Cell>
							</Table.Row>
						</Table.Footer>
					</Table.Root>
				</Card.Content>
			{:else}
				<Card.Content>
					<div class="empty">
						{#if settlement.status === 'paid'}
							لم يتم ترحيل قيد لهذه التسوية (التحصيل صفر أو لم يتم تسجيله بعد).
						{:else}
							لم يتم ترحيل قيد بعد — يتم ترحيل القيد المحاسبي تلقائيا عند دفع التسوية.
						{/if}
					</div>
				</Card.Content>
			{/if}
		</Card.Root>
	</div>
{/snippet}

{#if isStaff}
	<AppShell title="تفاصيل التسوية" crumb="المال · التسويات" active="settlements">
		{@render content()}
	</AppShell>
{:else}
	<MerchantShell merchantName={detail.merchant?.name ?? settlement.merchantName} active="wallet">
		{@render content()}
	</MerchantShell>
{/if}
