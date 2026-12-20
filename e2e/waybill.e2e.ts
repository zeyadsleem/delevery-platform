import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1100, height: 900 } });

test('waybill opens from the shipment, carries the QR, and hides its toolbar in print', async ({
	page
}) => {
	await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
	await page.goto('/admin/dispatch');
	await page.waitForLoadState('networkidle');
	const code = (await page.locator('tbody .d-id a').first().innerText()).trim();
	await page.goto(`/shipment/${code}`);
	await page.waitForLoadState('networkidle');
	await page.getByRole('link', { name: 'طباعة بوليصة' }).click();
	await page.waitForURL(/\/waybill$/);
	await expect(page.locator('.w-code')).toHaveText(code);
	await expect(page.locator('.w-qr svg')).toBeVisible();
	await expect(page.locator('.w-cod')).toContainText('ج.م');
	await page.screenshot({ path: 'screens/waybill-screen.png' });
	await page.emulateMedia({ media: 'print' });
	await expect(page.locator('.w-bar')).toBeHidden();
	await page.screenshot({ path: 'screens/waybill-print.png' });
	const pdf = await page.pdf({ format: 'A4' });
	expect(pdf.length).toBeGreaterThan(5000);
});

test('the printed QR decodes to the configured public origin and opens tracking without signing in', async ({
	page,
	browser
}) => {
	const { default: jsQR } = await import('jsqr');
	const { PNG } = await import('pngjs');
	const { existsSync, readFileSync } = await import('node:fs');
	// CI has no .env (ORIGIN comes from the workflow env); locally .env holds it.
	const origin = (
		process.env.ORIGIN ??
		(existsSync('.env')
			? /^ORIGIN="?([^"\n]+)"?/m.exec(readFileSync('.env', 'utf8'))?.[1]
			: undefined) ??
		'http://localhost:5173'
	).replace(/\/+$/, '');

	await page.goto('/admin/dispatch');
	await page.waitForLoadState('networkidle');
	const code = (await page.locator('tbody .d-id a').first().innerText()).trim();
	await page.goto(`/shipment/${code}/waybill`);
	const png = PNG.sync.read(await page.locator('.w-qr svg').screenshot());
	const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
	expect(decoded, 'the QR must decode').not.toBeNull();
	const target = decoded!.data;
	expect(
		target.startsWith(`${origin}/t/`),
		`QR points at the configured origin, got ${target}`
	).toBe(true);

	// a fresh context has no cookies: the public page must load for anyone with the link
	const anon = await browser.newContext({ storageState: { cookies: [], origins: [] } });
	const anonPage = await anon.newPage();
	// in dev the configured origin is the dev server itself
	const res = await anonPage.goto(target);
	expect(res?.status()).toBe(200);
	expect(new URL(anonPage.url()).pathname.startsWith('/t/')).toBe(true);
	await expect(anonPage.locator('body')).toContainText(code);
	await anon.close();
});
