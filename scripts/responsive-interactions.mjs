// Interactive responsive checks: dialogs, palette, menus, tabs, OTP step.
// Opens overlays at 320/390 and asserts no element leaves the viewport.
// Usage: node scripts/responsive-interactions.mjs (dev server on :5173)
import { chromium } from '@playwright/test';

const BASE = process.env.BASE || 'http://localhost:5173';
const SHOTS = process.env.SHOTS || '';
let failures = 0;

async function login(page, email) {
	await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
	await page.waitForLoadState('networkidle').catch(() => {});
	await page.fill('input[name="email"]', email);
	await page.fill('input[name="password"]', 'Alnour2026!');
	await page.getByRole('button', { name: /^دخول/ }).first().click();
	await page.waitForSelector('#otp-0', { timeout: 20000 });
	const match = /رمز تجريبي[^<]*<[^>]*>\s*(\d{6})\s*</.exec(await page.content());
	await page.locator('#otp-0').focus();
	await page.keyboard.type(match[1]);
	await page.getByRole('button', { name: /تأكيد الدخول/ }).click();
	await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 20000 });
}

function overflowInPage() {
	const vw = window.innerWidth;
	const bad = [];
	for (const el of document.querySelectorAll('body *')) {
		const r = el.getBoundingClientRect();
		if (!r.width || !r.height || (r.left >= -1 && r.right <= vw + 1)) continue;
		let n = el.parentElement;
		let contained = false;
		let hidden = false;
		while (n && n !== document.documentElement) {
			const cs = getComputedStyle(n);
			if (/(auto|scroll)/.test(cs.overflowX)) {
				const pr = n.getBoundingClientRect();
				if (pr.left >= -1 && pr.right <= vw + 1) contained = true;
			}
			if (
				cs.display === 'none' ||
				cs.visibility === 'hidden' ||
				Number(cs.opacity) === 0 ||
				n.getAttribute?.('aria-hidden') === 'true'
			)
				hidden = true;
			n = n.parentElement;
		}
		if (!contained && !hidden && r.right > 0 && r.left < vw)
			bad.push({
				el: el.tagName.toLowerCase() + '.' + [...el.classList].slice(0, 3).join('.'),
				left: Math.round(r.left),
				right: Math.round(r.right),
				text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40)
			});
	}
	const mains = [...document.querySelectorAll('main')].map((e) => e.scrollWidth - e.clientWidth);
	return {
		vw,
		hScroll: document.documentElement.scrollWidth > vw + 1,
		mainH: mains.some((d) => d > 1),
		bad: bad.slice(0, 8),
		badCount: bad.length
	};
}

async function check(page, label) {
	await page.waitForTimeout(450);
	const a = await page.evaluate(overflowInPage);
	const ok = !a.hScroll && !a.mainH && a.badCount === 0;
	if (!ok) failures++;
	console.log(
		`${ok ? 'ok  ' : 'FAIL'} ${label} @${a.vw} hScroll=${a.hScroll} mainH=${a.mainH} offenders=${a.badCount}`
	);
	for (const b of a.bad) console.log(`     ↳ ${b.el} [${b.left}..${b.right}] "${b.text}"`);
	if (SHOTS) {
		const slug = label.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '');
		await page.screenshot({ path: `${SHOTS}/responsive-${slug}-${a.vw}.png` }).catch(() => {});
	}
	return ok;
}

async function clickText(page, text, label) {
	const loc = page.getByRole('button', { name: new RegExp(text) }).first();
	if ((await loc.count()) === 0) {
		console.log('skip (no button)', label, text);
		return false;
	}
	await loc.scrollIntoViewIfNeeded().catch(() => {});
	await loc
		.click({ timeout: 8000 })
		.catch((e) => console.log('click fail', label, e.message.slice(0, 120)));
	await check(page, label);
	return true;
}

const browser = await chromium.launch();

// OTP step geometry (the old layout pushed it off-screen on phones)
for (const w of [320, 390]) {
	const ctx = await browser.newContext({
		viewport: { width: w, height: 844 },
		isMobile: true,
		hasTouch: true
	});
	const page = await ctx.newPage();
	await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
	await page.waitForLoadState('networkidle').catch(() => {});
	await check(page, 'login-credentials');
	await page.fill('input[name="email"]', 'dispatcher@alnour.iq');
	await page.fill('input[name="password"]', 'Alnour2026!');
	await page.getByRole('button', { name: /^دخول/ }).first().click();
	await page.waitForSelector('#otp-0');
	await check(page, 'login-otp');
	const geo = await page.evaluate(() =>
		[...document.querySelectorAll('[id^="otp-"]')].map((e) => {
			const r = e.getBoundingClientRect();
			return [Math.round(r.left), Math.round(r.right)];
		})
	);
	const otpOk = geo.every(([l, r]) => l >= 0 && r <= w);
	if (!otpOk) failures++;
	console.log(`${otpOk ? 'ok  ' : 'FAIL'} otp boxes inside viewport @${w}`, JSON.stringify(geo));
	// a real tap on the first box must land (no overlapping intercept)
	await page
		.locator('#otp-0')
		.click({ timeout: 5000 })
		.then(
			() => console.log(`ok   otp-0 tappable @${w}`),
			() => {
				failures++;
				console.log(`FAIL otp-0 not tappable @${w}`);
			}
		);
	await ctx.close();
}

for (const w of [320, 390]) {
	const ctx = await browser.newContext({
		viewport: { width: w, height: 844 },
		isMobile: true,
		hasTouch: true
	});
	const page = await ctx.newPage();
	await login(page, 'dispatcher@alnour.iq');

	await page.goto(BASE + '/admin', { waitUntil: 'domcontentloaded' });
	await page.waitForTimeout(500);
	await page.locator('.k-searchbtn').click();
	await check(page, 'palette-open');
	await page.keyboard.type('EG-0001');
	await check(page, 'palette-typed');
	await page.keyboard.press('Escape');

	const dialogs = [
		['/admin/branch', 'استلام من تاجر', 'branch-pickup-dialog'],
		['/admin/branch', 'تسليم عهدة', 'branch-handover-dialog'],
		['/admin/settlements', 'تسوية جديدة', 'settlements-new-dialog'],
		['/admin/api-keys', 'مفتاح جديد', 'api-keys-new-dialog'],
		['/admin/tariffs', 'تعديل', 'tariffs-edit'],
		['/admin/money', 'عكس القيد', 'money-reversal'],
		['/admin/webhooks', 'نقطة نهاية', 'webhooks-endpoint'],
		['/admin/dispatch', 'تعيين', 'dispatch-assign']
	];
	for (const [path, text, label] of dialogs) {
		await page.goto(BASE + path, { waitUntil: 'domcontentloaded' });
		await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
		await clickText(page, text, label);
		await page.keyboard.press('Escape').catch(() => {});
	}

	await page.goto(BASE + '/admin/live', { waitUntil: 'domcontentloaded' });
	await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
	await page.waitForTimeout(800);
	await check(page, 'live-map');
	const pin = page.locator('.m-cluster').first();
	if ((await pin.count()) > 0) {
		await pin.click({ timeout: 5000 }).catch(() => {});
		await check(page, 'live-cluster-open');
	}

	// bits-ui select / dropdown menus (portals)
	for (const [path, selector, label] of [
		['/admin/dispatch', '.d-select', 'dispatch-branch-menu'],
		['/admin/branch', '.b-select', 'branch-picker-menu'],
		['/admin/live', '.m-chip', 'live-city-menu']
	]) {
		await page.goto(BASE + path, { waitUntil: 'domcontentloaded' });
		await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
		const trigger = page.locator(selector).first();
		if ((await trigger.count()) > 0) {
			await trigger.scrollIntoViewIfNeeded().catch(() => {});
			await trigger.click({ timeout: 8000 }).catch(() => {});
			await check(page, label);
			await page.keyboard.press('Escape').catch(() => {});
		} else console.log('skip (no trigger)', label);
	}

	await page.goto(BASE + '/admin/shipments/new', { waitUntil: 'domcontentloaded' });
	await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
	await check(page, 'shipments-new-form');
	await ctx.close();
}

// merchant + courier tabs/dialogs
for (const w of [320, 390]) {
	const ctx = await browser.newContext({
		viewport: { width: w, height: 844 },
		isMobile: true,
		hasTouch: true
	});
	const page = await ctx.newPage();
	await login(page, 'rahma@alnour.iq');
	await page.goto(BASE + '/merchant', { waitUntil: 'domcontentloaded' });
	await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
	await clickText(page, 'شحنة جديدة', 'merchant-new-shipment');
	await ctx.close();

	const ctx2 = await browser.newContext({
		viewport: { width: w, height: 844 },
		isMobile: true,
		hasTouch: true
	});
	const courier = await ctx2.newPage();
	await login(courier, 'ahmed@alnour.iq');
	for (const view of ['tasks', 'map', 'wallet', 'account']) {
		await courier.goto(BASE + `/courier?view=${view}`, { waitUntil: 'domcontentloaded' });
		await courier.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
		await check(courier, `courier-${view}`);
	}
	await ctx2.close();
}

await browser.close();
console.log(failures ? `\nFAILURES ${failures}` : '\nALL INTERACTIVE CHECKS PASS');
process.exit(failures ? 1 : 0);
