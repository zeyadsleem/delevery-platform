import { chromium } from '@playwright/test';
const BASE = process.env.BASE || 'https://delivery.zeyadsleem1.workers.dev';
const proxyUrl = process.env.https_proxy || process.env.HTTPS_PROXY;
let proxy;
if (proxyUrl) {
	const u = new URL(proxyUrl);
	proxy = {
		server: `${u.protocol}//${u.host}`,
		username: decodeURIComponent(u.username),
		password: decodeURIComponent(u.password)
	};
}
const browser = await chromium.launch(proxy && !BASE.includes('localhost') ? { proxy } : {});
async function page(w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const p = await ctx.newPage();
  await p.addInitScript(() => {
    window.__tools = {};
    const mc = { registerTool: async (tool, opts) => { window.__tools[tool.name] = { tool, signal: !!opts?.signal }; } };
    Object.defineProperty(document, 'modelContext', { value: mc, configurable: true });
  });
  return p;
}
const desk = await page(1280, 800);
await desk.goto(BASE + '/login', { waitUntil: 'networkidle' });
await desk.evaluate(() => document.fonts.ready);
await desk.waitForTimeout(600);
const probe = await desk.evaluate(async () => {
  const names = Object.keys(window.__tools);
  const run = async (n, input) => window.__tools[n].tool.execute(input, { signal: new AbortController().signal });
  return {
    names,
    signals: Object.values(window.__tools).map((t) => t.signal),
    track: await run('track_shipment', { code: 'EG-000214' }),
    apps: (await run('list_apps', {})).sections.map((s) => s.key),
    help: await run('search_help', { query: 'تجربة' }),
    demo: await run('demo_entry', {}),
    badNav: await run('navigate_to_section', { section: 'settlements-delete' })
  };
});
console.log(JSON.stringify(probe, null, 1));
await desk.screenshot({ path: 'screenshots/webmcp-login-desktop.png' });
await desk.goto(BASE + '/track', { waitUntil: 'networkidle' });
await desk.evaluate(() => document.fonts.ready); await desk.waitForTimeout(500);
await desk.screenshot({ path: 'screenshots/webmcp-track-desktop.png' });
const mob = await page(390, 844);
await mob.goto(BASE + '/login', { waitUntil: 'networkidle' });
await mob.evaluate(() => document.fonts.ready); await mob.waitForTimeout(600);
await mob.screenshot({ path: 'screenshots/webmcp-login-mobile.png' });
await mob.goto(BASE + '/track', { waitUntil: 'networkidle' });
await mob.evaluate(() => document.fonts.ready); await mob.waitForTimeout(500);
await mob.screenshot({ path: 'screenshots/webmcp-track-mobile.png' });
await browser.close();
