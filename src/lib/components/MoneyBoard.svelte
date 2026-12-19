<script lang="ts">
	import { resolve } from '$app/paths';
	import type { MoneyOverview, MoneyRange } from '#lib/server/services/reports.ts';
	import { formatNumber, formatTime, formatDateTime } from '#lib/format.ts';

	type Props = {
		data: MoneyOverview;
		title: string;
		subtitle: string;
		basePath: '/admin' | '/admin/money';
		rangeLabels: Record<MoneyRange, string>;
	};

	let { data, title, subtitle, basePath, rangeLabels }: Props = $props();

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
			<div class="tiny muted" style="margin-top:4px">{subtitle}</div>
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
			<a class="btn" href={resolve(`${basePath}/export?range=${data.range}`)} download>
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
			</a>
			<a class="btn pri" href={resolve('/merchant?new=1')}>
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
			</a>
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
				{:else}
					<span class="tiny muted">لا تغيّر عن الفترة السابقة</span>
				{/if}
			</div>
		</div>
		<div class="kpi">
			<div class="lab"><span>مجموع المدين</span></div>
			<div class="val">{formatNumber(data.kpis.totalDebit)}<span class="u">ج.م</span></div>
			<div class="foot"></div>
		</div>
		<div class="kpi">
			<div class="lab"><span>مجموع الدائن</span></div>
			<div class="val">{formatNumber(data.kpis.totalCredit)}<span class="u">ج.م</span></div>
			<div class="foot"></div>
		</div>
		<div class="kpi">
			<div class="lab"><span>نقدية مع المناديب</span></div>
			<div class="val">{formatNumber(data.kpis.custodyTotal)}<span class="u">ج.م</span></div>
			<div class="foot">
				<!-- this is a movement, not a trend: the balance minus what it was before today -->
				<span class="tiny muted">صافي حركة اليوم <bdi>{formatNumber(data.kpis.custodyMoveToday)}</bdi> ج.م</span>
			</div>
		</div>
		<div class="kpi">
			<div class="lab"><span>مستحق للتجار</span></div>
			<div class="val">
				{formatNumber(data.kpis.merchantPayableTotal)}<span class="u">ج.م</span>
			</div>
			<div class="foot"></div>
		</div>
	</div>

	<div class="split">
		<div class="grid" style="gap:12px">
			<section class="card">
				<div class="card-hd">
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
							<span class="pill ok">متوازن</span>
						{:else}
							<span class="pill danger">غير متوازن</span>
						{/if}
						<span class="tag">
							{data.lastPostedAt ? formatTime(data.lastPostedAt) : '—'}
						</span>
					</div>
				</div>
				<div class="card-bd flush">
					<table class="tbl compact">
						<thead>
							<tr>
								<th style="width:70px">القيد</th>
								<th>البيان</th>
								<th class="ta-end">مدين</th>
								<th class="ta-end">دائن</th>
								<th class="ta-end">الوقت</th>
								<th class="w-act"></th>
							</tr>
						</thead>
						<tbody>
							{#each data.entries as entry (entry.id)}
								<tr class={data.selectedEntry?.id === entry.id ? 'selected' : ''}>
									<td><span class="code">{entry.entryNo.replace('JE-', '#')}</span></td>
									<td>
										<div class="b" style="font-size:12.5px">{entry.description}</div>
										<div class="tiny muted">{entry.branchName || 'المقر الرئيسي'}</div>
									</td>
									<td class="ta-end">
										<span class="amount">
											<bdi>{formatNumber(entry.total)}</bdi><span class="cur">ج.م</span>
										</span>
									</td>
									<td class="ta-end">
										<span class="amount">
											<bdi>{formatNumber(entry.total)}</bdi><span class="cur">ج.م</span>
										</span>
									</td>
									<td class="ta-end muted">{formatTime(entry.postedAt)}</td>
									<td>
										<a
											class="btn sm ghost"
											href={resolve(
												`${basePath}?range=${data.range}&entry=${encodeURIComponent(entry.id)}`
											)}
											aria-label={`تفصيل القيد ${entry.entryNo}`}
										>
											عرض
										</a>
									</td>
								</tr>
							{:else}
								<tr>
									<td colspan="6">
										<div class="empty">لا توجد قيود في هذه الفترة.</div>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</section>

			<section class="card">
				<div class="card-hd">
					<h3>أرصدة الحسابات</h3>
					<span class="sub">
						آخر ترحيل {data.lastPostedAt ? formatTime(data.lastPostedAt) : '—'}
					</span>
					<div class="r">
						<a
							class="btn sm ghost"
							href={resolve(`${basePath}/export?range=${data.range}`)}
							download
						>
							تصدير
						</a>
					</div>
				</div>
				<div class="card-bd flush">
					<table class="tbl compact">
						<thead>
							<tr>
								<th style="width:64px">الحساب</th>
								<th>اسم الحساب</th>
								<th class="ta-end">مدين</th>
								<th class="ta-end">دائن</th>
								<th class="ta-end">الرصيد</th>
							</tr>
						</thead>
						<tbody>
							{#each data.trial as acc (acc.code)}
								<tr>
									<td><span class="code">{acc.code}</span></td>
									<td>{acc.name}</td>
									<td class="ta-end">
										{#if acc.debit}
											<span class="amount">
												<bdi>{formatNumber(acc.debit)}</bdi><span class="cur">ج.م</span>
											</span>
										{:else}
											<span class="muted">—</span>
										{/if}
									</td>
									<td class="ta-end">
										{#if acc.credit}
											<span class="amount">
												<bdi>{formatNumber(acc.credit)}</bdi><span class="cur">ج.م</span>
											</span>
										{:else}
											<span class="muted">—</span>
										{/if}
									</td>
									<td class="ta-end b">
										<span class="amount">
											<bdi>{formatNumber(Math.abs(acc.balance))}</bdi><span class="cur">ج.م</span>
										</span>
									</td>
								</tr>
							{/each}
							<tr>
								<td></td>
								<td class="b">الإجماليات</td>
								<td class="ta-end b">
									<span class="amount">
										<bdi>{formatNumber(data.trialTotals.debit)}</bdi><span class="cur">ج.م</span>
									</span>
								</td>
								<td class="ta-end b">
									<span class="amount">
										<bdi>{formatNumber(data.trialTotals.credit)}</bdi><span class="cur">ج.م</span>
									</span>
								</td>
								<td></td>
							</tr>
						</tbody>
					</table>
				</div>
			</section>
		</div>

		<div class="grid" style="gap:12px">
			<section class="card">
				<div class="card-hd">
					<h3>تفصيل القيد</h3>
					<div class="r">
						<span class="tag">
							{data.selectedEntry ? formatTime(data.selectedEntry.postedAt) : '—'}
						</span>
					</div>
				</div>
				<div class="card-bd">
					{#if data.selectedEntry}
						{@const entry = data.selectedEntry}
						<div style="display:flex;align-items:center;gap:7px;margin-bottom:10px">
							<span class="code" style="font-size:12px">{entry.entryNo}</span>
							<span class="b" style="font-size:12.5px">{entry.description}</span>
						</div>
						<div style="display:flex;flex-direction:column;gap:0">
							{#each entry.lines as line (line.id)}
								<div
									style="display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px dashed var(--line)"
								>
									<span class="tag mono">{line.accountCode}</span>
									<span style="font-size:12px">{line.accountName}</span>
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
					{:else}
						<div class="empty">اختر قيدا لعرض تفاصيله.</div>
					{/if}
				</div>
			</section>

			<section class="card">
				<div class="card-hd">
					<h3>عهدة المناديب</h3>
					<div class="r">
						<span class="tag">
							{formatNumber(data.custodies.filter((c) => c.amount > 0).length)} مناديب
						</span>
					</div>
				</div>
				<div class="card-bd">
					{#each data.custodies.filter((c) => c.amount > 0) as c (c.courierId)}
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
