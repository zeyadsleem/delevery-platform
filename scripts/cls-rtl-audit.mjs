// CLS + RTL/font audit: throttled loads of key screens, measuring real
// layout-shift (PerformanceObserver), external font requests, horizontal
// overflow, and computed direction/letter-spacing on Arabic text.
// Usage: node scripts/cls-rtl-audit.mjs   (dev server on :5173, BASE overridable)
// Env: SHOTS=screens  (write screenshots), WIDTHS=390,1280
import { chromium } from '@playwright/test';

const BASE = process.env.BASE || 'http://localhost:5173';
const WIDTHS = (process.env.WIDTHS || '390,1280').split(',').map(Number);
const SHOTS = process.env.SHOTS || '';

const CLS_INIT = () => {
	window.__cls = 0;
	window.__shifts = [];
	new PerformanceObserver((list) => {
		for (const e of list.getEntries()) {
			if (e.hadRecentInput) continue;
			window.__cls += e.value;
			window.__shifts.push({
				value: +e.value.toFixed(4),
				sources: (e.sources || []).map((s) => {
					const n = s.node;
					return n
						? n.nodeName +
								(n.className && typeof n.className === 'string'
									? '.' + n.className.split(' ')[0]
									: '')
						: '?';
				})
			});
		}
	}).observe({ type: 'layout-shift', buffered: true });
};

const THROTTLE = {
	offline: false,
	latency: 150,
	downloadThroughput: (1.6 * 1024 * 1024) / 8,
	uploadThroughput: (750 * 1024) / 8
};
const FAST = { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 };

async function login(page, email, cdp) {
	// OTP codes expire in ~30s; throttling is for measuring screens, not login
	if (cdp) await cdp.send('Network.emulateNetworkConditions', FAST).catch(() => {});
	await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
	await page.waitForLoadState('networkidle').catch(() => {});
	await page.fill('input[name="email"]', email);
	await page.fill('input[name="password"]', 'Alnour2026!');
	await page.getByRole('button', { name: /^دخول/ }).first().click();
	await page.waitForSelector('#otp-0', { timeout: 20000 });
	const match = /رمز تجريبي[^<]*<[^>]*>\s*(\d{6})\s*</.exec(await page.content());
	if (!match) throw new Error('no demo OTP for ' + email);
	await page.locator('#otp-0').focus();
	await page.keyboard.type(match[1]);
	await page.getByRole('button', { name: /تأكيد الدخول/ }).click();
	await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 20000 });
}

const browser = await chromium.launch();
const results = [];

for (const width of WIDTHS) {
	const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 } });
	const page = await ctx.newPage();
	// slow-4G-ish throttling so font swap (if any) is actually exercised
	const cdp = await ctx.newCDPSession(page).catch(() => null);
	if (cdp) await cdp.send('Network.emulateNetworkConditions', THROTTLE).catch(() => {});
	await page.addInitScript(CLS_INIT);
	const fontRequests = [];
	page.on('request', (r) => {
		const u = r.url();
		if (/fonts\.googleapis|fonts\.gstatic/.test(u)) fontRequests.push('EXTERNAL ' + u);
		else if (/\.woff2($|\?)/.test(u)) fontRequests.push(u.split('/').pop());
	});

	const screens = ['/login', '/track'];
	for (const path of screens) {
		await page.goto(BASE + path, { waitUntil: 'load' });
		await page.waitForTimeout(2500);
		results.push(
			await page.evaluate(
				(p) => ({
					path: p,
					width: innerWidth,
					cls: +window.__cls.toFixed(4),
					shifts: window.__shifts,
					overflowX: document.documentElement.scrollWidth - innerWidth,
					dir: document.documentElement.dir,
					font: getComputedStyle(document.body).fontFamily,
					h1Spacing: document.querySelector('h1')
						? getComputedStyle(document.querySelector('h1')).letterSpacing
						: null
				}),
				path
			)
		);
		await page.evaluate(() => {
			window.__cls = 0;
			window.__shifts = [];
		});
	}

	await login(page, 'dispatcher@alnour.iq', cdp);
	if (cdp) await cdp.send('Network.emulateNetworkConditions', THROTTLE).catch(() => {});
	for (const path of [
		'/admin',
		'/admin/dispatch',
		'/admin/money',
		'/admin/shipments/new',
		'/admin/live'
	]) {
		await page.goto(BASE + path, { waitUntil: 'load' });
		await page.waitForTimeout(2500);
		results.push(
			await page.evaluate(
				(p) => ({
					path: p,
					width: innerWidth,
					cls: +window.__cls.toFixed(4),
					shifts: window.__shifts.slice(0, 5),
					overflowX: document.documentElement.scrollWidth - innerWidth,
					tel: (() => {
						const t = document.querySelector('input[type="tel"]');
						return t
							? {
									dir: t.dir,
									direction: getComputedStyle(t).direction,
									align: getComputedStyle(t).textAlign
								}
							: null;
					})(),
					fontsLoaded: [...document.fonts]
						.filter((f) => f.status === 'loaded')
						.map((f) => f.family + ' ' + f.weight)
				}),
				path
			)
		);
		await page.evaluate(() => {
			window.__cls = 0;
			window.__shifts = [];
		});
		if (SHOTS && path === '/admin') {
			await page.screenshot({ path: `${SHOTS}/font-rtl-admin-${width}.png` });
		}
	}
	console.log(`--- width ${width} font requests:`, [...new Set(fontRequests)].join(', ') || 'none');
	await ctx.close();
}

await browser.close();
for (const r of results) console.log(JSON.stringify(r));
const worst = Math.max(...results.map((r) => r.cls));
console.log('WORST CLS', worst.toFixed(4), worst <= 0.1 ? 'PASS (<=0.1)' : 'FAIL (>0.1)');
