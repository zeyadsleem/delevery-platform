<script lang="ts">
	import { Label } from '#lib/components/ui/label/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import type { MoneyOverview, MoneyRange } from '#lib/server/services/reports.ts';
	import { formatNumber, formatTime, formatDateTime } from '#lib/format.ts';

	type ReversalFormState = {
		error?: string;
		code?: string;
		ok?: boolean;
		message?: string;
		entryId?: string;
		reversalEntryId?: string;
		reversalEntryNo?: string;
	} | null;

	type Props = {
		data: MoneyOverview;
		title: string;
		subtitle: string;
		basePath: '/admin' | '/admin/money';
		rangeLabels: Record<MoneyRange, string>;
		/** the ledger screen offers reversal; the dashboard that reuses this board does not */
		canReverse?: boolean;
		form?: ReversalFormState;
	};

	let {
		data,
		title,
		subtitle,
		basePath,
		rangeLabels,
		canReverse = false,
		form = null
	}: Props = $props();

	let reverseOpen = $state(false);
	let reversing = $state(false);

	/**
	 * The confirm dialog closes only on a reversal that actually posted. A refusal - already
	 * reversed, a reversal itself, a missing reason - keeps the dialog open with the reason the
	 * operator typed and the server's answer above it, so nothing on screen claims a correction
	 * that did not land. The form action carries range and entry in its query: a bare ?/reverse
	 * drops them, the reload then selects the newest entry - the reversal itself - and the success
	 * banner scoped to the original would never be seen.
	 */
	const onReverse = () => {
		reversing = true;
		return async ({
			result,
			update
		}: {
			result: { type: string };
			update: () => Promise<void>;
		}) => {
			reversing = false;
			if (result.type === 'success') reverseOpen = false;
			await update();
		};
	};

	/**
	 * A delta is only drawn when it can say what it is against: the previous window has to have
	 * had data, and the value has to have actually changed. An arrow on a zero baseline, or on no
	 * change at all, is a number with no meaning behind it.
	 */
	function deltaLabel(pct: number, prev: number): string | null {
		if (prev <= 0 || pct === 0) return null;
		const arrow = pct > 0 ? '▲' : '▼';
		return `${arrow} ${Math.abs(pct).toFixed(1)}%`;
	}

	/** A system or seed actor is not a person; print the time without an author. */
	function actorLabel(by: string): string {
		const t = (by ?? '').trim();
		if (!t || t === 'seed' || t === 'system') return '';
		return `بواسطة ${t} · `;
	}
</script>

<div class="page">
	<div class="phead">
		<div>
			<h2>{title}</h2>
			<div class="sub">
				{formatNumber(data.todayShipments)} شحنة مسجلة اليوم · {formatNumber(data.branchesCount)} فروع
				· مندوبون نشطون: {formatNumber(data.couriersOnShift)}
			</div>
			{#if subtitle}<div class="tiny muted" style="margin-top:4px">{subtitle}</div>{/if}
		</div>
		<div class="act">
			<div class="seg">
				<a href={resolve(`${basePath}?range=today`)}>
					<button class={data.range === 'today' ? 'on' : ''}>{rangeLabels.today}</button>
				</a>
				<a href={resolve(`${basePath}?range=week`)}>
					<button class={data.range === 'week' ? 'on' : ''}>{rangeLabels.week}</button>
				</a>
				<a href={resolve(`${basePath}?range=month`)}>
					<button class={data.range === 'month' ? 'on' : ''}>{rangeLabels.month}</button>
				</a>
			</div>
			<Button href={resolve(`${basePath}/export?range=${data.range}`)} download variant="outline">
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
				</svg> تصدير CSV
			</Button>
			<Button href={resolve('/merchant?new=1')} variant="default">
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
				</svg> شحنة جديدة
			</Button>
		</div>
	</div>

	<div class="g5 grid" style="margin-bottom:12px">
		<div class="kpi hero">
			<div class="lab">إيراد توصيل الفترة</div>
			<div class="val">{formatNumber(data.kpis.revenueInRange)}<span class="u">ج.م</span></div>
			<div class="foot">
				{#if deltaLabel(data.kpis.revenueDeltaPct, data.kpis.revenuePrev)}
					<span class="delta {data.kpis.revenueDeltaPct > 0 ? 'up' : 'down'}" dir="ltr">
						{deltaLabel(data.kpis.revenueDeltaPct, data.kpis.revenuePrev)}
					</span>
				{:else if data.kpis.revenuePrev <= 0}
					<span class="tiny muted">لا إيراد في الفترة السابقة للمقارنة</span>
				{:else}
					<span class="tiny muted">لا تغيّر عن الفترة السابقة</span>
				{/if}
			</div>
		</div>
		<div class="kpi">
			<div class="lab"><span>مجموع المدين</span></div>
			<div class="val">{formatNumber(data.kpis.totalDebit)}<span class="u">ج.م</span></div>
			<div class="foot"><span class="tiny muted">إجمالي</span></div>
		</div>
		<div class="kpi">
			<div class="lab"><span>مجموع الدائن</span></div>
			<div class="val">{formatNumber(data.kpis.totalCredit)}<span class="u">ج.م</span></div>
			<div class="foot"><span class="tiny muted">إجمالي</span></div>
		</div>
		<div class="kpi">
			<div class="lab"><span>نقدية مع المناديب</span></div>
			<div class="val">{formatNumber(data.kpis.custodyTotal)}<span class="u">ج.م</span></div>
			<div class="foot">
				<!-- this is a movement, not a trend: the balance minus what it was before today -->
				<span class="tiny muted">
					صافي حركة اليوم <bdi>{formatNumber(data.kpis.custodyMoveToday)}</bdi> ج.م
				</span>
			</div>
		</div>
		<div class="kpi">
			<div class="lab"><span>مستحق للتجار</span></div>
			<div class="val">
				{formatNumber(data.kpis.merchantPayableTotal)}<span class="u">ج.م</span>
			</div>
			<div class="foot"><span class="tiny muted">الرصيد الحالي</span></div>
		</div>
	</div>

	<div class="split">
		<div class="grid" style="gap:12px">
			<Card.Root>
				<Card.Header>
					<h3>قيود الفترة</h3>
					<span class="sub">
						{#if data.kpis.entriesTotal > data.kpis.entriesCount}
							{formatNumber(data.kpis.entriesCount)} من {formatNumber(data.kpis.entriesTotal)} قيود
						{:else}
							{formatNumber(data.kpis.entriesCount)} قيود
						{/if}
					</span>
					<div class="r">
						{#if data.trialTotals.debit === data.trialTotals.credit}
							<Badge variant="secondary" class="pill ok">متوازن</Badge>
						{:else}
							<Badge variant="secondary" class="pill danger">غير متوازن</Badge>
						{/if}
						<span class="tag">
							{data.lastPostedAt ? formatTime(data.lastPostedAt) : '—'}
						</span>
					</div>
				</Card.Header>
				<Card.Content class="p-0">
					<Table.Root>
						<Table.Header>
							<Table.Row>
								<Table.Head style="width:70px">القيد</Table.Head>
								<Table.Head>البيان</Table.Head>
								<Table.Head class="ta-end">مدين</Table.Head>
								<Table.Head class="ta-end">دائن</Table.Head>
								<Table.Head class="ta-end">الوقت</Table.Head>
								<Table.Head class="w-act"></Table.Head>
							</Table.Row>
						</Table.Header>
						<Table.Body>
							{#each data.entries as entry (entry.id)}
								<Table.Row class={data.selectedEntry?.id === entry.id ? 'selected' : ''}>
									<Table.Cell>
										<span class="code">{entry.entryNo.replace('JE-', '#')}</span>
									</Table.Cell>
									<Table.Cell>
										<div class="b" style="font-size:14px">{entry.description}</div>
										<div class="tiny muted">
											{entry.branchName || 'المقر الرئيسي'}{entry.reversesEntryId
												? ' · قيد عكسي'
												: entry.reversedByEntryId
													? ' · معكوس'
													: ''}
										</div>
									</Table.Cell>
									<Table.Cell class="ta-end">
										<span class="amount">
											<bdi>{formatNumber(entry.debitTotal)}</bdi><span class="cur">ج.م</span>
										</span>
									</Table.Cell>
									<Table.Cell class="ta-end">
										<span class="amount">
											<bdi>{formatNumber(entry.creditTotal)}</bdi><span class="cur">ج.م</span>
										</span>
									</Table.Cell>
									<Table.Cell class="ta-end muted">{formatTime(entry.postedAt)}</Table.Cell>
									<Table.Cell>
										<Button
											href={resolve(
												`${basePath}?range=${data.range}&entry=${encodeURIComponent(entry.id)}`
											)}
											aria-label={`تفصيل القيد ${entry.entryNo}`}
											variant="ghost"
											size="sm"
										>
											عرض
										</Button>
									</Table.Cell>
								</Table.Row>
							{:else}
								<Table.Row>
									<Table.Cell colspan={6}>
										<div class="empty">لا توجد قيود في هذه الفترة.</div>
									</Table.Cell>
								</Table.Row>
							{/each}
						</Table.Body>
					</Table.Root>
				</Card.Content>
			</Card.Root>

			<Card.Root>
				<Card.Header>
					<h3>أرصدة الحسابات</h3>
					<span class="sub">
						آخر ترحيل {data.lastPostedAt ? formatTime(data.lastPostedAt) : '—'}
					</span>
					<div class="r">
						<Button
							href={resolve(`${basePath}/export?range=${data.range}`)}
							download
							variant="ghost"
							size="sm"
						>
							تصدير
						</Button>
					</div>
				</Card.Header>
				<Card.Content class="p-0">
					<Table.Root>
						<Table.Header>
							<Table.Row>
								<Table.Head style="width:64px">الحساب</Table.Head>
								<Table.Head>اسم الحساب</Table.Head>
								<Table.Head class="ta-end">مدين</Table.Head>
								<Table.Head class="ta-end">دائن</Table.Head>
								<Table.Head class="ta-end">الرصيد</Table.Head>
							</Table.Row>
						</Table.Header>
						<Table.Body>
							{#each data.trial as acc (acc.code)}
								<Table.Row>
									<Table.Cell><span class="code">{acc.code}</span></Table.Cell>
									<Table.Cell>{acc.name}</Table.Cell>
									<Table.Cell class="ta-end">
										{#if acc.debit}
											<span class="amount">
												<bdi>{formatNumber(acc.debit)}</bdi><span class="cur">ج.م</span>
											</span>
										{:else}
											<span class="muted">—</span>
										{/if}
									</Table.Cell>
									<Table.Cell class="ta-end">
										{#if acc.credit}
											<span class="amount">
												<bdi>{formatNumber(acc.credit)}</bdi><span class="cur">ج.م</span>
											</span>
										{:else}
											<span class="muted">—</span>
										{/if}
									</Table.Cell>
									<Table.Cell class="ta-end b">
										<span class="amount">
											<bdi>{formatNumber(Math.abs(acc.balance))}</bdi><span class="cur">ج.م</span>
										</span>
									</Table.Cell>
								</Table.Row>
							{/each}
							<Table.Row>
								<Table.Cell></Table.Cell>
								<Table.Cell class="b">الإجماليات</Table.Cell>
								<Table.Cell class="ta-end b">
									<span class="amount">
										<bdi>{formatNumber(data.trialTotals.debit)}</bdi><span class="cur">ج.م</span>
									</span>
								</Table.Cell>
								<Table.Cell class="ta-end b">
									<span class="amount">
										<bdi>{formatNumber(data.trialTotals.credit)}</bdi><span class="cur">ج.م</span>
									</span>
								</Table.Cell>
								<Table.Cell></Table.Cell>
							</Table.Row>
						</Table.Body>
					</Table.Root>
				</Card.Content>
			</Card.Root>
		</div>

		<div class="grid" style="gap:12px">
			<Card.Root>
				<Card.Header>
					<h3>تفصيل القيد</h3>
					<div class="r">
						<span class="tag">
							{data.selectedEntry ? formatTime(data.selectedEntry.postedAt) : '—'}
						</span>
					</div>
				</Card.Header>
				<Card.Content>
					{#if data.selectedEntry}
						{@const entry = data.selectedEntry}
						<div style="display:flex;align-items:center;gap:7px;margin-bottom:10px">
							<span class="code" style="font-size:13px">{entry.entryNo}</span>
							<span class="b" style="font-size:14px">{entry.description}</span>
						</div>
						<div style="display:flex;flex-direction:column;gap:0">
							{#each entry.lines as line (line.id)}
								<div
									style="display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px dashed var(--line)"
								>
									<span class="tag mono">{line.accountCode}</span>
									<span style="font-size:13px">{line.accountName}</span>
									<span style="margin-inline-start:auto" class="b">
										{#if line.debit}
											<span class="amount">
												<bdi>{formatNumber(line.debit)}</bdi><span class="cur">ج.م</span>
											</span>
										{:else}
											<span class="amount">
												<bdi>{formatNumber(line.credit)}</bdi><span class="cur">ج.م</span>
											</span>
										{/if}
									</span>
								</div>
							{/each}
						</div>
						{@const debit = entry.lines.reduce((s, l) => s + l.debit, 0)}
						{@const credit = entry.lines.reduce((s, l) => s + l.credit, 0)}
						<div class="banner {debit === credit ? 'ok' : 'danger'}" style="margin-top:11px">
							<div>
								<b>{debit === credit ? 'القيد متوازن' : 'القيد غير متوازن'}</b>
								<div class="tiny" style="opacity:.85">
									مدين {formatNumber(debit)}
									{debit === credit ? '=' : '≠'} دائن {formatNumber(credit)}
								</div>
							</div>
						</div>
						<div class="tiny muted" style="margin-top:8px">
							{actorLabel(entry.postedBy)}{formatDateTime(entry.postedAt)}
						</div>

						{#if form?.entryId === entry.id && form?.error && !reverseOpen}
							<div class="banner danger" role="alert" style="margin-top:11px">
								<div>{form.error}</div>
							</div>
						{:else if form?.entryId === entry.id && form?.ok && form?.message}
							<div class="banner ok" role="status" style="margin-top:11px">
								<div>{form.message}</div>
							</div>
						{/if}

						{#if entry.reversesEntryId}
							<div class="tiny muted" style="margin-top:11px">
								{#if entry.reversesEntryNo}هذا قيد عكسي للقيد
									<span class="code">{entry.reversesEntryNo}</span>{:else}هذا قيد عكسي{/if}، ولا
								يمكن عكسه. تصحيح التصحيح يكون بقيد جديد يوضح الصواب.
							</div>
						{:else if entry.reversedByEntryId}
							<div class="tiny muted" style="margin-top:11px">
								عكس هذا القيد بالقيد
								<a
									class="code"
									href={resolve(
										`${basePath}?range=${data.range}&entry=${encodeURIComponent(entry.reversedByEntryId)}`
									)}
								>
									{entry.reversedByEntryNo ?? 'العكسي'}
								</a>، فلا يعكس مرة ثانية.
							</div>
						{:else if canReverse}
							<div style="margin-top:11px">
								<Button
									type="button"
									onclick={() => (reverseOpen = true)}
									variant="destructive"
									size="sm"
								>
									عكس القيد
								</Button>
								<span class="tiny muted" style="margin-inline-start:8px">
									يرحل قيدا مقابلا يشير إلى هذا القيد. الأصل لا يعدل ولا يلغى.
								</span>
							</div>
						{/if}
					{:else}
						<div class="empty">اختر قيدا لعرض تفاصيله.</div>
					{/if}
				</Card.Content>
			</Card.Root>

			<Card.Root>
				<Card.Header>
					<h3>عهدة المناديب</h3>
					<div class="r">
						<span class="tag">
							{formatNumber(data.custodies.filter((c) => c.amount !== 0).length)} مناديب
						</span>
					</div>
				</Card.Header>
				<Card.Content>
					{#each data.custodies.filter((c) => c.amount !== 0) as c (c.courierId)}
						<div class="kv">
							<dt>{c.name} <span class="tiny muted">· {c.branchName}</span></dt>
							<dd style="margin-inline-start:auto" class="b">
								<span class="amount">
									<bdi>{formatNumber(c.amount)}</bdi><span class="cur">ج.م</span>
								</span>
							</dd>
						</div>
					{:else}
						<div class="empty">لا توجد عهد نقدية حاليا.</div>
					{/each}
					<div class="divider"></div>
					<div class="kv">
						<dt class="b">الإجمالي</dt>
						<dd style="margin-inline-start:auto" class="b">
							<span class="amount">
								<bdi>{formatNumber(data.kpis.custodyTotal)}</bdi><span class="cur">ج.م</span>
							</span>
						</dd>
					</div>
				</Card.Content>
			</Card.Root>
		</div>
	</div>
</div>
{#if canReverse && reverseOpen && data.selectedEntry}
	{@const entry = data.selectedEntry}
	<div
		class="modal-backdrop"
		role="presentation"
		onclick={(e) => e.target === e.currentTarget && !reversing && (reverseOpen = false)}
	>
		<div class="modal" role="dialog" aria-modal="true" aria-label="عكس القيد">
			<div class="modal-hd">
				<h3>عكس القيد <span class="code">{entry.entryNo}</span></h3>
				<Button
					type="button"
					disabled={reversing}
					onclick={() => (reverseOpen = false)}
					variant="outline"
					size="sm"
				>
					إغلاق
				</Button>
			</div>
			<form
				method="POST"
				action="?/reverse&range={data.range}&entry={encodeURIComponent(entry.id)}"
				use:enhance={onReverse}
			>
				<input type="hidden" name="entryId" value={entry.id} />
				<div class="modal-bd">
					{#if form?.entryId === entry.id && form?.error}
						<div class="banner danger" role="alert" style="margin-bottom:12px">
							<div>{form.error}</div>
						</div>
					{/if}
					<p class="tiny muted" style="margin:0 0 12px">
						{entry.description} · <bdi>{formatNumber(entry.total)}</bdi> ج.م. سيرحل قيد مقابل بسطور معكوسة
						المدين والدائن ويشير إلى هذا القيد، ويبقى الأصل كما رحل. لا يمكن عكس القيد العكسي بعدها، ولا
						عكس هذا القيد مرة ثانية.
					</p>
					<div class="form-grid">
						<div class="field full">
							<Label for="rev-reason" class="mb-1.5">سبب العكس</Label>
							<div class="input">
								<Input
									id="rev-reason"
									name="reason"
									type="text"
									required
									minlength={3}
									maxlength={300}
									placeholder="مثال: رحل على مندوب خطأ"
								/>
							</div>
							<div class="hint">يظهر السبب في بيان القيد العكسي وفي سجل العمليات باسم من عكسه.</div>
						</div>
					</div>
				</div>
				<div class="modal-ft">
					<Button
						type="button"
						disabled={reversing}
						onclick={() => (reverseOpen = false)}
						variant="outline"
					>
						إلغاء
					</Button>
					<Button type="submit" disabled={reversing} variant="destructive">
						{reversing ? 'جار ترحيل العكس…' : 'تأكيد عكس القيد'}
					</Button>
				</div>
			</form>
		</div>
	</div>
{/if}
<div
	class="foot-note"
	style="padding:0 22px 18px;font-size: 13.5px;color:var(--ink-400);text-align:center"
>
	بتوقيت القاهرة
</div>
