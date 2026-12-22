<script lang="ts" module>
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	function formatCount(n: number): string {
		return new Intl.NumberFormat('en-US').format(n);
	}
</script>

<script lang="ts">
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import AppShell from '#lib/features/shell/AppShell.svelte';
	import StatusPill from '#lib/features/console/StatusPill.svelte';
	import { formatDateTime, formatMoney } from '#lib/format.ts';

	let { data }: PageProps = $props();
	const results = $derived(data.results);
	const q = $derived(data.q);
</script>

<svelte:head>
	<title>البحث · وصل</title>
</svelte:head>

<AppShell title="البحث" crumb="النظام · البحث" active="">
	<div class="page">
		<div class="phead">
			<div>
				<h2>البحث السريع</h2>
				<div class="sub">كود، رمز متابعة، هاتف، أو اسم</div>
			</div>
		</div>

		<Card.Root style="margin-bottom:12px">
			<Card.Content>
				<form method="GET" action="/admin/search" style="display:flex;gap:8px;flex-wrap:wrap">
					<label class="field" style="flex:1;min-width:240px;margin:0">
						<span class="lb">عبارة البحث</span>
						<div class="input">
							<Input
								type="search"
								name="q"
								value={q}
								placeholder="مثال: EG-000214 أو 0100 659 7087"
								autocomplete="off"
							/>
						</div>
					</label>
					<Button type="submit" style="align-self:flex-end" variant="default">بحث</Button>
				</form>
			</Card.Content>
		</Card.Root>

		{#if q}
			<Card.Root>
				<Card.Header>
					<h3>نتائج البحث عن «{q}»</h3>
					<div class="r">
						<span class="tag">
							يعرض {formatCount(results.length)}{results.length >= 40
								? ' (الحد الأقصى للعرض، ضيّق البحث)'
								: ''}
						</span>
					</div>
				</Card.Header>
				<Card.Content style="padding:0;overflow-x:auto">
					{#if results.length === 0}
						<div class="empty" style="padding:26px 16px;text-align:center">
							لا توجد شحنات مطابقة. جرب كود الشحنة كاملا، أو جزءا من رقم الهاتف، أو اسم المستلم.
						</div>
					{:else}
						<Table.Root>
							<Table.Header>
								<Table.Row>
									<Table.Head class="w-code">الكود</Table.Head>
									<Table.Head>المستلم</Table.Head>
									<Table.Head>الهاتف</Table.Head>
									<Table.Head>المنطقة</Table.Head>
									<Table.Head>الحالة</Table.Head>
									<Table.Head class="ta-end">التحصيل</Table.Head>
									<Table.Head>التسجيل</Table.Head>
								</Table.Row>
							</Table.Header>
							<Table.Body>
								{#each results as r (r.id)}
									<Table.Row>
										<Table.Cell>
											<a class="code" href={resolve('/shipment/[code]', { code: r.code })}>
												{r.code}
											</a>
										</Table.Cell>
										<Table.Cell>{r.recipientName}</Table.Cell>
										<Table.Cell class="mono" dir="ltr">{r.recipientPhone}</Table.Cell>
										<Table.Cell>{r.areaName ?? '—'}</Table.Cell>
										<Table.Cell><StatusPill status={r.status} label={r.statusLabel} /></Table.Cell>
										<Table.Cell class="ta-end">{formatMoney(r.codAmount)}</Table.Cell>
										<Table.Cell class="muted">{formatDateTime(r.createdAt)}</Table.Cell>
									</Table.Row>
								{/each}
							</Table.Body>
						</Table.Root>
					{/if}
				</Card.Content>
			</Card.Root>
		{:else}
			<Card.Root>
				<Card.Content>
					<div class="empty" style="padding:22px 12px;text-align:center">
						اكتب كود الشحنة أو رقم هاتف المستلم في الأعلى ثم اضغط «بحث».
					</div>
				</Card.Content>
			</Card.Root>
		{/if}
	</div>
</AppShell>

<style>
	/* at 390 the result table is wider than the screen; it scrolls inside its card
	   instead of running off the edge with the status column cut in half */
	.card-bd {
		-webkit-overflow-scrolling: touch;
	}
	:global(.tbl) {
		min-width: 0;
	}
	@media (max-width: 900px) {
		/* the status is the column a person came for; area, collection and the
		   timestamp are the ones that can wait for the shipment page */
		:global(.tbl thead th:nth-child(4)),
		:global(.tbl tbody td:nth-child(4)),
		:global(.tbl thead th:nth-child(6)),
		:global(.tbl tbody td:nth-child(6)),
		:global(.tbl thead th:nth-child(7)),
		:global(.tbl tbody td:nth-child(7)) {
			display: none;
		}
	}
</style>
