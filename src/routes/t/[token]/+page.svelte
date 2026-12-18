<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import {
		formatDayMonth,
		formatLongDateAr,
		formatNumber,
		formatTime,
		baghdadDateKey
	} from '#lib/format.ts';
	import type { StatusTone } from '#lib/status.ts';

	let { data }: PageProps = $props();
	const tracking = $derived(data.tracking);
	let now = $state(Date.now());

	$effect(() => {
		const timer = setInterval(() => (now = Date.now()), 30_000);
		return () => clearInterval(timer);
	});

	$effect(() => {
		const timer = setInterval(() => {
			void invalidateAll();
		}, 20_000);
		return () => clearInterval(timer);
	});

	type HeroTone = 'done' | 'failed' | 'courier' | 'transit' | 'muted';
	type Hero = { bg: string; fg: string; icon: 'check' | 'x' | 'box'; title: string; sub: string };

	function heroFor(status: string, label: string, tone: StatusTone, note: string): Hero {
		const base = {
			delivered: {
				bg: 'var(--ok-soft)',
				fg: 'var(--ok)',
				icon: 'check' as const,
				title: 'تم تسليم شحنتك',
				sub: 'شكرا لثقتك بنا. نتمنى أن تكون التجربة طيبة.'
			},
			cancelled: {
				bg: 'var(--surface-2)',
				fg: 'var(--ink-500)',
				icon: 'x' as const,
				title: 'تم إلغاء الشحنة',
				sub: 'للاستفسار تواصل مع التاجر.'
			},
			returned: {
				bg: 'var(--surface-2)',
				fg: 'var(--ink-500)',
				icon: 'box' as const,
				title: 'تم إرجاع الشحنة',
				sub: 'أعيدت الشحنة إلى التاجر.'
			},
			failed_delivery: {
				bg: 'var(--danger-soft)',
				fg: 'var(--danger)',
				icon: 'x' as const,
				title: 'تعذر تسليم الشحنة',
				sub: 'سنعيد المحاولة في أقرب وقت.'
			},
			returned_to_branch: {
				bg: 'var(--danger-soft)',
				fg: 'var(--danger)',
				icon: 'box' as const,
				title: label,
				sub: note || 'أعيدت الشحنة إلى الفرع.'
			},
			out_for_return: {
				bg: 'var(--danger-soft)',
				fg: 'var(--danger)',
				icon: 'box' as const,
				title: label,
				sub: note || 'الشحنة في طريق الإرجاع إلى التاجر.'
			}
		} as const;
		const fixed = base[status as keyof typeof base];
		if (fixed) return fixed;
		const mapTone: Record<StatusTone, HeroTone> = {
			done: 'done',
			failed: 'failed',
			courier: 'courier',
			transit: 'transit',
			new: 'transit',
			branch: 'transit',
			muted: 'muted'
		};
		const t = mapTone[tone];
		return {
			bg:
				t === 'courier'
					? 'var(--warn-soft)'
					: t === 'muted'
						? 'var(--surface-2)'
						: 'var(--primary-soft)',
			fg: t === 'courier' ? 'var(--warn)' : t === 'muted' ? 'var(--ink-500)' : 'var(--primary)',
			icon: 'box',
			title: label,
			sub: note || 'آخر تحديث لحالة شحنتك أدناه.'
		};
	}

	function whenLabel(at: number, ref: number): string {
		const key = baghdadDateKey(at);
		const today = baghdadDateKey(ref);
		const prefix =
			key === today
				? 'اليوم'
				: key === baghdadDateKey(ref - 86_400_000)
					? 'أمس'
					: formatDayMonth(at);
		return `${prefix} · ${formatTime(at)}`;
	}

	const hero = $derived(
		tracking
			? heroFor(
					tracking.status,
					tracking.statusLabel,
					tracking.tone,
					tracking.timeline[tracking.timeline.length - 1]?.note ?? ''
				)
			: null
	);
	const lastAt = $derived(
		tracking && tracking.timeline.length > 0
			? tracking.timeline[tracking.timeline.length - 1].at
			: 0
	);
</script>

<svelte:head>
	<title>متابعة الشحنة · شركة النور للتوصيل</title>
</svelte:head>

<div class="phone-stage">
	<div class="phone" style="background:#F4F0E8">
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

		<div class="ph-head" style="padding-top:0">
			<div class="mark" style="width:30px;height:30px;border-radius:9px;font-size:14px">ن</div>
			<div style="min-width:0">
				<div class="b" style="font-size:13px">شركة النور للتوصيل</div>
				<div class="tiny muted">متابعة الشحنة</div>
			</div>
			<a
				href={resolve('/track')}
				class="tiny"
				style="margin-inline-start:auto;color:var(--primary);font-weight:600"
			>
				شحنة أخرى
			</a>
		</div>

		<div class="ph-body">
			{#if !tracking || !hero}
				<div class="ph-card" style="text-align:center;padding:24px 16px">
					<div
						style="width:52px;height:52px;border-radius:99px;background:var(--surface-2);color:var(--ink-500);
						display:grid;place-items:center;margin:0 auto"
					>
						<svg
							width="24"
							height="24"
							viewBox="0 0 16 16"
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path d="M8 2.2l5.5 2.6v6.4L8 13.8l-5.5-2.6V4.8zM2.5 4.8L8 7.4l5.5-2.6M8 7.4v6.4" />
						</svg>
					</div>
					<div style="font-size:17px;font-weight:600;margin-top:11px">لم نعثر على الشحنة</div>
					<div style="font-size:12.5px;color:var(--ink-500);margin-top:4px;line-height:1.7">
						تأكد من مسح رمز المتابعة أو إدخاله بشكل صحيح، أو اطلب الرابط من التاجر.
					</div>
					<a
						href={resolve('/track')}
						class="btn pri"
						style="margin-top:14px;display:inline-flex;justify-content:center"
					>
						متابعة شحنة أخرى
					</a>
				</div>
			{:else}
				<div class="ph-card" style="text-align:center;padding:20px 16px">
					<div
						style="width:52px;height:52px;border-radius:99px;background:{hero.bg};color:{hero.fg};
						display:grid;place-items:center;margin:0 auto"
					>
						{#if hero.icon === 'check'}
							<svg
								width="26"
								height="26"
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
						{:else if hero.icon === 'x'}
							<svg
								width="24"
								height="24"
								viewBox="0 0 16 16"
								fill="none"
								stroke="currentColor"
								stroke-width="1.5"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								<path d="M4 4l8 8M12 4l-8 8" />
							</svg>
						{:else}
							<svg
								width="24"
								height="24"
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
							</svg>
						{/if}
					</div>
					<div style="font-size:20px;font-weight:600;margin-top:11px">{hero.title}</div>
					<div style="font-size:12.5px;color:var(--ink-500);margin-top:3px">{hero.sub}</div>
					<div
						style="display:flex;align-items:center;justify-content:center;gap:6px;margin-top:11px;
						font-size:11px;color:var(--ink-500)"
					>
						<span class="code">{tracking.token}</span><span>·</span><span class="code">
							{tracking.code}
						</span>
					</div>
				</div>

				<div class="ph-card" style="padding:0;overflow:hidden">
					<div style="display:grid;grid-template-columns:1fr 1fr;gap:1px;background:var(--line)">
						<div style="background:var(--surface);padding:11px 13px">
							<div class="tiny muted">
								{tracking.deliveredAt ? 'تاريخ التسليم' : 'تاريخ التسجيل'}
							</div>
							<div class="b" style="font-size:12.5px;margin-top:2px">
								{formatLongDateAr(tracking.deliveredAt ?? tracking.createdAt)}
							</div>
							{#if tracking.deliveredAt}
								<div class="tiny muted" style="margin-top:1px">
									الساعة <bdi>{formatTime(tracking.deliveredAt)}</bdi>
								</div>
							{:else if lastAt > 0}
								<div class="tiny muted" style="margin-top:1px">
									آخر تحديث <bdi>{formatTime(lastAt)}</bdi>
								</div>
							{/if}
						</div>
						<div style="background:var(--surface);padding:11px 13px">
							<div class="tiny muted">المنطقة</div>
							<div class="b" style="font-size:12.5px;margin-top:2px">
								{tracking.areaLabel || '—'}
							</div>
						</div>
						<div style="background:var(--surface);padding:11px 13px">
							<div class="tiny muted">مبلغ التحصيل</div>
							<div
								class="b"
								style="font-size:12.5px;margin-top:2px;font-variant-numeric:tabular-nums"
							>
								{#if tracking.codAmount > 0}
									{formatNumber(tracking.codAmount)} دينار
								{:else}
									بدون تحصيل
								{/if}
							</div>
							<div class="tiny muted" style="margin-top:1px">
								{tracking.codAmount > 0 ? 'دفع للمندوب نقدا' : 'الشحنة بدون مبلغ تحصيل'}
							</div>
						</div>
						<div style="background:var(--surface);padding:11px 13px">
							<div class="tiny muted">التاجر</div>
							<div class="b" style="font-size:12.5px;margin-top:2px">
								{tracking.merchantName || '—'}
							</div>
							{#if tracking.orderRef}
								<div class="tiny muted" style="margin-top:1px">
									طلب رقم <span class="code">{tracking.orderRef}</span>
								</div>
							{/if}
						</div>
					</div>
				</div>

				<div class="ph-card">
					<div style="display:flex;align-items:center;gap:6px;margin-bottom:11px">
						<span class="b" style="font-size:12.5px">رحلة الشحنة</span>
						<span class="tag" style="margin-inline-start:auto">
							{tracking.status === 'delivered' ? 'مكتملة' : tracking.statusLabel}
						</span>
					</div>
					<ul class="tl" style="margin-top:2px">
						{#each tracking.timeline as step, i (step.status + ':' + step.at)}
							{@const isLast = i === tracking.timeline.length - 1}
							{@const isDone = !isLast || tracking.tone === 'done'}
							{@const isFail = isLast && tracking.tone === 'failed'}
							<li>
								<span class="node {isDone ? 'done' : isFail ? 'fail' : 'now'}">
									{#if isDone}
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
											<path d="M3.4 8.4l3 3 6.2-6.6" />
										</svg>
									{:else if isFail}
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
											<path d="M4 4l8 8M12 4l-8 8" />
										</svg>
									{:else}
										<svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
											<circle cx="4" cy="4" r="3" fill="currentColor" />
										</svg>
									{/if}
								</span>
								<h4>{step.label}</h4>
								<div class="when">{whenLabel(step.at, now)}</div>
								{#if step.note}
									<div class="note">{step.note}</div>
								{/if}
							</li>
						{/each}
					</ul>
				</div>

				<div class="ph-card" style="background:var(--surface-2)">
					<div class="b" style="font-size:12.5px">هل تحتاج إلى مساعدة؟</div>
					<div style="font-size:12px;color:var(--ink-600);margin-top:4px;line-height:1.7">
						اتصل بنا على <span class="code" style="color:var(--ink-900)">0780 000 0000</span> من
						التاسعة صباحا حتى التاسعة مساء، واذكر رمز المتابعة
						<span class="code">{tracking.token}</span>.
					</div>
				</div>

				<div
					style="font-size:10.5px;color:var(--ink-400);text-align:center;line-height:1.7;padding:2px 8px 6px"
				>
					تعرض هذه الصفحة حالة الشحنة فقط: بلا اسم مندوب وبلا عنوان كامل.<br />
					تتحدث تلقائيا عند تغير الحالة.
				</div>
			{/if}
		</div>
	</div>
</div>
