// Responsive audit: every screen x 320/360/390/414/768.
// Checks bounding boxes (left<0 or right>width, so RTL left-overflow counts),
// page/main horizontal scroll, wide tables, and sub-44px touch targets.
// Intentional in-container scroll (overflow-x auto/scroll wrappers) is allowed;
// overflow hidden/clip is NOT treated as contained, it clips text.
// Usage: node scripts/responsive-audit.mjs   (dev server on :5173, BASE overridable)
// Env: WIDTHS=320,390  ONLY=/admin/money  SHOTS=screens  OUT=/tmp/audit.json
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const BASE = process.env.BASE || 'http://localhost:5173';
const WIDTHS = (process.env.WIDTHS || '320,360,390,414,768').split(',').map(Number);
const ONLY = process.env.ONLY || '';
const SHOTS = process.env.SHOTS || '';

const ADMIN = [
	'/admin',
	'/admin/shipments',
	'/admin/shipments/new',
	'/admin/dispatch',
	'/admin/branch',
	'/admin/linehaul',
	'/admin/live',
	'/admin/money',
	'/admin/settlements',
	'/admin/reports',
	'/admin/tariffs',
	'/admin/api-keys',
	'/admin/webhooks',
	'/admin/notifications',
	'/admin/audit',
	'/admin/search',
	'/shipment/EG-000101',
	'/shipment/EG-000101/waybill',
	'/settlement/stl_0001'
];
const SCREENS = [
	{ role: 'public', paths: ['/login', '/track', '/t/A8CZ7-SEC88'] },
	{ role: 'admin', email: 'dispatcher@alnour.iq', paths: ADMIN },
	{
		role: 'merchant',
		email: 'rahma@alnour.iq',
		paths: [
			'/merchant',
			'/merchant?tab=requests',
			'/merchant?tab=wallet',
			'/merchant?tab=reports',
			'/merchant/quote',
			'/merchant/rates'
		]
	},
	{ role: 'courier', email: 'ahmed@alnour.iq', paths: ['/courier'] }
];

async function login(page, email) {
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

// runs in the page
function auditInPage() {
	const vw = window.innerWidth;
	const desc = (el) => {
		let s = el.tagName.toLowerCase();
		if (el.id) s += '#' + el.id;
		const cls = [...el.classList].slice(0, 4).join('.');
		if (cls) s += '.' + cls;
		return s;
	};
	const path = (el) => {
		const parts = [];
		let n = el;
		while (n && n !== document.body && parts.length < 5) {
			parts.unshift(desc(n));
			n = n.parentElement;
		}
		return parts.join(' > ');
	};
	const contained = (el) => {
		let n = el.parentElement;
		while (n && n !== document.documentElement) {
			const cs = getComputedStyle(n);
			if (/(auto|scroll)/.test(cs.overflowX)) {
				const r = n.getBoundingClientRect();
				if (r.left >= -1 && r.right <= vw + 1) return true;
			}
			n = n.parentElement;
		}
		return false;
	};
	const hiddenish = (el) => {
		let n = el;
		while (n && n !== document.documentElement) {
			if (n.hidden || n.getAttribute?.('aria-hidden') === 'true' || n.inert) return true;
			const cs = getComputedStyle(n);
			if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0)
				return true;
			n = n.parentElement;
		}
		return false;
	};
	const offenders = [];
	const seen = new Set();
	for (const el of document.querySelectorAll('body *')) {
		const r = el.getBoundingClientRect();
		if (r.width === 0 || r.height === 0) continue;
		if (r.left >= -1 && r.right <= vw + 1) continue;
		if (hiddenish(el) || contained(el)) continue;
		const fullyOff = r.right <= 0 || r.left >= vw;
		const key = path(el);
		if (seen.has(key)) continue;
		seen.add(key);
		offenders.push({
			el: desc(el),
			path: key,
			fullyOff,
			left: Math.round(r.left),
			right: Math.round(r.right),
			w: Math.round(r.width),
			text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60)
		});
	}
	const partial = offenders.filter((o) => !o.fullyOff);
	const outermost = partial.filter(
		(o) => !partial.some((p) => p !== o && o.path.startsWith(p.path + ' > '))
	);
	const smallTargets = [];
	for (const el of document.querySelectorAll(
		'a[href],button,[role="button"],input:not([type="hidden"]),select,textarea,[role="tab"],[role="switch"],[role="checkbox"],summary'
	)) {
		const r = el.getBoundingClientRect();
		if (r.width === 0 || r.height === 0 || hiddenish(el)) continue;
		if (r.height < 43.5 || r.width < 43.5) {
			const inline = el.tagName === 'A' && getComputedStyle(el).display === 'inline';
			smallTargets.push({
				el: desc(el),
				w: Math.round(r.width),
				h: Math.round(r.height),
				inline,
				text: (el.textContent || el.getAttribute('aria-label') || '')
					.trim()
					.replace(/\s+/g, ' ')
					.slice(0, 40)
			});
		}
	}
	const fixed = [];
	for (const el of document.querySelectorAll('body *')) {
		const cs = getComputedStyle(el);
		if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
		const r = el.getBoundingClientRect();
		if (r.width === 0 || r.height === 0 || hiddenish(el)) continue;
		if (r.bottom < 0 || r.top > window.innerHeight) continue;
		fixed.push({
			el: desc(el),
			pos: cs.position,
			left: Math.round(r.left),
			right: Math.round(r.right),
			top: Math.round(r.top),
			bottom: Math.round(r.bottom),
			z: cs.zIndex
		});
	}
	const mains = [...document.querySelectorAll('main')].map((e) => ({
		sw: e.scrollWidth,
		cw: e.clientWidth
	}));
	const wideTables = [...document.querySelectorAll('table')].filter(
		(t) => t.getBoundingClientRect().width > vw + 1
	).length;
	return {
		vw,
		docScrollW: document.documentElement.scrollWidth,
		hScroll: document.documentElement.scrollWidth > vw + 1,
		mainHScroll: mains.some((m) => m.sw > m.cw + 1),
		mains,
		wideTables,
		offenders: outermost.slice(0, 25),
		offenderCount: outermost.length,
		fullyOff: offenders.filter((o) => o.fullyOff).slice(0, 6),
		smallTargets: smallTargets.slice(0, 40),
		smallCount: smallTargets.length,
		smallNonInline: smallTargets.filter((t) => !t.inline).length,
		fixed: fixed.slice(0, 15)
	};
}

const browser = await chromium.launch();
const results = [];
for (const group of SCREENS) {
	const ctx = await browser.newContext({
		viewport: { width: 390, height: 844 },
		isMobile: true,
		hasTouch: true
	});
	const page = await ctx.newPage();
	if (group.email) {
		try {
			await login(page, group.email);
			console.log('logged in', group.role, page.url());
		} catch (e) {
			console.log('LOGIN FAIL', group.role, e.message);
		}
	}
	for (const p of group.paths) {
		if (ONLY && !ONLY.split(',').some((o) => p.includes(o))) continue;
		for (const w of WIDTHS) {
			await page.setViewportSize({ width: w, height: w >= 768 ? 1024 : 844 });
			try {
				const resp = await page.goto(BASE + p, {
					waitUntil: 'domcontentloaded',
					timeout: 45000
				});
				await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {});
				await page.waitForTimeout(250);
				const a = await page.evaluate(auditInPage);
				const finalUrl = new URL(page.url()).pathname;
				results.push({
					role: group.role,
					path: p,
					width: w,
					status: resp?.status(),
					finalUrl,
					...a
				});
				const flag = a.hScroll || a.offenderCount || a.mainHScroll ? 'FAIL' : 'ok  ';
				console.log(
					`${flag} ${group.role} ${p} @${w} status=${resp?.status()} final=${finalUrl} hScroll=${a.hScroll} mainH=${a.mainHScroll} wideTbl=${a.wideTables} offenders=${a.offenderCount} small=${a.smallCount}(nonInline ${a.smallNonInline})`
				);
				for (const o of a.offenders.slice(0, 8))
					console.log(`     ↳ ${o.path} [${o.left}..${o.right} w=${o.w}] "${o.text}"`);
				if (SHOTS && (w === 390 || w === 320)) {
					const slug = p.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'root';
					await page.screenshot({ path: `${SHOTS}/responsive-${slug}-${w}.png` }).catch(() => {});
				}
			} catch (e) {
				results.push({
					role: group.role,
					path: p,
					width: w,
					error: String(e.message).slice(0, 200)
				});
				console.log(`ERR  ${group.role} ${p} @${w} ${e.message.slice(0, 160)}`);
			}
		}
	}
	await ctx.close();
}
await browser.close();
writeFileSync(process.env.OUT || '/tmp/responsive-audit.json', JSON.stringify(results, null, 1));
const fails = results.filter((r) => r.hScroll || r.offenderCount || r.mainHScroll || r.error);
console.log(`\nTOTAL ${results.length} checks, FAIL ${fails.length}`);
for (const f of fails)
	console.log(
		'FAIL',
		f.role,
		f.path,
		'@' + f.width,
		f.error || `hScroll=${f.hScroll} mainH=${f.mainHScroll} offenders=${f.offenderCount}`
	);
process.exit(fails.length ? 1 : 0);
