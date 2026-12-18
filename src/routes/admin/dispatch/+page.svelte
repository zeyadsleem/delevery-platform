<script lang="ts">
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import AppShell from '#lib/components/AppShell.svelte';
	import {
		allowedTransitions,
		statusLabel,
		type ShipmentStatus
	} from '#lib/domain/state-machine.ts';
	import { relativeAge, formatNumber } from '#lib/format.ts';

	type FormState = { error?: string; ok?: boolean; assigned?: number } | null;
	let { data, form }: Omit<PageProps, 'form'> & { form: FormState } = $props();
	const f = $derived(form);

	let dragId = $state('');
	let dragColumn = $state('');
	let dragOver = $state('');
	let moveForm: HTMLFormElement | undefined = $state();
	let busy = $state(false);

	const courierStatusLabel: Record<string, string> = {
		available: 'متاح',
		busy: 'مشغول',
		offline: 'غير متصل'
	};
	const courierPill: Record<string, string> = {
		available: 'ok',
		busy: 'info',
		offline: 'neutral'
	};
	const colTone: Record<string, string> = {
		new: 'neutral',
		branch: 'info',
		courier: 'warn',
		failed: 'danger'
	};
	const avatarClass = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'];

	function onDragStart(event: DragEvent, id: string) {
		dragId = id;
		if (event.dataTransfer) {
			event.dataTransfer.effectAllowed = 'move';
			event.dataTransfer.setData('text/plain', id);
		}
	}

	function onDragEnd() {
		dragId = '';
		dragOver = '';
	}

	function onDragOver(event: DragEvent, key: string) {
		event.preventDefault();
		dragOver = key;
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
	}

	async function onDrop(event: DragEvent, key: string) {
		event.preventDefault();
		const id = event.dataTransfer?.getData('text/plain') || dragId;
		dragOver = '';
		if (!id) return;
		dragId = id;
		dragColumn = key;
		await tick();
		moveForm?.requestSubmit();
	}

	const enhanceMove = () => {
		busy = true;
		return async ({ update }: { update: (opts?: { reset?: boolean }) => Promise<void> }) => {
			busy = false;
			dragId = '';
			dragColumn = '';
			await update();
		};
	};

	function transitionOptions(status: ShipmentStatus): ShipmentStatus[] {
		return allowedTransitions(status).filter((s) => s !== 'out_for_delivery' || true);
	}
</script>

<svelte:head>
	<title>لوحة التوزيع · شركة النور للتوصيل</title>
</svelte:head>

<AppShell title="لوحة التوزيع" crumb="التشغيل · التوزيع" active="dispatch">
	<div class="page">
		<div class="phead">
			<div>
				<h2>لوحة التوزيع</h2>
				<div class="sub">
					{formatNumber(data.board.pendingCount)} شحنة على اللوحة · {data.board.branchName} · السحب بين
					الأعمدة يغير الحالة ويكتب سطراً في سجل العمليات
				</div>
			</div>
			<div class="act">
				<div class="seg">
					<a href={resolve('/admin/dispatch')}>
						<button class={!data.board.branchId ? 'on' : ''}>الكل</button>
					</a>
					{#each data.board.branches.slice(0, 3) as b (b.id)}
						<a href={resolve(`/admin/dispatch?branch=${b.id}`)}>
							<button class={data.board.branchId === b.id ? 'on' : ''}>{b.city}</button>
						</a>
					{/each}
				</div>
				<a
					class="btn"
					href={resolve(`/admin/dispatch?branch=${data.board.branchId ?? ''}`)}
					aria-label="تحديث اللوحة"
				>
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
						<path d="M13 8a5 5 0 11-1.5-3.5M13 2.8v2.7h-2.7" />
					</svg>
					تحديث
				</a>
				<form method="POST" action="?/auto" use:enhance>
					<button class="btn pri" type="submit" disabled={busy}>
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
							<path d="M2.5 8h11M9.5 4l4 4-4 4" />
						</svg>
						وزّع آلياً
					</button>
				</form>
			</div>
		</div>

		{#if f?.error}
			<div class="banner danger" role="alert" style="margin-bottom:12px">
				<div>{f.error}</div>
			</div>
		{:else if f?.ok}
			<div class="banner ok" role="status" style="margin-bottom:12px">
				<div>
					{#if f.assigned}
						تم توزيع {formatNumber(f.assigned)} شحنة على المناديب.
					{:else}
						تم تحديث حالة الشحنة.
					{/if}
				</div>
			</div>
		{/if}

		<div class="g4 grid" style="margin-bottom:12px">
			{#each data.board.couriers.slice(0, 4) as c, i (c.id)}
				<div class="card strip" style="padding:11px 12px">
					<div style="display:flex;align-items:center;gap:8px">
						<div class="avatar {avatarClass[i % avatarClass.length]}">{c.name.slice(0, 1)}</div>
						<div style="min-width:0">
							<div class="nm b" style="font-size:12.5px">{c.name}</div>
							<div class="tiny muted">
								<span class="code">{c.code}</span> · {courierStatusLabel[c.status] ?? c.status}
							</div>
						</div>
						<div style="margin-inline-start:auto">
							<span class="pill {courierPill[c.status] ?? 'neutral'}">
								{courierStatusLabel[c.status] ?? c.status}
							</span>
						</div>
					</div>
					<div class="bar thin" style="margin-top:9px">
						<i
							style={`width:${Math.min(100, Math.round((c.load / Math.max(1, c.capacity)) * 100))}%`}
						></i>
					</div>
					<div
						style="display:flex;justify-content:space-between;margin-top:5px;font-size:10.5px;color:var(--ink-500)"
					>
						<span>الحمل {c.load} من {c.capacity}</span>
						<span>
							عهدة <span class="amount">
								<bdi>{formatNumber(c.custody)}</bdi><span class="cur">ج.م</span>
							</span>
						</span>
					</div>
				</div>
			{:else}
				<div class="card" style="padding:11px 12px;grid-column:1/-1">
					<div class="empty">لا يوجد مناديب في هذا الفرع.</div>
				</div>
			{/each}
		</div>

		<form method="POST" action="?/move" use:enhance={enhanceMove} bind:this={moveForm} hidden>
			<input type="hidden" name="shipmentId" bind:value={dragId} />
			<input type="hidden" name="column" bind:value={dragColumn} />
		</form>

		<div class="board">
			{#each data.board.columns as col (col.key)}
				<div class="col">
					<div class="col-hd">
						<span class="pill plain {colTone[col.key]}"> </span>
						<span class="t">{col.title}</span>
						<span class="n">{formatNumber(col.count)}</span>
						<span class="sum">{formatNumber(col.totalCod)} ج.م</span>
					</div>
					<div
						class="col-bd"
						class:drag-over={dragOver === col.key}
						role="list"
						ondragover={(e) => onDragOver(e, col.key)}
						ondragleave={() => (dragOver = dragOver === col.key ? '' : dragOver)}
						ondrop={(e) => onDrop(e, col.key)}
					>
						{#each col.cards as card (card.id)}
							<div
								class="ticket"
								class:pick={card.status === 'out_for_delivery'}
								draggable="true"
								role="listitem"
								ondragstart={(e) => onDragStart(e, card.id)}
								ondragend={onDragEnd}
							>
								<div class="r1">
									<a
										class="code"
										href={resolve('/shipment/[code]', { code: card.code })}
										title="تفاصيل الشحنة"
									>
										{card.code}
									</a>
									<span class="amt">
										{#if card.codAmount > 0}
											<span class="amount">
												<bdi>{formatNumber(card.codAmount)}</bdi><span class="cur">ج.م</span>
											</span>
										{:else}
											<span class="muted">—</span>
										{/if}
									</span>
								</div>
								<div class="where">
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
										<path
											d="M8 14.5s4.5-4 4.5-7a4.5 4.5 0 10-9 0c0 3 4.5 7 4.5 7z M8 7.6a1.6 1.6 0 100-3.2 1.6 1.6 0 000 3.2z"
										/>
									</svg>
									<span>{card.areaName || '—'}</span>
									{#if card.status !== 'registered' && card.status !== 'out_for_delivery'}
										<span class="pill plain neutral" style="margin-inline-start:auto">
											{card.statusLabel}
										</span>
									{/if}
								</div>
								<div class="ft">
									<span class="tag">{card.courierName || card.merchantName || '—'}</span>
									<span class="age">
										{card.status === 'failed_delivery' && card.failureReason
											? card.failureReason
											: relativeAge(card.createdAt, data.board.now)}
									</span>
									<details class="tmenu">
										<summary aria-label={`نقل الشحنة ${card.code}`}>⋯</summary>
										<div class="tmenu-pop">
											{#if transitionOptions(card.status).length === 0}
												<div class="tiny muted" style="padding:6px 8px">لا توجد خطوة تالية.</div>
											{/if}
											{#each transitionOptions(card.status) as to (to)}
												<form method="POST" action="?/transition" use:enhance>
													<input type="hidden" name="shipmentId" value={card.id} />
													<input type="hidden" name="to" value={to} />
													{#if to === 'out_for_delivery'}
														<label class="tiny muted" for={`cr-${card.id}`}>المندوب</label>
														<select
															id={`cr-${card.id}`}
															name="courierId"
															class="input"
															style="height:28px;font-size:11px"
														>
															{#each data.board.couriers as c (c.id)}
																<option value={c.id} selected={c.id === card.courierId}>
																	{c.name} ({c.load}/{c.capacity})
																</option>
															{/each}
														</select>
													{/if}
													{#if to === 'failed_delivery'}
														<input
															class="input"
															name="failureReason"
															placeholder="سبب تعذر التسليم"
															style="height:28px;font-size:11px"
														/>
													{/if}
													<button
														class="btn sm"
														type="submit"
														style="width:100%;justify-content:center"
													>
														{to === 'out_for_delivery' ? 'توزيع على المندوب' : statusLabel(to)}
													</button>
												</form>
											{/each}
										</div>
									</details>
								</div>
							</div>
						{:else}
							<div class="empty">لا توجد شحنات.</div>
						{/each}
						<div class="drop">أفلت شحنة هنا</div>
					</div>
				</div>
			{/each}
		</div>
	</div>
	<div
		class="foot-note"
		style="padding:0 22px 18px;font-size:11px;color:var(--ink-400);text-align:center"
	>
		كل الأوقات بتوقيت بغداد (UTC+3) · البيانات المعروضة من قاعدة بيانات التشغيل
	</div>
</AppShell>
