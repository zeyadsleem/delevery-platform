<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { DropdownMenu } from 'bits-ui';
	import { toast } from 'svelte-sonner';
	import { STATUS_META, statusLabel } from '#lib/status.ts';
	import { SHIPMENT_STATUSES, type ShipmentStatus } from '#lib/domain/state-machine.ts';
	import { formatDateTime, formatNumber, formatTime } from '#lib/format.ts';
	import { enter, press } from '#lib/motion.ts';

	import type { ShipmentDetailData } from './shipment-detail-payload.ts';

	let { data, onBack }: { data: ShipmentDetailData; onBack?: () => void } = $props();
	const detail = $derived(data.detail);
	const s = $derived(detail.shipment);
	const recomputed = $derived(data.recomputed);
	// 'seed' and 'system' are bookkeeping, not an operator; the field only names a person
	const createdByLabel = $derived(
		s.createdBy && !['seed', 'system'].includes(s.createdBy) ? s.createdBy : ''
	);
	const events = $derived(detail.events);
	const diff = $derived(recomputed ? recomputed.totalFee - s.totalFee : 0);
	/** when the shipment first reached each stage, from its own event log */
	const stageAt = $derived.by(() => {
		const m: Record<string, number> = {};
		for (const ev of events) {
			const to = ev.toStatus;
			if (!to) continue;
			if (!(to in m) || ev.createdAt < m[to]) m[to] = ev.createdAt;
		}
		return m;
	});
	const stageNow = $derived(
		Math.max(0, (SHIPMENT_STATUSES as readonly string[]).indexOf(s.status))
	);
	const weightKg = $derived((s.weightGrams / 1000).toFixed(s.weightGrams % 1000 === 0 ? 0 : 1));

	/** A transition button says what pressing it does; a status word says what the shipment is. */
	const ACTION_LABEL: Partial<Record<ShipmentStatus, string>> = {
		picked_up: 'تأكيد الاستلام من التاجر',
		at_branch: 'إدخال إلى الفرع',
		in_transit: 'إخراج في نقلة',
		arrived_branch: 'تأكيد وصول الفرع',
		out_for_delivery: 'تعيين مندوب وإخراج للتسليم',
		delivered: 'تسجيل التسليم',
		failed_delivery: 'تسجيل تعذر التسليم',
		returned_to_branch: 'إرجاع إلى الفرع',
		out_for_return: 'إخراج في طريق الإرجاع',
		returned: 'تسجيل الإرجاع إلى التاجر',
		cancelled: 'إلغاء الشحنة'
	};
	function actionLabel(to: ShipmentStatus): string {
		return ACTION_LABEL[to] ?? statusLabel(to);
	}

	type Kind = 'wait' | 'move' | 'done' | 'fail';
	function kindOf(st: string): Kind {
		if (st === 'delivered') return 'done';
		if (['failed_delivery', 'returned_to_branch', 'out_for_return', 'cancelled'].includes(st))
			return 'fail';
		if (['out_for_delivery', 'in_transit'].includes(st)) return 'move';
		return 'wait';
	}
	const kind = $derived(kindOf(s.status));
	const label = $derived(s.status in STATUS_META ? statusLabel(s.status) : s.status);

	let tForm: HTMLFormElement | undefined = $state();
	let tTo = $state('');
	let tCourier = $state('');
	let tReason = $state('');
	let busy = $state(false);
	let reason = $state('');

	async function go(to: string, courierId = '', failureReason = '') {
		tTo = to;
		tCourier = courierId;
		tReason = failureReason;
		await tick();
		tForm?.requestSubmit();
	}
	const onResult = () => {
		busy = true;
		return async ({
			result,
			update
		}: {
			result: { type: string; data?: { error?: string } };
			update: () => Promise<void>;
		}) => {
			busy = false;
			if (result.type === 'failure') toast.error(result.data?.error ?? 'تعذر تنفيذ العملية');
			else if (result.type === 'success') toast.success('تم تحديث حالة الشحنة');
			await update();
		};
	};
	const fmt = (n: number) => formatNumber(n);
</script>

<div class="s-page">
	<div class="s-head">
		<h2 class="s-code">{s.code}</h2>
		<span class="s-st s-{kind}"><i aria-hidden="true"></i>{label}</span>
		<span class="s-sub">
			{detail.area?.name ?? '—'} · {detail.merchant?.name ?? '—'} · {weightKg} كجم
		</span>
		{#if data.escalation}
			<span class="s-esc" title={data.escalation.note || undefined}>
				مُصعّدة · {data.escalation.label} · {data.escalation.by}
			</span>
		{/if}
		<div class="s-acts">
			<Button
				href={resolve('/t/[token]', { token: s.trackingToken })}
				target="_blank"
				rel="noopener"
				variant="outline"
			>
				صفحة التتبع
			</Button>
			{#if s.linehaulId}
				<Button href={resolve(`/admin/linehaul?id=${s.linehaulId}`)} variant="outline">
					رحلة النقل
				</Button>
			{/if}
			<Button href={resolve('/shipment/[code]/waybill', { code: s.code })} variant="outline">
				طباعة بوليصة
			</Button>
			{#if onBack}
				<Button type="button" onclick={onBack} variant="outline">إلى اللوحة</Button>
			{:else}
				<Button href={resolve('/admin/dispatch')} variant="outline">إلى اللوحة</Button>
			{/if}
		</div>
	</div>

	<div class="s-cols">
		<section class="s-pane">
			<div class="s-h2">القيم المالية</div>
			<div class="s-kpis">
				<div><span>الدفع عند الاستلام</span><b class="m"><bdi>{fmt(s.codAmount)}</bdi></b></div>
				<div><span>إجمالي الرسوم</span><b class="m"><bdi>{fmt(s.totalFee)}</bdi></b></div>
				<div><span>الوزن (كجم)</span><b class="m"><bdi>{weightKg}</bdi></b></div>
				<div><span>محاولات التسليم</span><b class="m"><bdi>{fmt(s.attempts)}</bdi></b></div>
			</div>

			<div class="s-h2">مسار الشحنة</div>
			<ol class="s-stages" aria-label="مسار الشحنة">
				{#each SHIPMENT_STATUSES as st, i (st)}
					<li class:done={Boolean(stageAt[st]) && i !== stageNow} class:now={i === stageNow}>
						<span class="sd"></span>
						<span class="sl">{statusLabel(st)}</span>
						<span class="st">{stageAt[st] ? formatTime(stageAt[st]) : '—'}</span>
					</li>
				{/each}
			</ol>

			<div class="s-h2">سجل الحركات</div>
			{#if events.length === 0}
				<p class="s-none">لا توجد حركات مسجلة.</p>
			{:else}
				<ul class="s-tl">
					{#each events as ev, i (ev.id)}
						<li class:now={i === events.length - 1}>
							<span class="d"></span>
							<div>
								<div class="t">{formatDateTime(ev.createdAt)}</div>
								<div class="h">
									{ev.toStatus
										? ev.toStatus in STATUS_META
											? statusLabel(ev.toStatus)
											: ev.toStatus
										: ev.type}
									{#if ev.fromStatus && ev.fromStatus !== ev.toStatus}
										<span class="from">
											· من {ev.fromStatus in STATUS_META
												? statusLabel(ev.fromStatus)
												: ev.fromStatus}
										</span>
									{/if}
								</div>
								<div class="p">{ev.actorName}{ev.note ? ` · ${ev.note}` : ''}</div>
							</div>
						</li>
					{/each}
				</ul>
			{/if}

			<div class="s-h2">القيد المحاسبي</div>
			{#if data.ledger.length === 0}
				<p class="s-none">لم يتم ترحيل قيد لهذه الشحنة بعد.</p>
			{:else}
				{#each data.ledger as e (e.id)}
					<div class="s-led-h">
						<span class="m">#{e.entryNo}</span>
						<span class="s-led-d">{e.description}</span>
						<span class="s-led-tag" class:bad={e.debitTotal !== e.creditTotal}>
							{e.debitTotal === e.creditTotal ? 'متوازن' : 'غير متوازن'}
						</span>
						<span class="m s-led-at">{formatDateTime(e.postedAt)}</span>
					</div>
					<div class="s-tblwrap">
						<Table.Root>
							<Table.Header>
								<Table.Row>
									<Table.Head>الحساب</Table.Head><Table.Head class="e">مدين</Table.Head><Table.Head
										class="e"
									>
										دائن
									</Table.Head>
								</Table.Row>
							</Table.Header>
							<Table.Body>
								{#each e.lines as l, i (i)}
									<Table.Row>
										<Table.Cell><span class="m">{l.accountCode}</span> {l.accountName}</Table.Cell>
										<Table.Cell class="e m"><bdi>{l.debit ? fmt(l.debit) : '—'}</bdi></Table.Cell>
										<Table.Cell class="e m"><bdi>{l.credit ? fmt(l.credit) : '—'}</bdi></Table.Cell>
									</Table.Row>
								{/each}
							</Table.Body>
							<Table.Footer>
								<Table.Row>
									<Table.Cell>الإجمالي</Table.Cell>
									<Table.Cell class="e m"><bdi>{fmt(e.debitTotal)}</bdi></Table.Cell>
									<Table.Cell class="e m"><bdi>{fmt(e.creditTotal)}</bdi></Table.Cell>
								</Table.Row>
							</Table.Footer>
						</Table.Root>
					</div>
				{/each}
			{/if}

			<div class="s-h2">لقطة السعر وقت الإنشاء</div>
			{#if !recomputed}
				<p class="s-note">
					لا توجد تعريفة مسجلة حاليا لمنطقة {detail.area?.name ?? 'الشحنة'}، لذا تعذرت إعادة حساب
					السعر.
				</p>
			{:else if diff !== 0 || s.codFee !== recomputed.codFee || s.returnFee !== recomputed.returnFee}
				<p class="s-note">
					لقطة السعر تختلف عن التعريفة الحالية بفارق <bdi class="m">{fmt(diff)}</bdi> ج.م. الشحنة تحتفظ
					بالسعر المحتسب وقت الإنشاء.
				</p>
			{/if}
			<div class="s-tblwrap">
				<Table.Root>
					<Table.Header>
						<Table.Row>
							<Table.Head>البند</Table.Head><Table.Head class="e">
								وقت الإنشاء
							</Table.Head><Table.Head class="e">التعريفة الحالية</Table.Head><Table.Head class="e">
								الفرق
							</Table.Head>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						<Table.Row>
							<Table.Cell>أجرة التوصيل</Table.Cell>
							<Table.Cell class="e m"><bdi>{fmt(s.deliveryFee)}</bdi></Table.Cell>
							<Table.Cell class="e m">
								<bdi>{recomputed ? fmt(recomputed.baseFee + recomputed.weightFee) : '—'}</bdi>
							</Table.Cell>
							<Table.Cell class="e m">
								<bdi>
									{recomputed
										? fmt(recomputed.baseFee + recomputed.weightFee - s.deliveryFee)
										: '—'}
								</bdi>
							</Table.Cell>
						</Table.Row>
						<Table.Row>
							<Table.Cell>عمولة تحصيل COD</Table.Cell>
							<Table.Cell class="e m"><bdi>{fmt(s.codFee)}</bdi></Table.Cell>
							<Table.Cell class="e m">
								<bdi>{recomputed ? fmt(recomputed.codFee) : '—'}</bdi>
							</Table.Cell>
							<Table.Cell class="e m">
								<bdi>{recomputed ? fmt(recomputed.codFee - s.codFee) : '—'}</bdi>
							</Table.Cell>
						</Table.Row>
						<Table.Row>
							<Table.Cell>أجرة الإرجاع</Table.Cell>
							<Table.Cell class="e m"><bdi>{fmt(s.returnFee)}</bdi></Table.Cell>
							<Table.Cell class="e m">
								<bdi>{recomputed ? fmt(recomputed.returnFee) : '—'}</bdi>
							</Table.Cell>
							<Table.Cell class="e m">
								<bdi>{recomputed ? fmt(recomputed.returnFee - s.returnFee) : '—'}</bdi>
							</Table.Cell>
						</Table.Row>
					</Table.Body>
					<Table.Footer>
						<Table.Row>
							<Table.Cell>إجمالي الرسوم المحتسبة</Table.Cell>
							<Table.Cell class="e m"><bdi>{fmt(s.totalFee)}</bdi></Table.Cell>
							<Table.Cell class="e m">
								<bdi>{recomputed ? fmt(recomputed.totalFee) : '—'}</bdi>
							</Table.Cell>
							<Table.Cell class="e m"><bdi>{recomputed ? fmt(diff) : '—'}</bdi></Table.Cell>
						</Table.Row>
					</Table.Footer>
				</Table.Root>
			</div>
		</section>

		<aside class="s-pane s-side">
			<div class="s-h2">بيانات الشحنة</div>
			<dl class="s-kv">
				<dt>المستلم</dt>
				<dd>{s.recipientName}</dd>
				<dt>الهاتف</dt>
				<dd class="m"><bdi>{s.recipientPhone}</bdi></dd>
				<dt>العنوان</dt>
				<dd>{s.recipientAddress || '—'}</dd>
				<dt>التاجر</dt>
				<dd>{detail.merchant?.name ?? '—'}</dd>
				{#if s.orderRef}<dt>رقم الطلب</dt>
					<dd class="m"><bdi>{s.orderRef}</bdi></dd>{/if}
				<dt>فرع الاستلام</dt>
				<dd>{detail.originBranch?.name ?? '—'}</dd>
				<dt>فرع الوجهة</dt>
				<dd>{detail.destBranch?.name ?? '—'}</dd>
				<dt>تاريخ التسجيل</dt>
				<dd>
					{formatDateTime(s.createdAt)}{#if createdByLabel}
						· {createdByLabel}{/if}
				</dd>
				<dt>آخر تغيير</dt>
				<dd>{formatDateTime(s.statusChangedAt)}</dd>
				<dt>التسليم</dt>
				<dd>{s.deliveredAt ? formatDateTime(s.deliveredAt) : '—'}</dd>
				{#if s.failureReason}<dt>سبب التعذر</dt>
					<dd class="bad">{s.failureReason}</dd>{/if}
			</dl>

			<div class="s-h2">المندوب</div>
			{#if detail.courier}
				<div class="s-cn">{detail.courier.name}</div>
				<div class="m s-cp"><bdi>{detail.courier.phone}</bdi></div>
			{:else}
				<div class="s-none">لم يتم إسناده بعد</div>
			{/if}

			<div class="s-h2">الإجراءات</div>
			<form method="POST" action="?/transition" use:enhance={onResult} bind:this={tForm} hidden>
				<input type="hidden" name="to" value={tTo} />
				<input type="hidden" name="courierId" value={tCourier} />
				<input type="hidden" name="failureReason" value={tReason} />
			</form>
			<div class="s-actions">
				{#if data.next.length === 0}
					<p class="s-none">لا توجد خطوة تالية لهذه الحالة.</p>
				{/if}
				{#each data.next as to (to)}
					{#if to === 'out_for_delivery'}
						<DropdownMenu.Root>
							<DropdownMenu.Trigger class="s-btn s-a" disabled={busy}>
								تعيين مندوب وإخراج للتسليم
							</DropdownMenu.Trigger>
							<DropdownMenu.Portal>
								<DropdownMenu.Content class="d-menu" sideOffset={2} align="start">
									<DropdownMenu.Group>
										<DropdownMenu.GroupHeading class="d-mh">اختر المندوب</DropdownMenu.GroupHeading>
										{#each data.couriers as c (c.id)}
											<DropdownMenu.Item
												class="d-mi"
												disabled={c.load >= c.capacity}
												onSelect={() => go('out_for_delivery', c.id)}
											>
												<span>{c.name}</span>
												<span class="d-mm"><bdi>{c.load}/{c.capacity}</bdi></span>
											</DropdownMenu.Item>
										{/each}
									</DropdownMenu.Group>
								</DropdownMenu.Content>
							</DropdownMenu.Portal>
						</DropdownMenu.Root>
					{:else if to === 'failed_delivery'}
						<div class="s-failrow">
							<Input
								bind:value={reason}
								placeholder="سبب تعذر التسليم"
								aria-label="سبب تعذر التسليم"
							/>
							<Button
								type="button"
								disabled={busy || !reason.trim()}
								onclick={() => go('failed_delivery', '', reason.trim())}
								variant="outline"
								class="s-f"
							>
								تسجيل تعذر التسليم
							</Button>
							{#if !reason.trim()}
								<p class="s-why">الزر معطل حتى تكتب سبب التعذر أعلاه.</p>
							{/if}
						</div>
					{:else}
						<Button
							class={[kindOf(to) === 'fail' && 's-f', to === 'cancelled' && 's-danger']}
							type="button"
							disabled={busy}
							onclick={() => go(to)}
							variant="outline"
						>
							{actionLabel(to)}
						</Button>
					{/if}
				{/each}
			</div>

			<div class="s-h2">الرابط العام</div>
			<p class="s-help">رابط التتبع يحمل الرمز فقط، لا رقم الشحنة المتسلسل.</p>
			<div class="m s-tok"><bdi>{s.trackingToken}</bdi></div>
		</aside>
	</div>
</div>

<style>
	.s-page {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.s-head {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 12px;
		padding: 14px 20px 12px;
		border-bottom: 1px solid var(--line-1);
		flex: none;
		/* the header stays put and stays opaque: no content may show through it */
		position: sticky;
		top: 0;
		z-index: 2;
		background: var(--bg-1);
	}
	.s-code {
		font-family: var(--f-mono);
		font-weight: var(--mono-weight);
		font-size: var(--fs-h1);
		margin: 0;
		direction: ltr;
	}
	.s-sub {
		font-size: var(--fs-meta);
		color: var(--tx-3);
	}
	.s-acts {
		margin-inline-start: auto;
		display: flex;
		gap: 6px;
	}
	.s-st {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		font-size: 13px;
	}
	.s-st i {
		width: 9px;
		height: 9px;
		display: block;
		flex: none;
	}
	.s-wait i {
		border: 1px solid var(--tx-2);
	}
	.s-move {
		color: var(--st-move-tx);
	}
	.s-move i {
		background: var(--st-move);
	}
	.s-done {
		color: var(--tx-2);
	}
	.s-done i {
		border: 1px solid var(--st-ok);
		border-radius: 50%;
		box-shadow:
			inset 0 0 0 2px var(--bg),
			inset 0 0 0 5px var(--st-ok);
	}
	.s-st.s-fail {
		color: var(--st-fail-tx);
	}
	.s-st.s-fail i {
		background: var(--st-fail);
		clip-path: polygon(
			45% 0,
			55% 0,
			55% 45%,
			100% 45%,
			100% 55%,
			55% 55%,
			55% 100%,
			45% 100%,
			45% 55%,
			0 55%,
			0 45%,
			45% 45%
		);
	}
	.s-why {
		flex-basis: 100%;
		margin: 0;
		font-size: var(--fs-label);
		color: var(--tx-3);
	}
	:global(.s-btn) {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font: inherit;
		font-size: var(--fs-meta);
		padding: 6px 11px;
		border: 1px solid var(--line-2);
		background: none;
		color: var(--tx-2);
		text-decoration: none;
		cursor: pointer;
		white-space: nowrap;
		transition:
			color var(--dur-2) var(--ease-out),
			border-color var(--dur-2) var(--ease-out),
			background var(--dur-2) var(--ease-out);
	}
	:global(.s-btn:hover:not(:disabled)) {
		color: var(--tx-1);
		border-color: var(--line-3);
		background: var(--state-hover);
	}
	:global(.s-btn:disabled) {
		color: var(--state-disabled);
		cursor: not-allowed;
	}
	:global(.s-btn.s-a) {
		color: var(--accent);
		border-color: var(--accent);
	}
	:global(.s-btn.s-f) {
		color: var(--st-fail-tx);
		border-color: var(--st-fail);
	}
	/* Cancelling destroys a shipment; every other button here opens or moves one. It reads as
	   the destructive act and it sits apart from the rest of the column. */
	:global(.s-btn.s-danger) {
		color: var(--st-fail-tx);
		border-color: var(--st-fail);
		margin-block-start: 8px;
	}
	.s-cols {
		flex: 1;
		min-height: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr) 380px;
	}
	.s-pane {
		overflow: auto;
		padding: 18px 20px;
		/* a section heading lands below the header, never half under it */
		scroll-padding-top: 12px;
	}
	.s-side {
		border-inline-start: 1px solid var(--line-2);
		background: var(--bg-2);
	}
	.s-h2 {
		scroll-margin-top: 12px;
		font-size: var(--fs-meta);
		color: var(--tx-3);
		padding-bottom: 8px;
		border-bottom: 1px solid var(--line-2);
		margin: 0 0 10px;
	}
	.s-pane > .s-h2:not(:first-child) {
		margin-top: 22px;
	}
	.s-kpis {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		border-bottom: 1px solid var(--line-1);
		margin-bottom: 4px;
	}
	.s-kpis > div {
		padding: 4px 0 12px;
		border-inline-start: 1px solid var(--line-1);
		padding-inline-start: 14px;
	}
	.s-kpis > div:first-child {
		border-inline-start: 0;
		padding-inline-start: 0;
	}
	.s-kpis span {
		display: block;
		font-size: var(--fs-label);
		color: var(--tx-3);
		margin-bottom: 5px;
	}
	.s-kpis b {
		font-weight: 500;
		font-size: var(--fs-kpi);
		line-height: 1;
	}
	.m {
		font-family: var(--f-mono);
		font-weight: var(--mono-weight);
		direction: ltr;
		unicode-bidi: isolate;
	}
	.s-tl {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.s-tl li {
		display: grid;
		grid-template-columns: 16px 1fr;
		gap: 10px;
		padding-bottom: 14px;
		position: relative;
	}
	.s-tl li::before {
		content: '';
		position: absolute;
		inset-inline-start: 3px;
		top: 12px;
		bottom: 0;
		width: 1px;
		background: var(--line-2);
	}
	.s-tl li:last-child::before {
		display: none;
	}
	.s-tl .d {
		width: 7px;
		height: 7px;
		background: var(--line-3);
		margin-top: 5px;
		z-index: 1;
	}
	.s-tl .now .d {
		background: var(--accent);
		width: 9px;
		height: 9px;
		margin-top: 4px;
	}
	.s-tl .t {
		font-family: var(--f-mono);
		font-size: 13px;
		color: var(--tx-3);
		unicode-bidi: isolate;
	}
	.s-tl .h {
		font-size: 14px;
	}
	.s-tl .from {
		color: var(--tx-3);
		font-size: 13.5px;
	}
	.s-tl .p {
		font-size: 13.5px;
		color: var(--tx-2);
		margin-top: 2px;
	}
	.s-tbl {
		width: 100%;
		border-collapse: collapse;
		font-size: 13px;
	}
	.s-tbl th {
		text-align: start;
		font-weight: var(--label-weight);
		font-size: var(--fs-label);
		color: var(--tx-3);
		padding: 4px 0;
		border-bottom: 1px solid var(--line-2);
	}
	.s-tbl td {
		padding: 7px 0;
		border-top: 1px solid var(--line-1);
	}
	.s-tbl .e {
		text-align: end;
	}
	.s-tbl tfoot td {
		border-top: 1px solid var(--line-2);
		font-weight: 500;
	}
	.s-kv {
		display: grid;
		grid-template-columns: 110px 1fr;
		gap: 7px 10px;
		font-size: 13px;
		margin: 0;
	}
	.s-kv dt {
		color: var(--tx-3);
		font-size: 13px;
		padding-top: 1px;
	}
	.s-kv dd {
		margin: 0;
	}
	.bad {
		color: var(--st-fail-tx);
	}
	.s-cn {
		font-size: 14px;
	}
	.s-cp {
		font-size: 13.5px;
		color: var(--tx-2);
		margin-top: 3px;
	}
	.s-none,
	.s-help {
		font-size: 13.5px;
		color: var(--tx-3);
		margin: 0;
	}
	.s-note {
		border: 1px solid var(--accent);
		padding: 8px 10px;
		font-size: 13.5px;
		color: var(--accent);
		margin: 0 0 10px;
	}
	.s-actions {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.s-actions :global(.s-btn) {
		justify-content: flex-start;
	}
	.s-failrow {
		display: flex;
		gap: 6px;
	}
	.s-failrow input {
		flex: 1;
		min-width: 0;
		background: var(--zebra);
		border: 1px solid var(--line-2);
		color: var(--tx-1);
		font: inherit;
		font-size: 13px;
		padding: 0 8px;
	}
	.s-failrow input:focus {
		outline: none;
		border-color: var(--accent);
	}
	.s-tok {
		font-size: 13px;
		margin-top: 6px;
		word-break: break-all;
	}
	.s-tblwrap {
		overflow-x: auto;
		overscroll-behavior-x: contain;
		scrollbar-width: thin;
	}
	.s-pane {
		min-width: 0;
	}
	.s-stages {
		max-width: 100%;
	}
	@media (max-width: 1100px) {
		.s-cols {
			grid-template-columns: minmax(0, 1fr);
			overflow-y: auto;
			overflow-x: hidden;
		}
		.s-side {
			border-inline-start: 0;
			border-top: 1px solid var(--line-2);
		}
		.s-pane {
			overflow: visible;
		}
	}
	@media (max-width: 820px) {
		.s-head {
			padding: 11px 12px 10px;
		}
		.s-acts {
			width: 100%;
			margin-inline-start: 0;
			flex-wrap: wrap;
		}
		.s-kpis {
			grid-template-columns: repeat(2, 1fr);
		}
		.s-kv {
			grid-template-columns: 90px minmax(0, 1fr);
		}
		.s-pane {
			padding: 14px 12px;
		}
		.s-kpis > div {
			padding-inline-start: 10px;
			min-width: 0;
		}
		.s-head {
			flex-wrap: wrap;
		}
		.s-btn {
			min-height: 44px;
		}
	}

	/* مسار الشحنة: the state machine's own twelve stages, current one lit */
	.s-esc {
		font-size: var(--fs-meta);
		color: var(--accent);
		border: 1px solid var(--accent);
		padding: 0 6px;
		white-space: nowrap;
	}
	.s-stages {
		display: flex;
		align-items: flex-start;
		gap: 0;
		margin: 4px 0 14px;
		padding: 0;
		list-style: none;
		overflow-x: auto;
		scrollbar-width: thin;
	}
	.s-stages li {
		flex: 1 0 auto;
		min-width: 74px;
		position: relative;
		padding: 0 4px;
		text-align: center;
		color: var(--tx-3);
	}
	.s-stages li::before {
		content: '';
		position: absolute;
		top: 5px;
		inset-inline-start: 0;
		width: 100%;
		height: 1px;
		background: var(--line-2);
	}
	.s-stages li:first-child::before {
		inset-inline-start: 50%;
		width: 50%;
	}
	.s-stages li:last-child::before {
		width: 50%;
	}
	.s-stages li.done::before,
	.s-stages li.now::before {
		background: var(--tx-2);
	}
	.s-stages .sd {
		position: relative;
		display: block;
		width: 9px;
		height: 9px;
		margin: 0 auto 5px;
		border: 1px solid var(--line-3);
		background: var(--bg-1);
	}
	.s-stages li.done .sd {
		background: var(--tx-2);
		border-color: var(--tx-2);
	}
	.s-stages li.now .sd {
		background: var(--accent);
		border-color: var(--accent);
	}
	.s-stages .sl {
		display: block;
		font-size: 13px;
		line-height: 1.3;
	}
	.s-stages li.now .sl {
		color: var(--tx-1);
	}
	.s-stages li.done .sl {
		color: var(--tx-2);
	}
	.s-stages .st {
		display: block;
		font-family: var(--f-mono);
		font-size: 13.5px;
		color: var(--tx-3);
		margin-top: 2px;
	}

	.s-led-h {
		display: flex;
		align-items: baseline;
		gap: 10px;
		padding: 10px 0 6px;
		font-size: 13px;
		color: var(--tx-2);
		border-top: 1px solid var(--line-1);
	}
	.s-led-d {
		color: var(--tx-1);
	}
	.s-led-tag {
		font-size: 13px;
		padding: 0 6px;
		border: 1px solid var(--line-2);
		color: var(--tx-2);
	}
	.s-led-tag.bad {
		color: var(--st-fail-tx);
		border-color: var(--st-fail);
	}
	.s-led-at {
		margin-inline-start: auto;
		font-size: 13.5px;
	}
</style>
