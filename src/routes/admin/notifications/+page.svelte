<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import AppShell from '#lib/features/shell/AppShell.svelte';
	import { formatDateTime, formatNumber } from '#lib/format.ts';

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
	const statusLabel: Record<string, string> = {
		sent: 'تم الإرسال',
		failed: 'فشل',
		pending: 'قيد الانتظار'
	};
	const statusKind: Record<string, string> = {
		sent: 'ok',
		failed: 'fail',
		pending: 'wait'
	};

	const FILTERS = [
		{ key: 'all', label: 'الكل' },
		{ key: 'failed', label: 'فشل' },
		{ key: 'pending', label: 'قيد الانتظار' },
		{ key: 'sent', label: 'تم الإرسال' }
	] as const;

	function filterHref(key: string): `/admin/notifications?${string}` {
		const id = selectedId ? `&id=${selectedId}` : '';
		return `/admin/notifications?filter=${key}${id}`;
	}
	function rowHref(id: string): `/admin/notifications?${string}` {
		return `/admin/notifications?filter=${page.filter}&id=${id}`;
	}
</script>

<svelte:head>
	<title>صندوق الرسائل · وصل</title>
</svelte:head>

<AppShell title="صندوق الرسائل" crumb="النظام · الرسائل" active="notifications">
	<div class="nb-page">
		<div class="nb-head">
			<div>
				<h2 class="nb-title">صندوق الرسائل</h2>
				<div class="nb-sub">القناة، وعدد المحاولات، وآخر خطأ لكل رسالة</div>
			</div>
			<div class="nb-acts">
				<nav class="nb-tabs" aria-label="تصفية الرسائل">
					{#each FILTERS as tab (tab.key)}
						<a
							href={resolve(filterHref(tab.key))}
							class:on={page.filter === tab.key}
							aria-current={page.filter === tab.key ? 'page' : undefined}
						>
							{tab.label}
							<span class="nb-count">{page.counts[tab.key]}</span>
						</a>
					{/each}
				</nav>
				<form method="POST" action="?/markAllRead" use:enhance>
					<Button type="submit" disabled={page.unread === 0} variant="outline">
						تحديد الكل كمقروء
						<span class="nb-count">{formatNumber(page.unread)}</span>
					</Button>
				</form>
				<form method="POST" action="?/resendAll" use:enhance>
					<Button type="submit" disabled={page.counts.failed === 0} variant="outline">
						إعادة الفاشل
					</Button>
				</form>
			</div>
		</div>

		<p class="nb-note">محاكاة محلية — لا يُرسل شيء فعليًا.</p>

		{#if f?.error}
			<div class="nb-banner nb-bad" role="alert">{f.error}</div>
		{:else if f?.ok && f?.message}
			<div class="nb-banner" role="status">{f.message}</div>
		{/if}

		<div class="nb-kpis">
			<div>
				<span>رسائل اليوم</span>
				<b class="nb-m">{formatNumber(page.kpis.today)}</b>
				{#if page.kpis.yesterday > 0 && page.kpis.todayDeltaPct !== 0}
					<em class={page.kpis.todayDeltaPct > 0 ? 'up' : 'down'}>
						{page.kpis.todayDeltaPct > 0 ? '▲' : '▼'}
						{Math.abs(page.kpis.todayDeltaPct).toFixed(1)}%
					</em>
				{:else}
					<em class="nb-dim">
						{page.kpis.yesterday === 0 ? 'لا رسائل أمس للمقارنة' : 'لا تغيّر عن أمس'}
					</em>
				{/if}
			</div>
			<div>
				<span>تم الإرسال اليوم (محاكاة)</span>
				<b class="nb-m">{formatNumber(page.kpis.sentToday)}</b>
				{#if page.kpis.today > 0}
					<em class="up">{page.kpis.sentRate.toFixed(1)}% من رسائل اليوم وصلت للمحاكي</em>
				{:else}
					<em class="nb-dim">لا رسائل اليوم</em>
				{/if}
			</div>
			<div>
				<span>فشل نهائي (كل الفترات)</span>
				<b class="nb-m">{formatNumber(page.kpis.failed)}</b>
				{#if page.kpis.yesterdayFailed > 0 && page.kpis.failedDelta !== 0}
					<em class={page.kpis.failedDelta > 0 ? 'down' : 'up'}>
						{page.kpis.failedDelta > 0 ? '▲' : '▼'}
						{Math.abs(page.kpis.failedDelta)} عن أمس
					</em>
				{:else}
					<em class="nb-dim">
						{page.kpis.yesterdayFailed === 0 ? 'لا فشل أمس للمقارنة' : 'لا تغيّر عن أمس'}
					</em>
				{/if}
			</div>
			<div>
				<span>قيد الانتظار (كل الفترات)</span>
				<b class="nb-m">{formatNumber(page.kpis.pending)}</b>
				<em></em>
			</div>
		</div>

		<div class="nb-grid">
			<section class="nb-list">
				<Table.Root>
					<Table.Header>
						<Table.Row>
							<Table.Head class="w-r" aria-label="مقروء"></Table.Head>
							<Table.Head class="w-t">الوقت</Table.Head>
							<Table.Head class="w-ch">القناة</Table.Head>
							<Table.Head>المستلم</Table.Head>
							<Table.Head class="w-tpl">القالب</Table.Head>
							<Table.Head class="w-st">الحالة</Table.Head>
							<Table.Head class="w-n">المحاولات</Table.Head>
							<Table.Head class="w-err">آخر خطأ</Table.Head>
							<Table.Head class="w-a"></Table.Head>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each items as n (n.id)}
							<Table.Row class={[n.id === selectedId && 'on', n.readAt === null && 'unread']}>
								<Table.Cell class="w-r">
									{#if n.readAt === null}
										<span class="nb-dot" aria-label="غير مقروءة"></span>
									{/if}
								</Table.Cell>
								<Table.Cell class="nb-m nb-dim">{formatDateTime(n.createdAt)}</Table.Cell>
								<Table.Cell>
									<span class="nb-tag">{channelLabel[n.channel] ?? n.channel}</span>
								</Table.Cell>
								<Table.Cell class="nb-rec">
									<b>{n.recipientName || '—'}</b>
									<span class="nb-m nb-dim">{n.recipient}</span>
								</Table.Cell>
								<Table.Cell class="nb-tpl">{n.templateName}</Table.Cell>
								<Table.Cell>
									<span class="nb-st nb-{statusKind[n.status]}">
										<i aria-hidden="true"></i>{statusLabel[n.status]}
									</span>
								</Table.Cell>
								<Table.Cell class="nb-m nb-c">{n.attempts}</Table.Cell>
								<Table.Cell class="nb-err">{n.lastError ?? '—'}</Table.Cell>
								<Table.Cell class="nb-a">
									<Button
										href={resolve(rowHref(n.id))}
										aria-label="تفاصيل الرسالة"
										variant="outline"
										size="sm"
									>
										عرض
									</Button>
								</Table.Cell>
							</Table.Row>
						{:else}
							<Table.Row>
								<Table.Cell colspan={9}>
									<div class="nb-empty">لا توجد رسائل في هذا التصنيف.</div>
								</Table.Cell>
							</Table.Row>
						{/each}
					</Table.Body>
				</Table.Root>
				<div class="nb-foot">
					{formatNumber(items.length)} من {formatNumber(page.total)} رسالة
				</div>
			</section>

			<aside class="nb-side">
				{#if selected}
					<div class="nb-side-top">
						<span class="nb-m nb-id">{selected.msgId}</span>
						<span class="nb-tag">{channelLabel[selected.channel] ?? selected.channel}</span>
						<span class="nb-st nb-{statusKind[selected.status]} push">
							<i aria-hidden="true"></i>{statusLabel[selected.status]}
						</span>
					</div>

					<dl class="nb-kv">
						<div>
							<dt>المستلم</dt>
							<dd>{selected.recipientName || '—'}</dd>
						</div>
						<div>
							<dt>الرقم</dt>
							<dd class="nb-m">{selected.recipient}</dd>
						</div>
						<div>
							<dt>القالب</dt>
							<dd>{selected.templateName}</dd>
						</div>
						{#if selected.shipmentCode}
							<div>
								<dt>الشحنة</dt>
								<dd class="nb-m">{selected.shipmentCode}</dd>
							</div>
						{/if}
						<div>
							<dt>تاريخ الإنشاء</dt>
							<dd class="nb-m">{formatDateTime(selected.createdAt)}</dd>
						</div>
						{#if selected.sentAt}
							<div>
								<dt>آخر إرسال</dt>
								<dd class="nb-m">{formatDateTime(selected.sentAt)}</dd>
							</div>
						{/if}
					</dl>

					<div class="nb-h2">النص المرسل</div>
					<div class="nb-body">{selected.body}</div>

					<div class="nb-h2">سجل المحاولات</div>
					{#if page.attempts.length === 0}
						<p class="nb-none">لا توجد محاولات مسجلة بعد.</p>
					{:else}
						<ol class="nb-tl">
							{#each page.attempts as a (a.id)}
								<li class:fail={a.status === 'failed'}>
									<span class="nb-d" aria-hidden="true"></span>
									<div>
										<div class="nb-row">
											<b>محاولة {a.attemptNo}</b>
											<span class="nb-m nb-dim">{formatDateTime(a.createdAt)}</span>
										</div>
										{#if a.error}
											<p class="nb-err-t">{a.error}</p>
										{/if}
									</div>
								</li>
							{/each}
						</ol>
					{/if}

					{#if selected.lastError}
						<div class="nb-last">آخر خطأ: {selected.lastError}</div>
					{/if}

					<!-- the named action drops the query string, so carry the selection in the action URL:
					     otherwise the reload after a resend selects another message -->
					<form
						method="POST"
						action="?/resend&id={selectedId}&filter={page.filter}"
						use:enhance
						class="nb-resend"
					>
						<input type="hidden" name="id" value={selected.id} />
						<Button type="submit" variant="default">إعادة إرسال هذه الرسالة</Button>
					</form>
				{:else}
					<p class="nb-none">اختر رسالة من الجدول لعرض نصها وسجل محاولاتها.</p>
				{/if}
			</aside>
		</div>
	</div>
</AppShell>

<style>
	.nb-page {
		display: flex;
		flex-direction: column;
		min-height: 0;
		flex: 1;
	}

	.nb-head {
		display: flex;
		align-items: flex-end;
		flex-wrap: wrap;
		gap: 12px;
		padding: 14px 20px 12px;
		border-bottom: 1px solid var(--line-1);
	}
	.nb-title {
		margin: 0;
		font-size: var(--fs-h1);
		font-weight: 600;
		line-height: 1.25;
	}
	.nb-sub {
		font-size: var(--fs-meta);
		color: var(--tx-3);
		margin-top: 2px;
	}
	.nb-acts {
		margin-inline-start: auto;
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
	}

	.nb-tabs {
		display: flex;
		align-items: center;
	}
	.nb-tabs a {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 5px 10px;
		font-size: var(--fs-meta);
		color: var(--tx-2);
		text-decoration: none;
		border: 1px solid transparent;
		border-bottom-color: var(--line-2);
	}
	.nb-tabs a:hover {
		color: var(--tx-1);
		background: var(--state-hover);
	}
	.nb-tabs a.on {
		color: var(--tx-1);
		border-color: var(--line-2);
		border-bottom-color: transparent;
	}
	.nb-count {
		font-family: var(--f-mono);
		font-size: 13px;
		color: var(--tx-3);
	}
	.nb-tabs a.on .nb-count {
		color: var(--brand-accent);
	}

	.nb-note {
		margin: 0;
		padding: 8px 20px;
		font-size: var(--fs-meta);
		line-height: 1.6;
		color: var(--tx-2);
		background: var(--bg-3);
		border-bottom: 1px solid var(--line-1);
	}

	.nb-banner {
		margin: 10px 20px 0;
		padding: 8px 12px;
		font-size: var(--fs-body);
		border: 1px solid var(--line-2);
		border-inline-start: 3px solid var(--brand-accent);
		background: var(--bg-2);
	}
	.nb-bad {
		border-inline-start-color: var(--st-fail);
		color: var(--st-fail-tx);
	}

	.nb-kpis {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		border-bottom: 1px solid var(--line-1);
		padding: 0 20px;
	}
	.nb-kpis > div {
		padding: 10px 0 12px;
		border-inline-start: 1px solid var(--line-1);
		padding-inline-start: 14px;
		min-width: 0;
	}
	.nb-kpis > div:first-child {
		border-inline-start: 0;
		padding-inline-start: 0;
	}
	.nb-kpis span {
		display: block;
		font-size: var(--fs-label);
		color: var(--tx-3);
		margin-bottom: 4px;
	}
	.nb-kpis b {
		display: inline-block;
		font-size: var(--fs-kpi);
		font-weight: 500;
		line-height: 1.05;
		margin-inline-end: 8px;
	}
	.nb-kpis em {
		display: inline;
		vertical-align: 2px;
		font-style: normal;
		font-size: 13px;
		color: var(--tx-3);
	}
	.nb-kpis em.up {
		color: var(--st-ok);
	}
	.nb-kpis em.down {
		color: var(--st-fail-tx);
	}

	.nb-grid {
		flex: 1;
		min-height: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr) 380px;
	}
	.nb-list {
		min-width: 0;
		overflow: auto;
		padding: 0 0 8px;
	}
	.nb-side {
		border-inline-start: 1px solid var(--line-2);
		background: var(--bg-2);
		padding: 14px 16px 18px;
		overflow: auto;
	}

	.nb-tbl {
		width: 100%;
		border-collapse: collapse;
		font-size: 13px;
	}
	.nb-tbl th {
		position: sticky;
		top: 0;
		background: var(--bg-2);
		text-align: start;
		font-weight: var(--label-weight);
		font-size: var(--fs-label);
		color: var(--tx-3);
		padding: 7px 10px;
		border-bottom: 1px solid var(--line-2);
		white-space: nowrap;
	}
	.nb-tbl td {
		padding: 7px 10px;
		border-bottom: 1px solid var(--line-1);
		vertical-align: middle;
	}
	.nb-tbl tbody tr:hover {
		background: var(--state-hover);
	}
	.nb-tbl tr.on {
		background: var(--state-selected);
	}
	.nb-tbl tr.on td {
		border-bottom-color: var(--line-2);
	}
	.w-r {
		width: 18px;
	}
	.nb-dot {
		display: inline-block;
		width: 5px;
		height: 5px;
		background: var(--brand-accent);
	}
	.nb-tbl tr.unread td {
		color: var(--tx-1);
	}
	.w-t {
		width: 62px;
	}
	.w-ch {
		width: 74px;
	}
	.w-tpl {
		width: 150px;
	}
	.w-st {
		width: 108px;
	}
	.w-n {
		width: 62px;
	}
	.w-err {
		width: 190px;
	}
	.w-a {
		width: 62px;
	}

	.nb-m {
		font-family: var(--f-mono);
		direction: ltr;
		unicode-bidi: isolate;
		font-variant-numeric: tabular-nums;
	}
	.nb-dim {
		color: var(--tx-3);
	}
	.nb-c {
		text-align: center;
	}
	.nb-rec {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}
	.nb-rec b {
		font-weight: 500;
	}
	.nb-rec span {
		font-size: 13px;
	}
	.nb-tpl {
		color: var(--tx-2);
		max-width: 150px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.nb-err {
		color: var(--tx-2);
		font-size: 13.5px;
		max-width: 190px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.nb-a {
		text-align: end;
	}

	.nb-tag {
		display: inline-block;
		padding: 1px 6px;
		border: 1px solid var(--line-2);
		font-size: 13px;
		color: var(--tx-2);
		white-space: nowrap;
	}

	.nb-st {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 13.5px;
		white-space: nowrap;
	}
	.nb-st i {
		width: 7px;
		height: 7px;
		display: block;
		flex: none;
	}
	.nb-ok i {
		border: 1px solid var(--st-ok);
		border-radius: 50%;
		box-shadow:
			inset 0 0 0 1.5px var(--bg-2),
			inset 0 0 0 4px var(--st-ok);
	}
	.nb-fail {
		color: var(--st-fail-tx);
	}
	.nb-fail i {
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
	.nb-wait i {
		border: 1px solid var(--tx-2);
	}

	.nb-btn {
		font: inherit;
		font-size: var(--fs-meta);
		padding: 6px 11px;
		border: 1px solid var(--line-2);
		background: none;
		color: var(--tx-2);
		cursor: pointer;
		white-space: nowrap;
	}
	.nb-btn:hover:not(:disabled) {
		color: var(--tx-1);
		border-color: var(--line-3);
		background: var(--state-hover);
	}
	.nb-btn:disabled {
		color: var(--state-disabled);
		cursor: not-allowed;
	}
	.nb-btn.sm {
		padding: 3px 9px;
		font-size: 13.5px;
		text-decoration: none;
		display: inline-block;
	}
	.nb-btn.pri {
		width: 100%;
		padding: 8px 11px;
		color: var(--brand-accent);
		border-color: var(--brand-accent);
	}
	.nb-btn.pri:hover {
		background: var(--accent-bg);
	}

	.nb-foot {
		padding: 9px 10px;
		font-size: var(--fs-label);
		color: var(--tx-3);
		border-top: 1px solid var(--line-1);
	}
	.nb-empty {
		padding: 26px 10px;
		text-align: center;
		color: var(--tx-3);
		font-size: var(--fs-body);
	}

	.nb-side-top {
		display: flex;
		align-items: center;
		gap: 8px;
		padding-bottom: 9px;
		border-bottom: 1px solid var(--line-1);
	}
	.nb-id {
		font-size: 13px;
	}
	.push {
		margin-inline-start: auto;
	}
	.nb-kv {
		margin: 8px 0 0;
	}
	.nb-kv > div {
		display: grid;
		grid-template-columns: 78px minmax(0, 1fr);
		gap: 10px;
		padding: 5px 0;
		border-bottom: 1px solid var(--line-1);
		font-size: 13px;
	}
	.nb-kv > div:last-child {
		border-bottom: 0;
	}
	.nb-kv dt {
		color: var(--tx-3);
		font-size: var(--fs-label);
	}
	.nb-kv dd {
		margin: 0;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.nb-h2 {
		font-size: var(--fs-meta);
		color: var(--tx-3);
		padding-bottom: 6px;
		border-bottom: 1px solid var(--line-2);
		margin: 16px 0 8px;
	}
	.nb-body {
		font-size: 13px;
		line-height: 1.75;
		white-space: pre-wrap;
		border: 1px solid var(--line-1);
		background: var(--bg-3);
		padding: 9px 11px;
	}
	.nb-none {
		font-size: 13px;
		color: var(--tx-3);
		margin: 6px 0;
	}
	.nb-tl {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.nb-tl li {
		display: grid;
		grid-template-columns: 12px minmax(0, 1fr);
		gap: 8px;
		position: relative;
		padding-bottom: 10px;
	}
	.nb-tl li::before {
		content: '';
		position: absolute;
		inset-inline-start: 2px;
		top: 10px;
		bottom: 0;
		width: 1px;
		background: var(--line-2);
	}
	.nb-tl li:last-child {
		padding-bottom: 0;
	}
	.nb-tl li:last-child::before {
		display: none;
	}
	.nb-d {
		width: 5px;
		height: 5px;
		margin-top: 5px;
		background: var(--st-ok);
	}
	.nb-tl li.fail .nb-d {
		background: var(--st-fail);
	}
	.nb-row {
		display: flex;
		align-items: baseline;
		gap: 8px;
	}
	.nb-row b {
		font-size: 13px;
		font-weight: 500;
	}
	.nb-row span {
		font-size: 13px;
		margin-inline-start: auto;
	}
	.nb-err-t {
		margin: 2px 0 0;
		font-size: 13.5px;
		color: var(--st-fail-tx);
	}
	.nb-last {
		margin-top: 10px;
		padding: 7px 10px;
		font-size: 13.5px;
		color: var(--st-fail-tx);
		border: 1px solid var(--st-fail);
		border-inline-start-width: 3px;
		background: var(--bg-2);
	}
	.nb-resend {
		margin-top: 14px;
	}

	@media (max-width: 1000px) {
		.nb-grid {
			grid-template-columns: minmax(0, 1fr);
		}
		.nb-side {
			border-inline-start: 0;
			border-top: 1px solid var(--line-2);
		}
		.nb-kpis {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.nb-kpis > div:nth-child(3) {
			border-inline-start: 0;
			padding-inline-start: 0;
		}
		.w-err,
		.nb-err,
		.w-tpl,
		.nb-tpl {
			display: none;
		}
		.nb-tbl {
			min-width: 460px;
		}
		.nb-list {
			overflow-x: auto;
		}
		.nb-rec span {
			white-space: nowrap;
		}
	}
</style>
