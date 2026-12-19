<script lang="ts">
	import { resolve } from '$app/paths';
	import { SvelteSet } from 'svelte/reactivity';
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';
	import { tonePill } from '#lib/status.ts';
	import { formatDateTime, formatNumber, formatTime, countLabelAr } from '#lib/format.ts';

	type FormState = {
		error?: string;
		ok?: boolean;
		message?: string;
		entryNo?: string;
	} | null;
	let { data, form }: Omit<PageProps, 'form'> & { form: FormState } = $props();
	const f = $derived(form);
	const page = $derived(data);
	const board = $derived(page.board);
	const courier = $derived(board.courier);
	const nextTask = $derived(board.nextTask);
	const queue = $derived(board.queue);
	const view = $derived(page.view);

	let failOpen = $state(false);
	let geoError = $state('');

	const afterSubmit =
		(onSuccess?: () => void) =>
		() =>
		async ({ result, update }: { result: { type: string }; update: () => Promise<void> }) => {
			if (result.type === 'success') onSuccess?.();
			await update();
		};

	const pages = [
		{ key: 'tasks', label: 'المهام', href: '/courier' },
		{ key: 'map', label: 'الخريطة', href: '/courier?view=map' },
		{ key: 'wallet', label: 'العهدة', href: '/courier?view=wallet' },
		{ key: 'account', label: 'حسابي', href: '/courier?view=account' }
	] as const;

	const areaByName = $derived(new Map(page.areas.map((a) => [a.name, a])));

	const mapPoints = $derived.by(() => {
		const points: {
			id: string;
			label: string;
			lat: number;
			lng: number;
			kind: 'courier' | 'task';
		}[] = [
			{
				id: 'me',
				label: courier.name,
				lat: courier.lat,
				lng: courier.lng,
				kind: 'courier'
			}
		];
		const seen = new SvelteSet<string>();
		for (const t of board.tasks) {
			const area = areaByName.get(t.areaName);
			if (!area || seen.has(area.id)) continue;
			seen.add(area.id);
			points.push({ id: area.id, label: area.name, lat: area.lat, lng: area.lng, kind: 'task' });
		}
		return points;
	});

	const bounds = $derived.by(() => {
		let minLat = Infinity;
		let maxLat = -Infinity;
		let minLng = Infinity;
		let maxLng = -Infinity;
		for (const p of mapPoints) {
			minLat = Math.min(minLat, p.lat);
			maxLat = Math.max(maxLat, p.lat);
			minLng = Math.min(minLng, p.lng);
			maxLng = Math.max(maxLng, p.lng);
		}
		if (!Number.isFinite(minLat)) {
			return { minLat: 33.2, maxLat: 33.45, minLng: 44.2, maxLng: 44.55 };
		}
		const padLat = Math.max(0.02, (maxLat - minLat) * 0.15);
		const padLng = Math.max(0.02, (maxLng - minLng) * 0.15);
		return {
			minLat: minLat - padLat,
			maxLat: maxLat + padLat,
			minLng: minLng - padLng,
			maxLng: maxLng + padLng
		};
	});

	function pos(p: { lat: number; lng: number }): { x: number; y: number } {
		const b = bounds;
		const x = ((p.lng - b.minLng) / (b.maxLng - b.minLng)) * 320;
		const y = ((b.maxLat - p.lat) / (b.maxLat - b.minLat)) * 220;
		return { x: Math.max(10, Math.min(310, x)), y: Math.max(10, Math.min(210, y)) };
	}

	function locate(e: MouseEvent): void {
		geoError = '';
		const formEl = (e.currentTarget as HTMLButtonElement).closest('form');
		if (!formEl) return;
		if (!navigator.geolocation) {
			geoError = 'المتصفح لا يدعم تحديد الموقع.';
			return;
		}
		navigator.geolocation.getCurrentPosition(
			(p) => {
				const latEl = formEl.querySelector<HTMLInputElement>('input[name="lat"]');
				const lngEl = formEl.querySelector<HTMLInputElement>('input[name="lng"]');
				if (!latEl || !lngEl) return;
				latEl.value = p.coords.latitude.toFixed(6);
				lngEl.value = p.coords.longitude.toFixed(6);
				formEl.requestSubmit();
			},
			() => {
				geoError = 'تعذر قراءة موقعك. تأكد من السماح بالوصول للموقع.';
			},
			{ enableHighAccuracy: true, timeout: 10000 }
		);
	}
</script>

<svelte:head>
	<title>شاشة المندوب · شركة النور للتوصيل</title>
</svelte:head>

<div class="phone-stage">
	<div class="phone">
		<div class="ph-status">
			<span>9:41</span>
			<span class="r">
				<span class="mono" style="font-size:10px">4G</span>
				<svg
					width="17"
					height="10"
					viewBox="0 0 17 10"
					fill="none"
					stroke="currentColor"
					stroke-width="1.2"
					aria-hidden="true"
				>
					<rect x="0.6" y="0.6" width="13" height="8.8" rx="2.4" /><rect
						x="2"
						y="2"
						width="9.5"
						height="6"
						rx="1.4"
						fill="currentColor"
						stroke="none"
					/><path d="M15.4 3.6v2.8" />
				</svg>
			</span>
		</div>

		<div class="ph-head">
			<div class="avatar lg a1">{courier.name.trim().charAt(0) || 'م'}</div>
			<div style="min-width:0">
				<div class="ttl">{courier.name}</div>
				<div class="sub">{courier.vehicle} · {board.branchName}</div>
			</div>
			<div style="margin-inline-start:auto;text-align:end">
				<div class="tiny muted">المهام</div>
				<div class="b" style="font-size:13px;font-variant-numeric:tabular-nums">
					{board.doneToday} من {board.doneToday + board.totalTasks}
				</div>
			</div>
		</div>

		<div class="ph-body">
			{#if f?.error}
				<div class="banner danger" role="alert" style="margin:0">{f.error}</div>
			{:else if f?.ok}
				<div class="banner ok" role="status" style="margin:0">{f.message}</div>
			{/if}

			{#if view === 'tasks'}
				{#if nextTask}
					<div class="ph-card hero">
						<div
							style="display:flex;align-items:center;gap:6px;font-size:11px;color:rgba(255,255,255,.7)"
						>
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
								<path
									d="M2.5 5.2l5.5-2.7 5.5 2.7v5.6L8 13.5 2.5 10.8zM2.5 5.2L8 8l5.5-2.8M8 8v5.5"
								/>
							</svg><span>المهمة التالية</span>
							<span style="margin-inline-start:auto;color:#fff" class="code">{nextTask.code}</span>
						</div>
						<div style="font-size:19px;font-weight:600;margin-top:8px">
							{nextTask.recipientName}
						</div>
						<div style="font-size:12px;color:rgba(255,255,255,.72);margin-top:2px">
							{nextTask.areaName} · {nextTask.recipientAddress}
						</div>
						<div
							style="display:flex;align-items:center;gap:14px;margin-top:12px;padding-top:11px;border-top:1px solid rgba(255,255,255,.16)"
						>
							<div>
								<div style="font-size:10.5px;color:rgba(255,255,255,.6)">مبلغ التحصيل</div>
								<div style="font-size:16px;font-weight:600;font-variant-numeric:tabular-nums">
									{formatNumber(nextTask.codAmount)}
									<span style="font-size:11px;font-weight:400">ج.م</span>
								</div>
							</div>
							<div>
								<div style="font-size:10.5px;color:rgba(255,255,255,.6)">الهاتف</div>
								<div class="code" style="font-size:13px;color:#fff;margin-top:2px" dir="ltr">
									{nextTask.recipientPhone}
								</div>
							</div>
						</div>
					</div>

					<div style="display:flex;gap:8px">
						<form
							method="POST"
							action="?/deliver"
							style="flex:1"
							use:enhance={afterSubmit(() => (failOpen = false))}
						>
							<input type="hidden" name="shipmentId" value={nextTask.id} />
							<button type="submit" class="ph-btn pri">
								<svg
									width="18"
									height="18"
									viewBox="0 0 16 16"
									fill="none"
									stroke="currentColor"
									stroke-width="1.5"
									stroke-linecap="round"
									stroke-linejoin="round"
									aria-hidden="true"
								>
									<path d="M3.4 8.4l3 3 6.2-6.6" />
								</svg> تم التسليم
							</button>
						</form>
						<button
							type="button"
							class="ph-btn sec"
							style="flex:0 0 116px"
							onclick={() => (failOpen = !failOpen)}
						>
							<svg
								width="16"
								height="16"
								viewBox="0 0 16 16"
								fill="none"
								stroke="currentColor"
								stroke-width="1.5"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								<path d="M4 4l8 8M12 4l-8 8" />
							</svg> تعذر
						</button>
					</div>

					{#if failOpen}
						<form
							method="POST"
							action="?/fail"
							class="ph-card"
							style="display:flex;flex-direction:column;gap:9px"
							use:enhance={afterSubmit(() => (failOpen = false))}
						>
							<input type="hidden" name="shipmentId" value={nextTask.id} />
							<label class="field" style="margin:0">
								<span class="lb">سبب تعذر التسليم</span>
								<div class="input">
									<input
										type="text"
										name="reason"
										minlength="2"
										maxlength="160"
										placeholder="مثال: العميل لا يرد / العنوان غير موجود"
										required
									/>
								</div>
							</label>
							<button type="submit" class="ph-btn sec">تأكيد تعذر التسليم</button>
						</form>
					{/if}

					<a class="ph-btn ghost" href={`tel:${nextTask.recipientPhone.replace(/\s+/g, '')}`}>
						<svg
							width="16"
							height="16"
							viewBox="0 0 16 16"
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path
								d="M5.6 2.4H3.2A1 1 0 002.2 3.5c0 5.7 4.6 10.3 10.3 10.3a1 1 0 001.1-1v-2.4l-2.6-.8-1.2 1.5a9.6 9.6 0 01-4.2-4.2L7.1 5z"
							/>
						</svg> اتصال بالعميل
					</a>
				{:else}
					<div class="ph-card hero">
						<div style="font-size:11px;color:rgba(255,255,255,.7)">المهمة التالية</div>
						<div style="font-size:17px;font-weight:600;margin-top:6px">
							{board.status === 'offline' ? 'أنت غير متصل حاليا' : 'لا توجد مهام مسندة إليك حاليا'}
						</div>
						<div style="font-size:12px;color:rgba(255,255,255,.72);margin-top:3px">
							{board.deliveredToday > 0
								? `أنجزت ${board.deliveredToday} تسليم اليوم — أحسنت!`
								: 'سيظهر هنا أول إسناد من مسؤول التوزيع.'}
						</div>
					</div>
				{/if}

				<div class="ph-card">
					<div style="display:flex;align-items:center;gap:6px;margin-bottom:2px">
						<span class="b" style="font-size:12.5px">العهدة والفلوس</span>
						<span class="tag" style="margin-inline-start:auto">إغلاق آخر الوردية</span>
					</div>
					<div style="display:flex;justify-content:space-between;margin-top:8px">
						<div>
							<div class="tiny muted">نقدية معك</div>
							<div class="b" style="font-size:15px;font-variant-numeric:tabular-nums">
								{formatNumber(board.custody)}
							</div>
						</div>
						<div>
							<div class="tiny muted">المحصل اليوم</div>
							<div class="b" style="font-size:15px;font-variant-numeric:tabular-nums">
								{formatNumber(board.collectedToday)}
							</div>
						</div>
						<div style="text-align:end">
							<div class="tiny muted">أجارك اليوم</div>
							<div class="b" style="font-size:15px;font-variant-numeric:tabular-nums">
								{formatNumber(board.wageToday)}
							</div>
						</div>
					</div>
				</div>

				<div class="ph-card">
					<div style="display:flex;align-items:center;gap:6px;margin-bottom:4px">
						<span class="b" style="font-size:12.5px">بعدها على الطريق</span>
						<span class="tag" style="margin-inline-start:auto">
							{countLabelAr(queue.length, 'محطة واحدة', 'محطتان', 'محطات', 'محطة')}
						</span>
					</div>
					{#each queue as t (t.id)}
						<div
							style="display:flex;align-items:center;gap:9px;padding:8px 0;border-bottom:1px solid var(--line)"
						>
							<div style="min-width:0">
								<div class="b" style="font-size:12.5px"><span class="code">{t.code}</span></div>
								<div class="tiny muted">{t.areaName} · {t.recipientName}</div>
							</div>
							<div style="margin-inline-start:auto;text-align:end">
								{#if t.codAmount > 0}
									<span class="amount">
										<bdi>{formatNumber(t.codAmount)}</bdi><span class="cur">ج.م</span>
									</span>
								{:else}
									<span class="muted">—</span>
								{/if}
								<div style="font-size:11px;margin-top:2px">
									<span class="pill {tonePill(t.tone)}">{t.statusLabel}</span>
								</div>
							</div>
						</div>
					{:else}
						<div class="tiny muted" style="padding:8px 0">لا توجد شحنات أخرى على الطريق.</div>
					{/each}
				</div>
			{:else if view === 'map'}
				<div class="ph-card">
					<div style="display:flex;align-items:center;gap:6px;margin-bottom:8px">
						<span class="b" style="font-size:12.5px">موقعك ومهامك</span>
						<span class="tag" style="margin-inline-start:auto">{board.tasks.length} مهمة</span>
					</div>
					<svg
						viewBox="0 0 320 220"
						style="width:100%;height:auto;border-radius:10px;background:#f5f0e7;border:1px solid var(--line)"
						role="img"
						aria-label="خريطة تقريبية لموقع المندوب ومهامه"
					>
						<g stroke="#e7dfd1" stroke-width="1">
							<path d="M0 55H320M0 110H320M0 165H320M80 0V220M160 0V220M240 0V220" />
						</g>
						{#each mapPoints as p (p.id)}
							{@const xy = pos(p)}
							{#if p.kind === 'courier'}
								<circle cx={xy.x} cy={xy.y} r="9" fill="rgba(31,122,90,.18)" />
								<circle cx={xy.x} cy={xy.y} r="5" fill="#1f7a5a" stroke="#fff" stroke-width="1.5" />
								<text
									x={xy.x}
									y={xy.y - 12}
									text-anchor="middle"
									font-size="9"
									fill="#1f7a5a"
									font-weight="700"
								>
									موقعك
								</text>
							{:else}
								<circle cx={xy.x} cy={xy.y} r="4" fill="#b26a2c" stroke="#fff" stroke-width="1.2" />
								<text x={xy.x} y={xy.y + 14} text-anchor="middle" font-size="8.5" fill="#6b5b45">
									{p.label}
								</text>
							{/if}
						{/each}
					</svg>
					<div class="tiny muted" style="margin-top:7px">
						آخر تحديث للموقع: {formatTime(courier.lastPingAt)}
					</div>
				</div>
				<form
					method="POST"
					action="?/updatePosition"
					style="display:flex;flex-direction:column;gap:7px"
					use:enhance={afterSubmit(() => (geoError = ''))}
				>
					<input type="hidden" name="lat" value={courier.lat} />
					<input type="hidden" name="lng" value={courier.lng} />
					<button type="button" class="ph-btn ink" onclick={locate}>
						<svg
							width="17"
							height="17"
							viewBox="0 0 16 16"
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path
								d="M8 14.5s4.5-4 4.5-7a4.5 4.5 0 10-9 0c0 3 4.5 7 4.5 7zM8 7.6a1.6 1.6 0 100-3.2 1.6 1.6 0 000 3.2z"
							/>
						</svg> تحديث موقعي
					</button>
					{#if geoError}
						<div class="banner danger" role="alert" style="margin:0">{geoError}</div>
					{/if}
				</form>
				<div class="ph-card">
					<div class="b" style="font-size:12.5px;margin-bottom:4px">مهام اليوم حسب المنطقة</div>
					{#each board.tasks as t (t.id)}
						<div
							style="display:flex;align-items:center;gap:9px;padding:7px 0;border-bottom:1px solid var(--line)"
						>
							<div style="min-width:0">
								<div class="b" style="font-size:12.5px"><span class="code">{t.code}</span></div>
								<div class="tiny muted">{t.areaName} · {t.recipientName}</div>
							</div>
							<span class="pill {tonePill(t.tone)}" style="margin-inline-start:auto">
								{t.statusLabel}
							</span>
						</div>
					{:else}
						<div class="tiny muted">لا توجد مهام حالية.</div>
					{/each}
				</div>
			{:else if view === 'wallet'}
				<div class="ph-card">
					<div style="display:flex;align-items:center;gap:6px;margin-bottom:2px">
						<span class="b" style="font-size:12.5px">العهدة النقدية</span>
						<span class="tag" style="margin-inline-start:auto">
							{board.status === 'busy' ? 'في مهمة' : 'متاح'}
						</span>
					</div>
					<div style="display:flex;justify-content:space-between;margin-top:8px">
						<div>
							<div class="tiny muted">نقدية معك</div>
							<div class="b" style="font-size:15px;font-variant-numeric:tabular-nums">
								{formatNumber(board.custody)}
							</div>
						</div>
						<div>
							<div class="tiny muted">المحصل اليوم</div>
							<div class="b" style="font-size:15px;font-variant-numeric:tabular-nums">
								{formatNumber(board.collectedToday)}
							</div>
						</div>
						<div style="text-align:end">
							<div class="tiny muted">أجارك اليوم</div>
							<div class="b" style="font-size:15px;font-variant-numeric:tabular-nums">
								{formatNumber(board.wageToday)}
							</div>
						</div>
					</div>
				</div>
				{#if board.custody > 0}
					<form
						method="POST"
						action="?/handover"
						class="ph-card"
						style="display:flex;flex-direction:column;gap:9px"
						use:enhance={afterSubmit()}
					>
						<div class="b" style="font-size:12.5px">توريد عهدة للفرع</div>
						<label class="field" style="margin:0">
							<span class="lb">المبلغ (ج.م)</span>
							<div class="input">
								<input
									type="number"
									name="amount"
									min="1"
									max={board.custody}
									step="1000"
									value={board.custody}
									required
									dir="ltr"
								/>
							</div>
						</label>
						<button type="submit" class="ph-btn ink">تسليم العهدة للفرع</button>
						<div class="tiny muted" style="text-align:center">
							الحد الأقصى: {formatNumber(board.custody)} ج.م
						</div>
					</form>
				{:else}
					<div class="ph-card tiny muted" style="text-align:center">
						لا توجد عهدة نقدية معك حاليا.
					</div>
				{/if}
				<div class="ph-card">
					<div style="display:flex;align-items:center;gap:6px;margin-bottom:4px">
						<span class="b" style="font-size:12.5px">آخر التسليمات</span>
						<span class="tag" style="margin-inline-start:auto">{page.recentDeliveries.length}</span>
					</div>
					{#each page.recentDeliveries as d (d.code + d.createdAt)}
						<div
							style="display:flex;align-items:center;gap:9px;padding:7px 0;border-bottom:1px solid var(--line)"
						>
							<div style="min-width:0">
								<div class="b" style="font-size:12px"><span class="code">{d.code}</span></div>
								<div class="tiny muted">{d.recipientName} · {formatDateTime(d.createdAt)}</div>
							</div>
							<div style="margin-inline-start:auto;text-align:end">
								{#if d.codAmount > 0}
									<span class="amount">
										<bdi>{formatNumber(d.codAmount)}</bdi><span class="cur">ج.م</span>
									</span>
								{:else}
									<span class="muted">—</span>
								{/if}
							</div>
						</div>
					{:else}
						<div class="tiny muted">لا توجد تسليمات بعد.</div>
					{/each}
				</div>
				<div class="ph-card">
					<div style="display:flex;align-items:center;gap:6px;margin-bottom:4px">
						<span class="b" style="font-size:12.5px">سجل التوريدات</span>
						<span class="tag" style="margin-inline-start:auto">{page.handovers.length}</span>
					</div>
					{#each page.handovers as h (h.entryNo)}
						<div
							style="display:flex;align-items:center;gap:9px;padding:7px 0;border-bottom:1px solid var(--line)"
						>
							<div style="min-width:0">
								<div class="b" style="font-size:12px"><span class="code">{h.entryNo}</span></div>
								<div class="tiny muted">{h.description}</div>
							</div>
							<div class="tiny muted" style="margin-inline-start:auto;white-space:nowrap">
								{formatDateTime(h.postedAt)}
							</div>
						</div>
					{:else}
						<div class="tiny muted">لا توجد توريدات مسجلة بعد.</div>
					{/each}
				</div>
			{:else}
				<div class="ph-card">
					<div style="display:flex;align-items:center;gap:10px">
						<div class="avatar lg a1">{courier.name.trim().charAt(0) || 'م'}</div>
						<div>
							<div class="b" style="font-size:14px">{courier.name}</div>
							<div class="tiny muted">{courier.code} · {courier.vehicle}</div>
						</div>
					</div>
					<div style="display:flex;flex-direction:column;margin-top:10px">
						<div class="kv">
							<dt>الفرع</dt>
							<dd style="margin-inline-start:auto" class="b">{board.branchName}</dd>
						</div>
						<div class="kv">
							<dt>الهاتف</dt>
							<dd style="margin-inline-start:auto" class="b" dir="ltr">{courier.phone}</dd>
						</div>
						<div class="kv">
							<dt>المنطقة</dt>
							<dd style="margin-inline-start:auto" class="b">{courier.zone}</dd>
						</div>
						<div class="kv">
							<dt>السعة اليومية</dt>
							<dd style="margin-inline-start:auto" class="b">{courier.capacity} شحنة</dd>
						</div>
						<div class="kv">
							<dt>الحالة</dt>
							<dd style="margin-inline-start:auto" class="b">
								{board.status === 'busy'
									? 'في مهمة'
									: board.status === 'offline'
										? 'غير متصل'
										: 'متاح'}
							</dd>
						</div>
						<div class="kv" style="border-bottom:0">
							<dt>آخر تحديث للموقع</dt>
							<dd style="margin-inline-start:auto" class="b">
								{formatDateTime(courier.lastPingAt)}
							</dd>
						</div>
					</div>
				</div>
				<div class="ph-card">
					<div class="b" style="font-size:12.5px;margin-bottom:4px">تطبيق المندوب</div>
					<div class="tiny muted" style="line-height:1.7">
						يمكنك تثبيت الشاشة كتطبيق على هاتفك والعمل بدون إنترنت مؤقتا؛ يتم إرسال التسليمات حين
						يعود الاتصال.
					</div>
				</div>
				<form method="POST" action="/logout">
					<button type="submit" class="ph-btn sec">تسجيل الخروج</button>
				</form>
			{/if}
		</div>

		<div class="ph-tab">
			{#each pages as p (p.key)}
				<a class={view === p.key ? 'on' : ''} href={resolve(p.href)}>
					{#if p.key === 'tasks'}
						<svg
							width="18"
							height="18"
							viewBox="0 0 16 16"
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path d="M2.5 5.2l5.5-2.7 5.5 2.7v5.6L8 13.5 2.5 10.8zM2.5 5.2L8 8l5.5-2.8M8 8v5.5" />
						</svg>
					{:else if p.key === 'map'}
						<svg
							width="18"
							height="18"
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
					{:else if p.key === 'wallet'}
						<svg
							width="18"
							height="18"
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
					{:else}
						<svg
							width="18"
							height="18"
							viewBox="0 0 16 16"
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path d="M8 7.6a2.6 2.6 0 100-5.2 2.6 2.6 0 000 5.2zM2.8 13.6a5.2 5.2 0 0110.4 0" />
						</svg>
					{/if}
					<span>{p.label}</span>
				</a>
			{/each}
		</div>
	</div>
</div>
