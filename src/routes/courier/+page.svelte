<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { resolve } from '$app/paths';
	import { SvelteSet } from 'svelte/reactivity';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { onMount } from 'svelte';
	import type { PageProps } from './$types';
	import { tonePill } from '#lib/status.ts';
	import { formatDateTime, formatNumber, countLabelAr } from '#lib/format.ts';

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
	const view = $derived(page.view);

	// The board's task list mixes two states: shipments in the courier's hand and
	// shipments whose delivery already failed. They are counted and labelled
	// separately here so a failed shipment never reads as "no tasks" or as a
	// task still to deliver.
	const activeTasks = $derived(board.tasks.filter((t) => t.status === 'out_for_delivery'));
	const failedTasks = $derived(board.tasks.filter((t) => t.status === 'failed_delivery'));
	let selectedId = $state<string | null>(null);
	const currentTask = $derived(
		activeTasks.find((t) => t.id === selectedId) ?? board.nextTask ?? activeTasks[0] ?? null
	);
	const otherTasks = $derived(activeTasks.filter((t) => t.id !== currentTask?.id));

	let failOpen = $state(false);
	let deliverOpen = $state(false);
	let collected = $state('');
	let geoError = $state('');
	let online = $state(true);
	let queueMessage = $state('');
	let installPrompt = $state<{ prompt: () => Promise<void> } | null>(null);
	let installed = $state(false);

	/* ------------------------------------------------------------------ */
	/* Offline queue: deliver/fail actions taken with no connection are   */
	/* stored on this device only, labelled as not yet recorded, and     */
	/* replayed through the same form actions when the connection is      */
	/* back. Nothing here claims the server has seen them before replay.  */
	/* ------------------------------------------------------------------ */
	type QueuedAction = {
		id: string;
		action: 'deliver' | 'fail';
		code: string;
		fields: Record<string, string>;
		queuedAt: number;
		error?: string;
	};
	const QUEUE_KEY = 'wasl-courier-queue-v1';
	const LEGACY_QUEUE_KEY = 'alnour-courier-queue-v1';
	let queued = $state<QueuedAction[]>([]);
	let replaying = $state(false);

	function persistQueue() {
		try {
			localStorage.setItem(QUEUE_KEY, JSON.stringify(queued));
		} catch {
			/* storage unavailable: the in-memory list still shows for this session */
		}
	}
	function loadQueue() {
		try {
			const raw = localStorage.getItem(QUEUE_KEY) ?? localStorage.getItem(LEGACY_QUEUE_KEY);
			queued = raw ? (JSON.parse(raw) as QueuedAction[]) : [];
		} catch {
			queued = [];
		}
	}
	function queueAction(action: 'deliver' | 'fail', code: string, formData: FormData) {
		const fields: Record<string, string> = {};
		for (const [k, v] of formData.entries()) if (typeof v === 'string') fields[k] = v;
		queued = [
			...queued.filter((q) => !(q.action === action && q.fields.shipmentId === fields.shipmentId)),
			{ id: `${Date.now()}-${fields.shipmentId}`, action, code, fields, queuedAt: Date.now() }
		];
		persistQueue();
		queueMessage = `لا يوجد اتصال. حفظ الإجراء على هذا الجهاز فقط ولم يسجل في النظام بعد: ${action === 'deliver' ? 'تسليم' : 'تعذر تسليم'} ${code}. سيُرسل تلقائيا عند عودة الاتصال.`;
		deliverOpen = false;
		failOpen = false;
	}
	async function replayQueue() {
		if (replaying || !navigator.onLine || queued.length === 0) return;
		replaying = true;
		let sent = 0;
		try {
			for (const item of queued) {
				const body = new FormData();
				for (const [k, v] of Object.entries(item.fields)) body.set(k, v);
				let res: Response;
				try {
					res = await fetch(`/courier?/${item.action}`, {
						method: 'POST',
						body,
						headers: { 'x-sveltekit-action': 'true' }
					});
				} catch {
					break; // still offline in practice; keep the rest queued
				}
				const payload = (await res.json().catch(() => null)) as { type?: string } | null;
				if (payload?.type === 'success') {
					queued = queued.filter((q) => q.id !== item.id);
					sent += 1;
				} else {
					queued = queued.map((q) =>
						q.id === item.id
							? {
									...q,
									error: `رفض الخادم الإجراء عند الإرسال (${res.status}). قد تكون حالة الشحنة تغيرت؛ راجعها ثم احذف الإجراء أو أعد المحاولة.`
								}
							: q
					);
				}
				persistQueue();
			}
		} finally {
			replaying = false;
		}
		if (sent > 0) {
			queueMessage = `أُرسل ${sent} إجراء كان محفوظا على الجهاز وسجل في النظام.`;
			await invalidateAll();
		}
	}
	function discardQueued(id: string) {
		queued = queued.filter((q) => q.id !== id);
		persistQueue();
	}

	onMount(() => {
		online = navigator.onLine;
		installed = window.matchMedia('(display-mode: standalone)').matches;
		loadQueue();
		const onOnline = () => {
			online = true;
			void replayQueue();
		};
		const onOffline = () => (online = false);
		const onInstall = (e: Event) => {
			e.preventDefault();
			installPrompt = e as unknown as { prompt: () => Promise<void> };
		};
		window.addEventListener('online', onOnline);
		window.addEventListener('offline', onOffline);
		window.addEventListener('beforeinstallprompt', onInstall);
		void replayQueue();
		return () => {
			window.removeEventListener('online', onOnline);
			window.removeEventListener('offline', onOffline);
			window.removeEventListener('beforeinstallprompt', onInstall);
		};
	});

	async function installApp() {
		if (!installPrompt) return;
		await installPrompt.prompt();
		installPrompt = null;
	}

	// Deliver/fail go through the queue when offline; handover and position
	// updates are never queued, because custody and location must be current.
	const queueable =
		(action: 'deliver' | 'fail', code: string, onSuccess?: () => void) =>
		({ formData, cancel }: { formData: FormData; cancel: () => void }) => {
			if (!navigator.onLine) {
				queueAction(action, code, formData);
				cancel();
				return;
			}
			return async ({
				result,
				update
			}: {
				result: { type: string };
				update: () => Promise<void>;
			}) => {
				if (result.type === 'error') {
					queueAction(action, code, formData);
					return;
				}
				if (result.type === 'success') onSuccess?.();
				await update();
			};
		};

	let handoverKey = '';
	const onlineOnly =
		(what: string, onSuccess?: () => void, intentKey?: () => string) =>
		({ cancel, formData }: { cancel: () => void; formData: FormData }) => {
			if (intentKey) formData.set('idempotencyKey', intentKey());
			if (!navigator.onLine) {
				queueMessage = `${what} يحتاج اتصالا ولا يحفظ في قائمة الانتظار. أعد المحاولة عند عودة الاتصال.`;
				cancel();
				return;
			}
			return async ({
				result,
				update
			}: {
				result: { type: string };
				update: () => Promise<void>;
			}) => {
				if (result.type === 'success') onSuccess?.();
				await update();
			};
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
	<title>شاشة المندوب · وصل</title>
</svelte:head>

<div class="phone-stage">
	<div class="phone">
		<div class="ph-head">
			<div class="avatar lg a1">{courier.name.trim().charAt(0) || 'م'}</div>
			<div style="min-width:0">
				<div class="ttl">{courier.name}</div>
				<div class="sub">{courier.vehicle} · {board.branchName}</div>
			</div>
			<div style="margin-inline-start:auto;text-align:end">
				<div class="tiny muted">سلمت اليوم من المسند</div>
				<div class="b" style="font-size:13px;font-variant-numeric:tabular-nums">
					{board.doneToday} من {board.doneToday + activeTasks.length}
				</div>
				{#if failedTasks.length > 0}
					<div class="tiny" style="color:var(--danger)">
						{countLabelAr(failedTasks.length, 'تعذر واحد', 'تعذران', 'تعذرات', 'تعذر')}
					</div>
				{/if}
			</div>
		</div>

		<div class="ph-body">
			{#if f?.error}
				<div class="banner danger" role="alert" style="margin:0">{f.error}</div>
			{:else if f?.ok}
				<div class="banner ok" role="status" style="margin:0">{f.message}</div>
			{/if}
			{#if !online}
				<div class="banner warn" role="status" style="margin:0">
					أنت غير متصل الآن. التسليم والتعذر يحفظان على هذا الجهاز فقط ويرسلان عند عودة الاتصال؛
					البيانات المعروضة هي آخر ما وصل من الخادم.
				</div>
			{/if}
			{#if queueMessage}
				<div class="banner warn" role="status" style="margin:0">{queueMessage}</div>
			{/if}
			{#if queued.length > 0}
				<div class="ph-card" data-testid="courier-queue">
					<div class="b" style="font-size:14px">
						إجراءات محفوظة على الجهاز ولم تسجل بعد ({queued.length})
					</div>
					{#each queued as q (q.id)}
						<div style="padding:7px 0;border-bottom:1px solid var(--line)">
							<div style="display:flex;align-items:center;gap:8px">
								<span style="font-size:14px">
									{q.action === 'deliver' ? 'تسليم' : 'تعذر تسليم'}
									<span class="code">{q.code}</span>
								</span>
								<span class="tiny muted">{formatDateTime(q.queuedAt)}</span>
								<button
									type="button"
									class="linkbtn tiny"
									style="margin-inline-start:auto;color:var(--danger)"
									onclick={() => discardQueued(q.id)}
								>
									حذف
								</button>
							</div>
							{#if q.error}
								<div class="tiny" style="color:var(--danger);margin-top:3px">{q.error}</div>
							{/if}
						</div>
					{/each}
					<Button
						type="button"
						style="height:40px;margin-top:9px;font-size:13px"
						disabled={!online || replaying}
						onclick={() => void replayQueue()}
						variant="ghost"
					>
						{replaying ? 'جار الإرسال…' : online ? 'إرسال الآن' : 'بانتظار عودة الاتصال'}
					</Button>
				</div>
			{/if}

			{#if view === 'tasks'}
				{#if currentTask}
					<div class="ph-card hero">
						<div
							style="display:flex;align-items:center;gap:6px;font-size: 13.5px;color:rgba(255,255,255,.7)"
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
							</svg><span>{selectedId ? 'الشحنة المختارة' : 'أقدم مهمة مسندة إليك'}</span>
							<span style="margin-inline-start:auto;color:#fff" class="code">
								{currentTask.code}
							</span>
						</div>
						<div style="font-size:19px;font-weight:600;margin-top:8px">
							{currentTask.recipientName}
						</div>
						<div style="font-size:13px;color:rgba(255,255,255,.72);margin-top:2px">
							{currentTask.areaName} · {currentTask.recipientAddress}
						</div>
						<div
							style="display:flex;align-items:center;gap:14px;margin-top:12px;padding-top:11px;border-top:1px solid rgba(255,255,255,.16)"
						>
							<div>
								<div style="font-size: 13px;color:rgba(255,255,255,.6)">
									مبلغ التحصيل نقدا من العميل
								</div>
								<div style="font-size:16px;font-weight:600;font-variant-numeric:tabular-nums">
									{formatNumber(currentTask.codAmount)}
									<span style="font-size: 13.5px;font-weight:400">ج.م</span>
								</div>
							</div>
							<div>
								<div style="font-size: 13px;color:rgba(255,255,255,.6)">الهاتف</div>
								<div class="code" style="font-size:13px;color:#fff;margin-top:2px" dir="ltr">
									{currentTask.recipientPhone}
								</div>
							</div>
						</div>
					</div>

					<div style="display:flex;gap:8px">
						<Button
							type="button"
							style="flex:1"
							onclick={() => {
								collected = String(currentTask.codAmount);
								deliverOpen = !deliverOpen;
								failOpen = false;
							}}
							variant="default"
						>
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
						</Button>
						<Button
							type="button"
							style="flex:0 0 116px"
							onclick={() => {
								failOpen = !failOpen;
								deliverOpen = false;
							}}
							variant="outline"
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
						</Button>
					</div>

					{#if deliverOpen}
						<form
							method="POST"
							action="?/deliver"
							class="ph-card"
							style="display:flex;flex-direction:column;gap:9px"
							use:enhance={queueable('deliver', currentTask.code, () => {
								deliverOpen = false;
								selectedId = null;
							})}
						>
							<input type="hidden" name="shipmentId" value={currentTask.id} />
							<label class="field" style="margin:0">
								<span class="lb">
									{currentTask.codAmount > 0
										? 'المبلغ الذي استلمته نقدا من العميل (ج.م)'
										: 'هذه الشحنة بلا مبلغ تحصيل — أكد صفرا'}
								</span>
								<div class="input">
									<Input
										type="number"
										name="collectedAmount"
										bind:value={collected}
										min={0}
										step={1}
										required
										dir="ltr"
										inputmode="numeric"
									/>
								</div>
							</label>
							<div class="tiny muted" style="line-height:1.7">
								تسجيل التسليم يضع مبلغ التحصيل كاملا ({formatNumber(currentTask.codAmount)} ج.م) في عهدتك.
								التحصيل الجزئي غير مسجل في النظام: إن استلمت أقل من المبلغ كاملا فلا تؤكد التسليم وارجع
								للفرع. صورة إثبات التسليم ورمز التحقق غير مفعلين حاليا (لا يوجد تخزين صور مربوط)، فلا
								يطلبان ولا يحفظان.
							</div>
							<label class="field" style="margin:0">
								<span class="lb">ملاحظة (اختياري)</span>
								<div class="input">
									<Input
										type="text"
										name="note"
										maxlength={160}
										placeholder="مثال: سلمت لشخص آخر في العنوان"
									/>
								</div>
							</label>
							<Button type="submit" variant="default">تأكيد التسليم والتحصيل</Button>
						</form>
					{/if}

					{#if failOpen}
						<form
							method="POST"
							action="?/fail"
							class="ph-card"
							style="display:flex;flex-direction:column;gap:9px"
							use:enhance={queueable('fail', currentTask.code, () => {
								failOpen = false;
								selectedId = null;
							})}
						>
							<input type="hidden" name="shipmentId" value={currentTask.id} />
							<label class="field" style="margin:0">
								<span class="lb">سبب تعذر التسليم</span>
								<div class="input">
									<Input
										type="text"
										name="reason"
										minlength={2}
										maxlength={160}
										placeholder="مثال: العميل لا يرد / العنوان غير موجود"
										required
									/>
								</div>
							</label>
							<div class="tiny muted">
								يسجل السبب على الشحنة ويظهر للفرع ليقرر إعادة المحاولة أو الإرجاع.
							</div>
							<Button type="submit" variant="outline">تأكيد تعذر التسليم</Button>
						</form>
					{/if}

					<Button href={`tel:${currentTask.recipientPhone.replace(/\s+/g, '')}`} variant="ghost">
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
					</Button>
				{:else}
					<div class="ph-card hero">
						<div style="font-size: 13.5px;color:rgba(255,255,255,.7)">المهام المسندة</div>
						<div style="font-size:17px;font-weight:600;margin-top:6px">
							{failedTasks.length > 0
								? 'لا مهام للتسليم الآن، وعندك تعذرات بانتظار قرار الفرع'
								: board.status === 'offline'
									? 'حالتك في النظام: غير متصل، ولا مهام مسندة إليك'
									: 'لا توجد مهام مسندة إليك حاليا'}
						</div>
						<div style="font-size:13px;color:rgba(255,255,255,.72);margin-top:3px">
							{board.deliveredToday > 0
								? `أنجزت ${board.deliveredToday} تسليم اليوم — أحسنت!`
								: 'سيظهر هنا أول إسناد من مسؤول التوزيع.'}
						</div>
					</div>
				{/if}

				<div class="ph-card">
					<div style="display:flex;align-items:center;gap:6px;margin-bottom:2px">
						<span class="b" style="font-size:14px">العهدة والفلوس</span>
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
							<div class="tiny muted">أجر مرحّل اليوم</div>
							<div class="b" style="font-size:15px;font-variant-numeric:tabular-nums">
								{formatNumber(board.wageToday)}
							</div>
						</div>
					</div>
				</div>

				<div class="ph-card">
					<div style="display:flex;align-items:center;gap:6px;margin-bottom:4px">
						<span class="b" style="font-size:14px">مهام أخرى مسندة إليك</span>
						<span class="tag" style="margin-inline-start:auto">
							{countLabelAr(otherTasks.length, 'شحنة واحدة', 'شحنتان', 'شحنات', 'شحنة')}
						</span>
					</div>
					{#each otherTasks as t (t.id)}
						<button
							type="button"
							class="linkbtn"
							style="display:flex;align-items:center;gap:9px;padding:8px 0;border-bottom:1px solid var(--line);width:100%;text-align:start"
							onclick={() => {
								selectedId = t.id;
								deliverOpen = false;
								failOpen = false;
							}}
							aria-label={`اختيار الشحنة ${t.code}`}
						>
							<div style="min-width:0">
								<div class="b" style="font-size:14px"><span class="code">{t.code}</span></div>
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
								<div style="font-size: 13.5px;margin-top:2px">
									<Badge variant="secondary" class="pill {tonePill(t.tone)}">{t.statusLabel}</Badge>
								</div>
							</div>
						</button>
					{:else}
						<div class="tiny muted" style="padding:8px 0">لا توجد مهام أخرى مسندة إليك.</div>
					{/each}
				</div>
				{#if failedTasks.length > 0}
					<div class="ph-card">
						<div class="b" style="font-size:14px;margin-bottom:4px">
							تعذر تسليمها وبانتظار قرار الفرع
						</div>
						{#each failedTasks as t (t.id)}
							<div style="padding:7px 0;border-bottom:1px solid var(--line)">
								<div style="display:flex;align-items:center;gap:8px">
									<span class="b" style="font-size:14px"><span class="code">{t.code}</span></span>
									<Badge
										variant="secondary"
										class="pill {tonePill(t.tone)}"
										style="margin-inline-start:auto"
									>
										{t.statusLabel}
									</Badge>
								</div>
								<div class="tiny muted">{t.areaName} · {t.recipientName}</div>
								{#if t.failureReason}
									<div class="tiny" style="margin-top:2px">السبب المسجل: {t.failureReason}</div>
								{/if}
							</div>
						{/each}
						<div class="tiny muted" style="margin-top:7px">
							الفرع يقرر إعادة الإسناد للتسليم أو الإرجاع؛ لا إجراء مطلوبا منك هنا.
						</div>
					</div>
				{/if}
			{:else if view === 'map'}
				<div class="ph-card">
					<div style="display:flex;align-items:center;gap:6px;margin-bottom:8px">
						<span class="b" style="font-size:14px">موقعك ومهامك</span>
						<span class="tag" style="margin-inline-start:auto">
							{activeTasks.length} للتسليم{#if failedTasks.length > 0}
								· {failedTasks.length} تعذر{/if}
						</span>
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
									font-size="11"
									fill="#1f7a5a"
									font-weight="700"
								>
									موقعك
								</text>
							{:else}
								<circle cx={xy.x} cy={xy.y} r="4" fill="#b26a2c" stroke="#fff" stroke-width="1.2" />
								<text x={xy.x} y={xy.y + 14} text-anchor="middle" font-size="11" fill="#6b5b45">
									{p.label}
								</text>
							{/if}
						{/each}
					</svg>
					<div class="tiny muted" style="margin-top:7px;line-height:1.7">
						آخر موقع مسجل لك: {courier.lastPingAt
							? formatDateTime(courier.lastPingAt)
							: 'لا موقع مسجل بعد'}. نقاط المهام هي مراكز المناطق، لا عناوين المستلمين.
					</div>
				</div>
				<form
					method="POST"
					action="?/updatePosition"
					style="display:flex;flex-direction:column;gap:7px"
					use:enhance={onlineOnly('تحديث الموقع', () => (geoError = ''))}
				>
					<input type="hidden" name="lat" value={courier.lat} />
					<input type="hidden" name="lng" value={courier.lng} />
					<Button type="button" onclick={locate} variant="default">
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
					</Button>
					{#if geoError}
						<div class="banner danger" role="alert" style="margin:0">{geoError}</div>
					{/if}
				</form>
				<div class="ph-card">
					<div class="b" style="font-size:14px;margin-bottom:4px">
						المهام المسندة حاليا حسب المنطقة
					</div>
					{#each board.tasks as t (t.id)}
						<div
							style="display:flex;align-items:center;gap:9px;padding:7px 0;border-bottom:1px solid var(--line)"
						>
							<div style="min-width:0">
								<div class="b" style="font-size:14px"><span class="code">{t.code}</span></div>
								<div class="tiny muted">{t.areaName} · {t.recipientName}</div>
							</div>
							<Badge
								variant="secondary"
								class="pill {tonePill(t.tone)}"
								style="margin-inline-start:auto"
							>
								{t.statusLabel}
							</Badge>
						</div>
					{:else}
						<div class="tiny muted">لا توجد مهام حالية.</div>
					{/each}
				</div>
			{:else if view === 'wallet'}
				<div class="ph-card">
					<div style="display:flex;align-items:center;gap:6px;margin-bottom:2px">
						<span class="b" style="font-size:14px">العهدة النقدية</span>
						<span class="tag" style="margin-inline-start:auto">
							{board.status === 'busy'
								? 'في مهمة'
								: board.status === 'offline'
									? 'غير متصل في النظام'
									: 'متاح'}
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
							<div class="tiny muted">أجر مرحّل اليوم</div>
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
						use:enhance={onlineOnly(
							'توريد العهدة',
							() => (handoverKey = ''),
							() => handoverKey || (handoverKey = crypto.randomUUID())
						)}
					>
						<div class="b" style="font-size:14px">توريد عهدة للفرع</div>
						<label class="field" style="margin:0">
							<span class="lb">المبلغ (ج.م)</span>
							<div class="input">
								<Input
									type="number"
									name="amount"
									min={1}
									max={board.custody}
									step={1}
									value={board.custody}
									required
									dir="ltr"
								/>
							</div>
						</label>
						<Button type="submit" variant="default">تسليم العهدة للفرع</Button>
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
						<span class="b" style="font-size:14px">آخر التسليمات</span>
						<span class="tag" style="margin-inline-start:auto">
							يعرض {page.recentDeliveries.length}
						</span>
					</div>
					{#each page.recentDeliveries as d (d.code + d.createdAt)}
						<div
							style="display:flex;align-items:center;gap:9px;padding:7px 0;border-bottom:1px solid var(--line)"
						>
							<div style="min-width:0">
								<div class="b" style="font-size:13px"><span class="code">{d.code}</span></div>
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
						<span class="b" style="font-size:14px">سجل التوريدات</span>
						<span class="tag" style="margin-inline-start:auto">يعرض {page.handovers.length}</span>
					</div>
					{#each page.handovers as h (h.entryNo)}
						<div
							style="display:flex;align-items:center;gap:9px;padding:7px 0;border-bottom:1px solid var(--line)"
						>
							<div style="min-width:0">
								<div class="b" style="font-size:13px"><span class="code">{h.entryNo}</span></div>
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
					<div class="b" style="font-size:14px;margin-bottom:4px">تطبيق المندوب</div>
					<div class="tiny muted" style="line-height:1.7">
						{#if installed}
							مثبت. التسليم والتعذر يُحفظان دون اتصال؛ العهدة والموقع يحتاجان اتصالًا.
						{:else}
							ثبّته كتطبيق. التسليم والتعذر يُحفظان دون اتصال؛ العهدة والموقع يحتاجان اتصالًا.
						{/if}
					</div>
					{#if installPrompt && !installed}
						<Button type="button" style="margin-top:9px" onclick={installApp} variant="default">
							تثبيت التطبيق
						</Button>
					{:else if !installed}
						<div class="tiny muted" style="margin-top:7px;line-height:1.7">
							أو «إضافة إلى الشاشة الرئيسية» من المتصفح.
						</div>
					{/if}
				</div>
				<form method="POST" action="/logout">
					<Button type="submit" variant="outline">تسجيل الخروج</Button>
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
