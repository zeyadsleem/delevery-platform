<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import AppShell from '#lib/components/AppShell.svelte';
	import { formatNumber, relativeAge, formatTime } from '#lib/format.ts';

	let { data }: PageProps = $props();

	let filter = $state<'all' | 'late' | 'available'>('all');
	let now = $state(Date.now());
	let refreshing = $state(false);

	$effect(() => {
		const timer = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(timer);
	});

	// No background poll: a full invalidateAll every 15 seconds reloaded the page's data
	// for every open tab, whether or not anyone was looking. The map now refreshes on the
	// button, and once when the tab becomes visible again.
	$effect(() => {
		const onVisible = () => {
			if (document.visibilityState !== 'visible') return;
			refreshing = true;
			void invalidateAll().finally(() => (refreshing = false));
		};
		document.addEventListener('visibilitychange', onVisible);
		return () => document.removeEventListener('visibilitychange', onVisible);
	});

	const courierStatusLabel: Record<string, string> = {
		available: 'متاح',
		busy: 'مشغول',
		offline: 'غير متصل'
	};
	const avatarClass = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'];

	function isLate(c: { shipments: { ageMs: number }[]; lastPingAt: number }): boolean {
		return c.shipments.some((s) => s.ageMs > 6 * 3600_000) || now - c.lastPingAt > 20 * 60_000;
	}

	const couriers = $derived(
		data.board.couriers.filter((c) => {
			if (filter === 'available') return c.status === 'available';
			if (filter === 'late') return isLate(c);
			return true;
		})
	);

	const bounds = $derived.by(() => {
		const pts = [
			...data.board.areaLabels.map((a) => ({ lat: a.lat, lng: a.lng })),
			...data.board.couriers.map((c) => ({ lat: c.lat, lng: c.lng }))
		];
		// Greater Cairo, not Baghdad: an empty board must not draw pins in Iraq
		if (!pts.length) return { minLat: 29.95, maxLat: 30.12, minLng: 31.2, maxLng: 31.42 };
		const lats = pts.map((p) => p.lat);
		const lngs = pts.map((p) => p.lng);
		return {
			minLat: Math.min(...lats),
			maxLat: Math.max(...lats),
			minLng: Math.min(...lngs),
			maxLng: Math.max(...lngs)
		};
	});

	function pos(lat: number, lng: number): string {
		const b = bounds;
		const x = b.maxLng === b.minLng ? 50 : 8 + ((lng - b.minLng) / (b.maxLng - b.minLng)) * 78;
		const y = b.maxLat === b.minLat ? 50 : 10 + ((b.maxLat - lat) / (b.maxLat - b.minLat)) * 72;
		return `left:${x.toFixed(1)}%;top:${y.toFixed(1)}%`;
	}

	const nearby = $derived(
		data.board.couriers
			.filter((c) => c.status !== 'offline')
			.flatMap((c) => c.shipments.map((s) => ({ ...s, courierName: c.name })))
			.sort((a, b) => b.ageMs - a.ageMs)
			.slice(0, 4)
	);

	const branchPin = $derived(data.board.areaLabels[0] ?? null);
</script>

<svelte:head>
	<title>الخريطة المباشرة · شركة النور للتوصيل</title>
</svelte:head>

<AppShell title="الخريطة المباشرة" crumb="التشغيل · الخريطة" active="live-map">
	<div class="page">
		<div class="phead">
			<div>
				<h2>الخريطة المباشرة</h2>
				<div class="sub">
					{formatNumber(data.board.onRouteCount)} مناديب على الطريق · آخر تحديث
					{relativeAge(data.board.lastUpdatedAt, now)}
					{refreshing ? ' · جارٍ التحديث…' : ''}
				</div>
			</div>
			<div class="act">
				<div class="seg">
					<button class={filter === 'all' ? 'on' : ''} onclick={() => (filter = 'all')}>
						الكل
					</button>
					<button class={filter === 'late' ? 'on' : ''} onclick={() => (filter = 'late')}>
						متأخر
					</button>
					<button class={filter === 'available' ? 'on' : ''} onclick={() => (filter = 'available')}>
						متاح
					</button>
				</div>
				<button
					class="btn"
					onclick={async () => {
						refreshing = true;
						try {
							await invalidateAll();
							now = Date.now();
						} finally {
							refreshing = false;
						}
					}}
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
				</button>
			</div>
		</div>
		<div class="split">
			<div class="grid" style="gap:12px">
				<div class="mapwrap">
					<svg viewBox="0 0 900 620" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
						<rect width="900" height="620" fill="#f2efe7" />
						<g fill="#e9e4d6" stroke="#ddd6c5" stroke-width="1.2">
							<rect x="470" y="70" width="150" height="110" rx="8" />
							<rect x="250" y="170" width="160" height="120" rx="8" />
							<rect x="50" y="370" width="170" height="140" rx="8" />
							<rect x="650" y="380" width="130" height="130" rx="8" />
						</g>
						<g fill="none" stroke="#d9d3c4" stroke-width="10" stroke-linecap="round">
							<path d="M460 -10v580" />
							<path d="M620 -10v580" />
							<path d="M120 272 L230 272 L230 190 L460 190 L460 356 L620 356" />
						</g>
						<path
							d="M392 -10c22 90 6 150 -26 214 -30 60 -22 120 18 180 40 60 46 120 30 186"
							fill="none"
							stroke="#cfe0ee"
							stroke-width="34"
							stroke-linecap="round"
						/>
						<path
							d="M392 -10c22 90 6 150 -26 214 -30 60 -22 120 18 180 40 60 46 120 30 186"
							fill="none"
							stroke="#e4eff7"
							stroke-width="24"
							stroke-linecap="round"
						/>
					</svg>
					<div class="map-overlay">
						{#each couriers as c (c.id)}
							<div
								class="pin"
								class:transit={c.status === 'busy'}
								class:late={isLate(c)}
								style={pos(c.lat, c.lng)}
								title={`${c.name} · ${c.zone || '—'}`}
							>
								<div class="dot">{c.name.slice(0, 1)}</div>
								<div class="lbl">{c.name.split(' ')[0]}</div>
							</div>
						{/each}
						{#if branchPin}
							<div class="pin transit" style={pos(branchPin.lat, branchPin.lng)}>
								<div class="dot" style="background:var(--brand)">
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
									</svg>
								</div>
								<div class="lbl">{branchPin.name}</div>
							</div>
						{/if}
						{#each data.board.areaLabels.slice(1) as a (a.id)}
							<div class="map-label" style={pos(a.lat, a.lng)}>{a.name}</div>
						{/each}
					</div>
					<div class="map-legend">
						<span><i style="background:var(--primary)"></i>في الطريق</span>
						<span><i style="background:var(--info)"></i>متجه للتسليم</span>
						<span><i style="background:var(--danger)"></i>متأخر</span>
						<span><i style="background:var(--brand)"></i>فرع</span>
					</div>
				</div>
			</div>
			<div class="grid" style="gap:12px">
				<section class="card">
					<div class="card-hd">
						<h3>على الطريق</h3>
						<div class="r"><span class="tag">{formatNumber(couriers.length)}</span></div>
					</div>
					<div class="card-bd">
						{#each couriers as c, i (c.id)}
							<div class="person">
								<div class="avatar {avatarClass[i % avatarClass.length]}">{c.name.slice(0, 1)}</div>
								<div style="min-width:0;flex:1">
									<div class="nm">{c.name}</div>
									<div class="mt">
										<span class="code">{c.code}</span> · {courierStatusLabel[c.status] ?? c.status}
										{#if c.zone}
											· {c.zone}
										{/if}
									</div>
									<div class="bar thin" style="width:100%;margin-top:5px">
										<i
											style={`width:${Math.min(100, Math.round((c.load / Math.max(1, c.capacity)) * 100))}%`}
										></i>
									</div>
								</div>
								<div class="end">
									<div class="tiny muted">محطات</div>
									<div class="b">{c.load} من {c.capacity}</div>
								</div>
							</div>
						{:else}
							<div class="empty">لا يوجد مناديب مطابقون للفلتر.</div>
						{/each}
					</div>
				</section>
				<section class="card">
					<div class="card-hd">
						<h3>شحنات في المحيط</h3>
						<div class="r"><span class="tag">{formatNumber(nearby.length)} شحنة</span></div>
					</div>
					<div class="card-bd">
						<div style="display:flex;flex-direction:column;gap:9px">
							{#each nearby as s, i (s.id)}
								<div style="display:flex;gap:8px;align-items:center">
									<div class="avatar sm {avatarClass[i % avatarClass.length]}">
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
												d="M2.5 5.2l5.5-2.7 5.5 2.7v5.6L8 13.5 2.5 10.8zM2.5 5.2L8 8l5.5-2.8M8 8v5.5"
											/>
										</svg>
									</div>
									<div style="min-width:0">
										<a
											class="b"
											style="font-size:12px"
											href={resolve('/shipment/[code]', { code: s.code })}
										>
											{s.code}
										</a>
										<div class="tiny muted">
											{s.areaName || '—'} · {s.courierName} · {relativeAge(now - s.ageMs, now)}
										</div>
									</div>
									<span style="margin-inline-start:auto">
										<span class="amount">
											<bdi>{formatNumber(s.codAmount)}</bdi><span class="cur">ج.م</span>
										</span>
									</span>
								</div>
							{:else}
								<div class="empty">لا توجد شحنات على الطريق الآن.</div>
							{/each}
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
		آخر تحديث {formatTime(data.board.lastUpdatedAt)} بتوقيت القاهرة · البيانات من قاعدة بيانات التشغيل
	</div>
</AppShell>
