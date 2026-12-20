<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import { ToggleGroup } from 'bits-ui';
	import AppShell from '#lib/components/AppShell.svelte';
	import { formatMoney, formatNumber, relativeAge } from '#lib/format.ts';
	import { enter, press } from '#lib/motion.ts';

	let { data }: PageProps = $props();

	let now = $state(Date.now());
	let refreshing = $state(false);
	let filter = $state<'all' | 'late' | 'available'>('all');

	$effect(() => {
		const timer = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(timer);
	});

	// No background poll: a full invalidateAll every 15 seconds reloaded this page's data
	// for every open tab, whether or not anyone was looking. Refresh on demand, and once
	// when the tab becomes visible again.
	async function refresh() {
		refreshing = true;
		try {
			await invalidateAll();
			now = Date.now();
		} finally {
			refreshing = false;
		}
	}
	$effect(() => {
		const onVisible = () => {
			if (document.visibilityState === 'visible') void refresh();
		};
		document.addEventListener('visibilitychange', onVisible);
		return () => document.removeEventListener('visibilitychange', onVisible);
	});

	/* ---------------------------------------------------------------- */
	/* Two different facts, deliberately not merged:                    */
	/*  - where the courier was last seen (a GPS fact, with its age)     */
	/*  - whether a shipment has blown its SLA (a shipment fact)         */
	/* ---------------------------------------------------------------- */
	type Gps = 'live' | 'stale' | 'none';
	const GPS_FRESH_MS = 10 * 60_000;
	const SLA_MS = 6 * 3600_000;

	const GPS_LABEL: Record<Gps, string> = {
		live: 'إشارة حديثة',
		stale: 'إشارة قديمة',
		none: 'بدون موقع'
	};

	/* Regions are switches, not insets. Each one is a real frame with a real */
	/* scale; a courier outside the selected frame is named in its row.      */
	type RegionKey = 'cairo' | 'alex' | 'delta';
	type Frame = { minLat: number; maxLat: number; minLng: number; maxLng: number };
	const REGIONS: { key: RegionKey; label: string; cities: string[]; frame: Frame }[] = [
		{
			key: 'cairo',
			label: 'القاهرة والجيزة',
			cities: ['القاهرة', 'الجيزة'],
			frame: { minLat: 29.93, maxLat: 30.14, minLng: 31.1, maxLng: 31.4 }
		},
		{
			key: 'alex',
			label: 'الإسكندرية',
			cities: ['الإسكندرية'],
			frame: { minLat: 31.1, maxLat: 31.29, minLng: 29.78, maxLng: 30.0 }
		},
		{
			key: 'delta',
			label: 'الدلتا',
			cities: ['الغربية'],
			frame: { minLat: 30.72, maxLat: 31.03, minLng: 30.9, maxLng: 31.26 }
		}
	];
	const ZOOMS = [1, 1.6, 2.6, 4.2];

	let region = $state<RegionKey>('cairo');
	let zoom = $state(0);
	let center = $state<{ lat: number; lng: number } | null>(null);
	let openCluster = $state<string | null>(null);
	let focused = $state<string | null>(null);

	const regionOf = (city: string): RegionKey | null =>
		REGIONS.find((r) => r.cities.includes(city))?.key ?? null;

	type Pin = {
		id: string;
		name: string;
		code: string;
		zone: string;
		city: string;
		status: string;
		lat: number;
		lng: number;
		lastPingAt: number;
		load: number;
		capacity: number;
		open: number;
		late: number;
		custody: number;
		gps: Gps;
		region: RegionKey | null;
	};

	function gpsOf(c: { lastPingAt: number; lat: number; lng: number }): Gps {
		if (!c.lastPingAt || (!c.lat && !c.lng)) return 'none';
		return now - c.lastPingAt <= GPS_FRESH_MS ? 'live' : 'stale';
	}
	const lateOf = (c: { shipments: { ageMs: number }[] }) =>
		c.shipments.filter((s) => s.ageMs > SLA_MS).length;

	const all = $derived<Pin[]>(
		data.board.couriers.map((c) => ({
			id: c.id,
			name: c.name,
			code: c.code,
			zone: c.zone,
			city: c.city,
			status: c.status,
			lat: c.lat,
			lng: c.lng,
			lastPingAt: c.lastPingAt,
			load: c.load,
			capacity: c.capacity,
			open: c.shipments.length,
			late: lateOf(c),
			custody: c.custody,
			gps: gpsOf(c),
			region: regionOf(c.city)
		}))
	);

	const matches = (p: Pin) => {
		if (filter === 'available') return p.status === 'available';
		if (filter === 'late') return p.late > 0;
		return true;
	};

	const current = $derived(REGIONS.find((r) => r.key === region)!);
	const inRegion = $derived(all.filter((p) => p.region === region && matches(p)));
	const elsewhere = $derived(all.filter((p) => p.region !== region && matches(p)));

	/* The frame is the ground's own extent, not the couriers': a city keeps its */
	/* shape when a zone is quiet, and a courier outside it is named in its row.  */
	const baseFrame = $derived.by<Frame>(() => {
		const g = GROUND[region];
		const pts = g.labels.map((a) => ({ lat: a.lat, lng: a.lng }));
		if (g.ring) {
			pts.push({ lat: g.ring.lat - g.ring.rLat, lng: g.ring.lng - g.ring.rLng });
			pts.push({ lat: g.ring.lat + g.ring.rLat, lng: g.ring.lng + g.ring.rLng });
		}
		if (!pts.length) return current.frame;
		const lats = pts.map((p) => p.lat);
		const lngs = pts.map((p) => p.lng);
		const minLat = Math.min(...lats);
		const maxLat = Math.max(...lats);
		const minLng = Math.min(...lngs);
		const maxLng = Math.max(...lngs);
		const padLat = Math.max((maxLat - minLat) * 0.05, 0.008);
		const padLng = Math.max((maxLng - minLng) * 0.05, 0.008);
		return {
			minLat: minLat - padLat,
			maxLat: maxLat + padLat,
			minLng: minLng - padLng,
			maxLng: maxLng + padLng
		};
	});

	const frame = $derived.by(() => {
		const z = ZOOMS[zoom];
		const base = baseFrame;
		const spanLat = (base.maxLat - base.minLat) / z;
		const spanLng = (base.maxLng - base.minLng) / z;
		const c = center ?? {
			lat: (base.minLat + base.maxLat) / 2,
			lng: (base.minLng + base.maxLng) / 2
		};
		return {
			minLat: c.lat - spanLat / 2,
			maxLat: c.lat + spanLat / 2,
			minLng: c.lng - spanLng / 2,
			maxLng: c.lng + spanLng / 2,
			spanLat,
			spanLng
		};
	});

	// a virtual canvas keeps the cluster distance in screen pixels, not degrees
	const CANVAS = { w: 1000, h: 700 };
	function xy(lat: number, lng: number) {
		return {
			x: (lng - frame.minLng) / frame.spanLng,
			y: (frame.maxLat - lat) / frame.spanLat
		};
	}
	const inFrame = (lat: number, lng: number) => {
		const p = xy(lat, lng);
		return p.x >= -0.015 && p.x <= 1.015 && p.y >= -0.015 && p.y <= 1.015;
	};
	const place = (lat: number, lng: number) => {
		const p = xy(lat, lng);
		return `left:${(p.x * 100).toFixed(2)}%;top:${(p.y * 100).toFixed(2)}%`;
	};
	// a cluster near an edge opens inward, so its list is never cut off
	const popPlace = (lat: number, lng: number) => {
		const p = xy(lat, lng);
		const shift = p.x > 0.55 ? '-100%' : p.x < 0.12 ? '0' : '-50%';
		return `left:${(p.x * 100).toFixed(2)}%;top:${(p.y * 100).toFixed(2)}%;transform:translate(${shift},14px)`;
	};

	const drawable = $derived(inRegion.filter((p) => p.gps !== 'none' && inFrame(p.lat, p.lng)));

	// a label that lands on a marker is dropped rather than stacked on it; the
	// canvas is measured so the rule holds at 390 as well as at 1440
	let canvasW = $state(CANVAS.w);
	const labelGap = $derived(38 * (CANVAS.w / Math.max(canvasW, 200)));
	const shownLabels = $derived.by(() => {
		const pins = drawable.map((p) => xy(p.lat, p.lng));
		return GROUND[region].labels.filter((a) => {
			const q = xy(a.lat, a.lng);
			// keep labels off the frame edge: a name cut in half reads as a bug
			if (!(q.x >= 0.04 && q.x <= 0.96 && q.y >= 0.04 && q.y <= 0.96)) return false;
			return !pins.some(
				(p) => Math.hypot((p.x - q.x) * CANVAS.w, (p.y - q.y) * CANVAS.h) < labelGap
			);
		});
	});
	$effect(() => {
		const node = document.querySelector('.m-canvas');
		if (!node) return;
		const ro = new ResizeObserver(([entry]) => {
			canvasW = entry.contentRect.width;
		});
		ro.observe(node);
		return () => ro.disconnect();
	});
	const offFrame = $derived(inRegion.filter((p) => p.gps !== 'none' && !inFrame(p.lat, p.lng)));

	type Cluster = { key: string; list: Pin[]; anchor: Pin; gps: Gps | 'mixed' };
	const clusters = $derived.by<Cluster[]>(() => {
		const groups: Pin[][] = [];
		const sorted = [...drawable].sort((a, b) => (a.code < b.code ? -1 : 1));
		for (const p of sorted) {
			const pt = xy(p.lat, p.lng);
			const hit = groups.find((g) =>
				g.some((m) => {
					const q = xy(m.lat, m.lng);
					return Math.hypot((q.x - pt.x) * CANVAS.w, (q.y - pt.y) * CANVAS.h) < 22;
				})
			);
			if (hit) hit.push(p);
			else groups.push([p]);
		}
		return groups.map((list) => {
			const states = new Set(list.map((p) => p.gps));
			return {
				key: list.map((p) => p.id).join('|'),
				list,
				anchor: list[0],
				gps: states.size > 1 ? 'mixed' : list[0].gps
			};
		});
	});

	function zoomIn(at?: { lat: number; lng: number }) {
		if (at) center = at;
		zoom = Math.min(zoom + 1, ZOOMS.length - 1);
		openCluster = null;
	}
	function zoomOut() {
		zoom = Math.max(zoom - 1, 0);
		if (zoom === 0) center = null;
		openCluster = null;
	}
	function pickRegion(k: RegionKey) {
		region = k;
		zoom = 0;
		center = null;
		openCluster = null;
		focused = null;
	}

	/* Header counts describe the whole selected region, not the filtered queue:
	   picking "available" must not make busy couriers vanish from "on the road". */
	const regionAll = $derived(all.filter((p) => p.region === region));
	/* Counts that read as "on the road" never include a stale position. */
	const liveOnRoute = $derived(regionAll.filter((p) => p.gps === 'live' && p.open > 0).length);
	const staleOnRoute = $derived(regionAll.filter((p) => p.gps === 'stale' && p.open > 0).length);
	const noPosition = $derived(regionAll.filter((p) => p.gps === 'none').length);
	const regionCustody = $derived(regionAll.reduce((sum, p) => sum + p.custody, 0));
	const lateShipments = $derived(regionAll.reduce((n, p) => n + p.late, 0));
	const newestPingAt = $derived(Math.max(0, ...all.map((p) => p.lastPingAt)));

	const oldestRows = $derived.by(() => {
		const cards = data.board.couriers.flatMap((c) =>
			c.shipments.map((s) => ({ ...s, courierName: c.name, courierId: c.id }))
		);
		return cards.sort((a, b) => b.ageMs - a.ageMs).slice(0, 5);
	});

	/* The ground: hand-placed districts and the two lines that make Cairo legible. */
	/* A shipment cannot be drawn this way: it carries an area, not a coordinate.  */
	type LL = [number, number];
	type Label = { name: string; lat: number; lng: number };
	type Ground = {
		labels: Label[];
		water: LL[];
		ring?: { lat: number; lng: number; rLat: number; rLng: number };
		road?: LL[];
	};
	const GROUND: Record<RegionKey, Ground> = {
		cairo: {
			labels: [
				{ name: 'شبرا', lat: 30.09, lng: 31.245 },
				{ name: 'روض الفرج', lat: 30.08, lng: 31.238 },
				{ name: 'إمبابة', lat: 30.07, lng: 31.2 },
				{ name: 'الزمالك', lat: 30.062, lng: 31.222 },
				{ name: 'المهندسين', lat: 30.056, lng: 31.2 },
				{ name: 'العجوزة', lat: 30.06, lng: 31.205 },
				{ name: 'وسط البلد', lat: 30.045, lng: 31.24 },
				{ name: 'جاردن سيتي', lat: 30.038, lng: 31.23 },
				{ name: 'العباسية', lat: 30.07, lng: 31.27 },
				{ name: 'مصر الجديدة', lat: 30.09, lng: 31.32 },
				{ name: 'مدينة نصر', lat: 30.058, lng: 31.33 },
				{ name: 'النزهة', lat: 30.095, lng: 31.345 },
				{ name: 'المقطم', lat: 30.01, lng: 31.28 },
				{ name: 'مصر القديمة', lat: 30.015, lng: 31.235 },
				{ name: 'السيدة زينب', lat: 30.03, lng: 31.24 },
				{ name: 'المعادي', lat: 29.9608, lng: 31.2589 },
				{ name: 'الدقي', lat: 30.038, lng: 31.201 },
				{ name: 'الجيزة', lat: 30.02, lng: 31.21 },
				{ name: 'بولاق الدكرور', lat: 30.035, lng: 31.19 },
				{ name: 'فيصل', lat: 30.01, lng: 31.16 },
				{ name: 'الهرم', lat: 29.995, lng: 31.145 }
			],
			water: [
				[30.16, 31.196],
				[30.12, 31.213],
				[30.09, 31.224],
				[30.06, 31.231],
				[30.03, 31.228],
				[30.0, 31.218],
				[29.97, 31.202],
				[29.94, 31.185],
				[29.9, 31.165]
			],
			ring: { lat: 30.045, lng: 31.265, rLat: 0.062, rLng: 0.085 },
			road: [
				[30.135, 31.14],
				[29.945, 31.36]
			]
		},
		alex: {
			labels: [
				{ name: 'سان ستيفانو', lat: 31.235, lng: 29.96 },
				{ name: 'كليوباترا', lat: 31.23, lng: 29.95 },
				{ name: 'سيدي جابر', lat: 31.219, lng: 29.942 },
				{ name: 'سموحة', lat: 31.216, lng: 29.945 },
				{ name: 'محرم بك', lat: 31.19, lng: 29.92 },
				{ name: 'العطارين', lat: 31.19, lng: 29.9 },
				{ name: 'المنشية', lat: 31.195, lng: 29.89 },
				{ name: 'المكس', lat: 31.16, lng: 29.85 },
				{ name: 'الدخيلة', lat: 31.14, lng: 29.82 },
				{ name: 'العجمي', lat: 31.133, lng: 29.829 },
				{ name: 'الورديان', lat: 31.175, lng: 29.87 },
				{ name: 'كرموز', lat: 31.165, lng: 29.885 },
				{ name: 'سيدي بشر', lat: 31.245, lng: 29.965 },
				{ name: 'المنتزه', lat: 31.285, lng: 30.02 }
			],
			water: [
				[31.1, 29.79],
				[31.15, 29.85],
				[31.19, 29.9],
				[31.215, 29.945],
				[31.24, 29.99],
				[31.285, 30.03]
			]
		},
		delta: {
			labels: [
				{ name: 'المحلة الكبرى', lat: 30.97, lng: 31.166 },
				{ name: 'سمنود', lat: 30.96, lng: 31.24 },
				{ name: 'طنطا', lat: 30.788, lng: 31.0 },
				{ name: 'كفر الزيات', lat: 30.82, lng: 30.95 },
				{ name: 'زفتى', lat: 30.83, lng: 31.07 }
			],
			water: [
				[30.13, 31.21],
				[31.0, 31.1],
				[30.9, 30.98],
				[30.8, 30.85],
				[30.72, 30.75]
			]
		}
	};

	function path(pts: LL[]): string {
		return pts
			.map(([lat, lng], i) => {
				const p = xy(lat, lng);
				return `${i === 0 ? 'M' : 'L'}${(p.x * 100).toFixed(2)} ${(p.y * 100).toFixed(2)}`;
			})
			.join(' ');
	}
	function ringPath(): string {
		const g = GROUND[region];
		if (!g.ring) return '';
		const c = xy(g.ring.lat, g.ring.lng);
		const rx = (g.ring.rLng / frame.spanLng) * 100;
		const ry = (g.ring.rLat / frame.spanLat) * 100;
		return `M${(c.x * 100 - rx).toFixed(2)} ${(c.y * 100).toFixed(2)} a${rx.toFixed(2)} ${ry.toFixed(2)} 0 1 0 ${(rx * 2).toFixed(2)} 0 a${rx.toFixed(2)} ${ry.toFixed(2)} 0 1 0 -${(rx * 2).toFixed(2)} 0`;
	}

	/* A scale bar, so the frame states its own scale instead of implying one. */
	const scale = $derived.by(() => {
		const mPerPx = (frame.spanLng * 96_400) / CANVAS.w;
		const nice = [100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000];
		const target = mPerPx * 76;
		const m = nice.find((n) => n >= target) ?? 5000;
		return { m, px: Math.round(m / mPerPx), label: m >= 1000 ? `${m / 1000} كم` : `${m} م` };
	});
</script>

<AppShell title="الخريطة الحيّة" crumb="التشغيل · الخريطة" active="live-map">
	<div class="m-page">
		<div class="m-head">
			<h2>الخريطة الحيّة</h2>
			<span class="m-st m-live">
				<i aria-hidden="true"></i>{formatNumber(liveOnRoute)} على الطريق الآن
			</span>
			<span class="m-st m-stale">
				<i aria-hidden="true"></i>{formatNumber(staleOnRoute)} إشارة قديمة خارج العدّ
			</span>
			{#if noPosition > 0}
				<span class="m-st m-none">
					<i aria-hidden="true"></i>{formatNumber(noPosition)} بدون موقع
				</span>
			{/if}
			<span class="m-sub">
				{newestPingAt > 0
					? `أحدث إشارة موقع ${relativeAge(newestPingAt, now)}`
					: 'لا إشارات موقع مسجلة'}{refreshing ? ' · التحديث جار…' : ''}
			</span>
			<div class="m-acts">
				<ToggleGroup.Root
					type="single"
					value={region}
					class="m-chips"
					aria-label="اختيار المنطقة"
					onValueChange={(v) => {
						if (v) pickRegion(v as RegionKey);
					}}
				>
					{#each REGIONS as r (r.key)}
						<ToggleGroup.Item value={r.key} class="m-chip">
							{r.label}<span class="m-c">
								{formatNumber(all.filter((p) => p.region === r.key).length)}
							</span>
						</ToggleGroup.Item>
					{/each}
				</ToggleGroup.Root>
				<ToggleGroup.Root
					type="single"
					bind:value={filter}
					class="m-chips"
					aria-label="تصفية المناديب"
					onValueChange={(v) => {
						if (!v) filter = 'all';
					}}
				>
					<ToggleGroup.Item value="all" class="m-chip">الكل</ToggleGroup.Item>
					<ToggleGroup.Item value="late" class="m-chip m-warn">
						متأخرة<span class="m-c">{formatNumber(lateShipments)}</span>
					</ToggleGroup.Item>
					<ToggleGroup.Item value="available" class="m-chip">متاح</ToggleGroup.Item>
				</ToggleGroup.Root>
				<button class="m-btn" type="button" onclick={refresh} disabled={refreshing} use:press>
					تحديث
				</button>
				<a class="m-btn" href={resolve('/admin/dispatch')} use:press>لوحة التوزيع</a>
			</div>
		</div>

		<div class="m-wrap">
			<section class="m-map" aria-label="مواقع المناديب">
				<div class="m-canvas">
					<svg class="m-geo" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
						{#if region === 'alex'}
							<path d={path(GROUND[region].water)} class="g-sea" />
							<path d={path(GROUND[region].water)} class="g-coast" />
						{:else}
							<path d={path(GROUND[region].water)} class="g-nile" />
						{/if}
						{#if GROUND[region].ring}
							<path d={ringPath()} class="g-ring" />
						{/if}
						{#if GROUND[region].road}
							<path d={path(GROUND[region].road!)} class="g-road" />
						{/if}
					</svg>

					{#each shownLabels as a (a.name)}
						<span class="m-lbl" style={place(a.lat, a.lng)}>{a.name}</span>
					{/each}

					{#each clusters as cl (cl.key)}
						{#if cl.list.length === 1}
							{@const c = cl.anchor}
							<span
								class="m-pin m-{c.gps}"
								class:sel={focused === c.id}
								style={place(c.lat, c.lng)}
								title={`${c.name} · ${GPS_LABEL[c.gps]} · ${c.load}/${c.capacity} · ${c.open} شحنة`}
							>
								<span class="m-dot" aria-hidden="true"></span>
								{#if c.gps === 'live'}<span class="m-cap">{c.name.split(' ')[0]}</span>{/if}
							</span>
						{:else}
							<button
								type="button"
								class="m-pin m-cluster m-{cl.gps}"
								class:sel={openCluster === cl.key}
								style={place(cl.anchor.lat, cl.anchor.lng)}
								onclick={() => (openCluster = openCluster === cl.key ? null : cl.key)}
								title={cl.list.map((c) => c.name).join(' · ')}
								aria-label={`${cl.list.length} مناديب في هذا الموقع، اعرضهم`}
								use:press
							>
								<span class="m-dot" aria-hidden="true"></span>
								<span class="m-cap">{formatNumber(cl.list.length)}</span>
							</button>
							{#if openCluster === cl.key}
								<div class="m-pop" style={popPlace(cl.anchor.lat, cl.anchor.lng)}>
									<div class="m-pop-h">
										<span>{formatNumber(cl.list.length)} مناديب هنا</span>
										<button type="button" class="m-pop-x" onclick={() => (openCluster = null)}>
											إغلاق
										</button>
									</div>
									{#each cl.list as m (m.id)}
										<button
											type="button"
											class="m-pop-r"
											class:on={focused === m.id}
											onclick={() => (focused = m.id)}
										>
											<span class="m-pop-n">{m.name}</span>
											<span class="m-st m-{m.gps}">
												<i aria-hidden="true"></i>{GPS_LABEL[m.gps]}
											</span>
											<span class="m-mono">{m.load}/{m.capacity}</span>
										</button>
									{/each}
									<button
										type="button"
										class="m-pop-z"
										onclick={() => zoomIn({ lat: cl.anchor.lat, lng: cl.anchor.lng })}
									>
										قرّب على هذا الموقع
									</button>
								</div>
							{/if}
						{/if}
					{:else}
						<p class="m-empty">لا يوجد مناديب بموقع داخل هذا الإطار.</p>
					{/each}

					<div class="m-zoom">
						<button
							type="button"
							class="m-zb"
							onclick={zoomOut}
							disabled={zoom === 0}
							aria-label="تصغير"
							use:press
						>
							−
						</button>
						<button
							type="button"
							class="m-zb"
							onclick={() => zoomIn()}
							disabled={zoom === ZOOMS.length - 1}
							aria-label="تكبير"
							use:press
						>
							+
						</button>
					</div>
				</div>

				<div class="m-foot">
					<div class="m-legend">
						<b>آخر موقع</b>
						<span><i class="l-live" aria-hidden="true"></i>إشارة حديثة</span>
						<span><i class="l-stale" aria-hidden="true"></i>إشارة قديمة</span>
						<span><i class="l-none" aria-hidden="true"></i>بدون موقع</span>
					</div>
					<div class="m-scale" aria-hidden="true">
						<span class="m-scale-n">{scale.label}</span>
						<span class="m-scale-bar" style={`width:${scale.px}px`}></span>
					</div>
				</div>
			</section>

			<aside class="m-side" aria-label="طابور المناديب">
				<div class="m-h2">
					<span>طابور المناديب</span>
					<span class="m-n">{formatNumber(inRegion.length)}</span>
				</div>
				<div class="m-cust">
					<span>عهدة المناديب</span>
					<span class="m-mono">{formatMoney(regionCustody)} ج.م</span>
				</div>
				{#each inRegion as c, i (c.id)}
					<div
						class="m-cr"
						class:on={focused === c.id}
						data-courier={c.code}
						use:enter={{ delay: Math.min(i, 10) * 0.015, y: 3 }}
					>
						<div class="m-cr-t">
							<span class="m-cr-n">{c.name}</span>
							<span class="m-st m-{c.gps}">
								<i aria-hidden="true"></i>{GPS_LABEL[c.gps]}{c.gps === 'stale'
									? ` · ${relativeAge(c.lastPingAt, now)}`
									: ''}
							</span>
						</div>
						<div class="m-cr-b">
							<span class="m-mono">{c.code}</span>
							<span>{c.zone || '—'}</span>
							<span class="m-cr-load"><bdi>{c.load}/{c.capacity}</bdi></span>
						</div>
						<div class="m-cr-b">
							<span>{formatNumber(c.open)} شحنة في يده</span>
							{#if c.late > 0}
								<span class="m-late">{formatNumber(c.late)} متأخرة</span>
							{/if}
							{#if c.gps === 'none'}
								<span class="m-cr-ping">لا موقع مسجل</span>
							{:else if c.gps === 'live'}
								<span class="m-cr-ping">آخر إشارة {relativeAge(c.lastPingAt, now)}</span>
							{/if}
							<span class="m-cr-cash m-mono"><bdi>{formatMoney(c.custody)}</bdi></span>
						</div>
					</div>
				{:else}
					<p class="m-empty">لا يوجد مناديب مطابقون.</p>
				{/each}

				{#if elsewhere.length > 0}
					<div class="m-h2">
						<span>خارج المنطقة المختارة</span>
						<span class="m-n">{formatNumber(elsewhere.length)}</span>
					</div>
					{#each elsewhere as c (c.id)}
						<div class="m-cr m-away" data-courier={c.code}>
							<div class="m-cr-t">
								<span class="m-cr-n">{c.name}</span>
								<span class="m-cr-region">
									{REGIONS.find((r) => r.key === c.region)?.label ?? c.city}
								</span>
							</div>
							<div class="m-cr-b">
								<span class="m-mono">{c.code}</span>
								<span>{c.zone || '—'}</span>
								<span class="m-cr-load"><bdi>{c.load}/{c.capacity}</bdi></span>
							</div>
						</div>
					{/each}
				{/if}

				{#if offFrame.length > 0}
					<div class="m-note">
						{formatNumber(offFrame.length)} مناديب في هذه المنطقة خارج الإطار الحالي — موجودون في الطابور
						باسم منطقتهم.
					</div>
				{/if}

				<div class="m-h2">
					<span>أقدم الشحنات مع المناديب (كل المناطق)</span>
					<span class="m-n">يعرض {formatNumber(oldestRows.length)}</span>
				</div>
				{#each oldestRows as s (s.id)}
					<a class="m-old" href={resolve('/shipment/[code]', { code: s.code })} use:press>
						<span class="m-mono">{s.code}</span>
						<span class="m-old-area">{s.areaName || '—'}</span>
						<span class="m-old-courier">{s.courierName}</span>
						<span class="m-old-age">منذ التسجيل {relativeAge(now - s.ageMs, now)}</span>
						<span class="m-mono"><bdi>{formatMoney(s.codAmount)}</bdi></span>
					</a>
				{:else}
					<p class="m-empty">لا توجد شحنات على الطريق الآن.</p>
				{/each}
			</aside>
		</div>
	</div>
</AppShell>

<style>
	.m-page {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}
	.m-head {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 12px 20px 11px;
		border-bottom: 1px solid var(--line-1);
		flex: none;
	}
	.m-head h2 {
		font-size: var(--fs-h1);
		font-weight: 500;
		margin: 0;
	}
	.m-sub {
		font-size: var(--fs-meta);
		color: var(--tx-3);
	}
	.m-acts {
		margin-inline-start: auto;
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.m-wrap {
		flex: 1;
		min-height: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr) 340px;
	}
	.m-map {
		display: flex;
		flex-direction: column;
		min-height: 0;
		overflow: hidden;
		background: var(--bg-2);
		border-inline-end: 1px solid var(--line-2);
	}
	.m-canvas {
		position: relative;
		flex: 1;
		min-height: 0;
	}
	.m-foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		flex-wrap: wrap;
		padding: 7px 12px;
		border-top: 1px solid var(--line-1);
		flex: none;
	}
	.m-geo .g-ring {
		fill: none;
		stroke: var(--line-3);
		stroke-opacity: 0.55;
		stroke-width: 1;
		vector-effect: non-scaling-stroke;
	}
	.m-geo .g-road {
		fill: none;
		stroke: var(--line-3);
		stroke-opacity: 0.4;
		stroke-width: 1;
		vector-effect: non-scaling-stroke;
	}
	.m-geo {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
	.m-geo .g-nile {
		fill: none;
		stroke: var(--st-move);
		stroke-opacity: 0.3;
		stroke-width: 11;
		vector-effect: non-scaling-stroke;
	}
	.m-geo .g-sea {
		fill: none;
		stroke: var(--st-move);
		stroke-opacity: 0.09;
		stroke-width: 64;
		vector-effect: non-scaling-stroke;
	}
	.m-geo .g-coast {
		fill: none;
		stroke: var(--st-move);
		stroke-opacity: 0.35;
		stroke-width: 1.5;
		vector-effect: non-scaling-stroke;
	}
	.m-lbl {
		position: absolute;
		transform: translate(-50%, -50%);
		font-size: 10px;
		color: var(--tx-3);
		white-space: nowrap;
		pointer-events: none;
	}
	.m-pin {
		position: absolute;
		transform: translate(-50%, -50%);
		display: inline-flex;
		align-items: center;
		gap: 5px;
		text-decoration: none;
		color: var(--tx-2);
		font-size: 10px;
		padding: 2px 4px;
	}
	.m-pin .m-dot {
		width: 9px;
		height: 9px;
		display: block;
		flex: none;
	}
	.m-pin.m-live .m-dot {
		background: var(--st-move);
	}
	.m-pin.m-live {
		color: var(--st-move-tx);
	}
	.m-pin.m-stale .m-dot {
		border: 1px dashed var(--tx-3);
	}
	.m-pin.m-stale {
		color: var(--tx-3);
	}
	.m-pin.m-mixed .m-dot {
		border: 1px dashed var(--tx-2);
		background: var(--st-move);
	}
	.m-pin.sel {
		outline: 1px solid var(--accent);
	}
	.m-cluster {
		font: inherit;
		background: var(--bg);
		border: 1px solid var(--line-3);
		padding: 1px 5px;
		gap: 4px;
		cursor: pointer;
	}
	.m-cluster .m-dot {
		background: var(--st-move);
	}
	.m-cluster.m-stale .m-dot {
		background: none;
		border: 1px dashed var(--tx-3);
	}
	.m-cluster.sel {
		border-color: var(--accent);
		color: var(--accent);
	}
	.m-cluster .m-cap {
		font-family: var(--f-mono);
		font-size: 10.5px;
	}
	.m-pop {
		position: absolute;
		z-index: 4;
		min-width: 232px;
		background: var(--bg);
		border: 1px solid var(--line-3);
		box-shadow: var(--shadow-pop, none);
	}
	.m-pop-h {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 6px 9px;
		border-bottom: 1px solid var(--line-1);
		font-size: 10.5px;
		color: var(--tx-2);
	}
	.m-pop-x {
		font: inherit;
		font-size: 10px;
		color: var(--tx-3);
		background: none;
		border: 0;
		cursor: pointer;
	}
	.m-pop-r {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		font: inherit;
		font-size: 10.5px;
		padding: 5px 9px;
		background: none;
		border: 0;
		border-bottom: 1px solid var(--line-1);
		color: var(--tx-2);
		cursor: pointer;
		text-align: start;
	}
	.m-pop-r:hover,
	.m-pop-r.on {
		background: var(--bg-3);
		color: var(--tx-1);
	}
	.m-pop-n {
		flex: 1;
	}
	.m-pop-z {
		width: 100%;
		font: inherit;
		font-size: 10.5px;
		padding: 6px 9px;
		background: none;
		border: 0;
		color: var(--accent);
		cursor: pointer;
		text-align: start;
	}
	.m-zoom {
		position: absolute;
		inset-inline-start: 12px;
		top: 12px;
		display: flex;
		border: 1px solid var(--line-2);
		background: var(--bg);
	}
	.m-zb {
		font: inherit;
		font-size: 13px;
		line-height: 1;
		width: 26px;
		height: 24px;
		background: none;
		border: 0;
		color: var(--tx-2);
		cursor: pointer;
	}
	.m-zb + .m-zb {
		border-inline-start: 1px solid var(--line-1);
	}
	.m-zb:hover:not(:disabled) {
		color: var(--tx-1);
		background: var(--state-hover);
	}
	.m-zb:disabled {
		color: var(--state-disabled);
		cursor: not-allowed;
	}
	.m-late {
		color: var(--accent);
	}
	.m-cap {
		color: inherit;
	}
	.m-scale {
		display: flex;
		align-items: center;
		gap: 7px;
		font-size: 10px;
		color: var(--tx-3);
	}
	.m-scale-bar {
		display: block;
		height: 5px;
		border: 1px solid var(--line-3);
		border-top: 0;
	}
	.m-legend {
		display: flex;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
		font-size: 10.5px;
		color: var(--tx-3);
	}
	.m-legend b {
		font-weight: var(--label-weight);
		color: var(--tx-2);
	}
	.m-legend span {
		display: inline-flex;
		align-items: center;
		gap: 5px;
	}
	.m-legend i {
		width: 8px;
		height: 8px;
		display: block;
	}
	.m-legend .l-live {
		background: var(--st-move);
	}
	.m-legend .l-stale {
		border: 1px dashed var(--tx-3);
	}
	.m-legend .l-none {
		border: 1px solid var(--line-3);
	}
	.m-side {
		min-height: 0;
		overflow: auto;
	}
	.m-h2 {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		height: 32px;
		padding: 0 14px;
		background: var(--bg-2);
		border-bottom: 1px solid var(--line-1);
		font-size: var(--fs-label);
		color: var(--tx-2);
		position: sticky;
		top: 0;
		z-index: 1;
	}
	.m-n {
		font-family: var(--f-mono);
		font-size: 10.5px;
		color: var(--tx-3);
	}
	.m-cust {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 7px 14px;
		border-bottom: 1px solid var(--line-1);
		font-size: var(--fs-meta);
		color: var(--tx-2);
	}
	.m-cr {
		padding: 8px 14px;
		border-bottom: 1px solid var(--line-1);
	}
	.m-cr.on {
		background: var(--bg-3);
		box-shadow: inset -2px 0 0 var(--accent); /* inline-start edge in RTL */
	}
	.m-cr-t {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
	}
	.m-cr-n {
		font-size: var(--fs-body);
		color: var(--tx-1);
	}
	.m-cr-region {
		font-size: 10px;
		color: var(--tx-3);
		border: 1px solid var(--line-2);
		padding: 1px 5px;
		white-space: nowrap;
	}
	.m-cr-b {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-top: 3px;
		font-size: 10.5px;
		color: var(--tx-3);
	}
	.m-cr-load {
		margin-inline-start: auto;
		font-family: var(--f-mono);
		color: var(--tx-2);
	}
	.m-cr-ping {
		margin-inline-start: auto;
	}
	.m-cr-cash {
		color: var(--tx-2);
	}
	.m-away {
		opacity: 0.85;
	}
	.m-note {
		padding: 8px 14px;
		border-bottom: 1px solid var(--line-1);
		font-size: 10.5px;
		color: var(--tx-3);
	}
	.m-old {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 7px 14px;
		border-bottom: 1px solid var(--line-1);
		font-size: 10.5px;
		color: var(--tx-2);
		text-decoration: none;
	}
	.m-old:hover {
		background: var(--bg-3);
		color: var(--tx-1);
	}
	.m-old-area {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.m-old-courier {
		color: var(--tx-3);
		margin-inline-start: auto;
		white-space: nowrap;
	}
	.m-old-age {
		color: var(--tx-1);
	}
	.m-empty {
		margin: 0;
		padding: 14px;
		font-size: var(--fs-meta);
		color: var(--tx-3);
	}
	.m-st {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 11.5px;
		color: var(--tx-2);
	}
	.m-st i {
		width: 8px;
		height: 8px;
		display: block;
		flex: none;
	}
	.m-st.m-live {
		color: var(--st-move-tx);
	}
	.m-st.m-live i {
		background: var(--st-move);
	}
	.m-st.m-stale {
		color: var(--tx-3);
	}
	.m-st.m-stale i {
		border: 1px dashed var(--tx-3);
	}
	.m-st.m-none {
		color: var(--tx-3);
	}
	.m-st.m-none i {
		border: 1px solid var(--line-3);
	}
	.m-mono {
		font-family: var(--f-mono);
		font-weight: var(--mono-weight);
		direction: ltr;
		unicode-bidi: isolate;
	}
	:global(.m-chips) {
		display: flex;
		gap: 2px;
	}
	:global(.m-chip) {
		font: inherit;
		font-size: var(--fs-meta);
		color: var(--tx-2);
		padding: 5px 10px;
		border: 1px solid transparent;
		background: none;
		cursor: pointer;
	}
	:global(.m-chip:hover) {
		color: var(--tx-1);
		background: var(--state-hover);
	}
	:global(.m-chip[data-state='on']) {
		color: var(--tx-1);
		border-color: var(--line-3);
		background: var(--bg-3);
	}
	:global(.m-chip.m-warn) {
		color: var(--accent);
	}
	:global(.m-chip .m-c) {
		font-family: var(--f-mono);
		font-size: 10px;
		color: var(--tx-3);
		margin-inline-start: 4px;
	}
	:global(.m-btn) {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font: inherit;
		font-size: var(--fs-meta);
		padding: 6px 11px;
		border: 1px solid var(--line-2);
		background: none;
		color: var(--tx-2);
		white-space: nowrap;
		text-decoration: none;
		cursor: pointer;
	}
	:global(.m-btn:hover:not(:disabled)) {
		color: var(--tx-1);
		border-color: var(--line-3);
	}
	:global(.m-btn:disabled) {
		color: var(--state-disabled);
		cursor: not-allowed;
	}
	@media (max-width: 900px) {
		.m-page {
			overflow: visible;
		}
		.m-head {
			flex-wrap: wrap;
			gap: 6px 10px;
			padding: 11px 12px 10px;
		}
		.m-sub {
			order: 3;
			width: 100%;
		}
		.m-acts {
			order: 4;
			width: 100%;
			margin-inline-start: 0;
			flex-wrap: wrap;
		}
		.m-wrap {
			display: block;
		}
		.m-map {
			height: 360px;
			border-inline-end: 0;
			border-bottom: 1px solid var(--line-2);
		}
		.m-side {
			overflow: visible;
		}
		.m-legend {
			gap: 8px;
		}
	}
</style>
