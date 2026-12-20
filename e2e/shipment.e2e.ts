import { createShipmentForTest } from './helpers';
import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 1000 } });

for (const theme of ['light', 'dark'] as const) {
	test(`shipment detail, ${theme}: timeline, price snapshot and a real transition`, async ({
		page,
		request
	}) => {
		await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
		await page.goto('/admin/dispatch');
		await page.waitForLoadState('networkidle');
		// the board opens the detail in place now, so the deep link is what this spec is about
		const code = (await page.locator('tbody .d-id a').first().innerText()).trim();
		await page.goto(`/shipment/${code}`);
		await page.waitForLoadState('networkidle');
		await expect(page.locator('.s-code')).toHaveText(code);
		await expect(page.getByText('لقطة السعر وقت الإنشاء')).toBeVisible();
		await expect(page.getByText('سجل الحركات')).toBeVisible();
		await page.waitForTimeout(600);
		await page.screenshot({ path: `screens/shipment-${theme}.png` });
		if (theme === 'dark') {
			// Own fixture: create the shipment here instead of eating a seeded one, so the suite
			// does not need a fresh database to pass. It starts registered, so it is assigned to a
			// courier on the board first, then marked delivered. Two real writes.
			// Own fixture: create the shipment through the API instead of eating a seeded one, so
			// the suite does not need a fresh database to pass. It starts registered, so the test
			// takes whatever the state machine offers next: still a real write.
			const code = await createShipmentForTest(request, Date.now().toString(36));
			await page.goto(`/shipment/${code}`);
			await page.waitForLoadState('networkidle');
			const before = (await page.locator('.s-st').innerText()).trim();
			await page
				.locator('main main [data-slot="button"]')
				.filter({ hasNotText: /طباعة|صفحة|اللوحة|رحلة/ })
				.first()
				.click();
			await expect(page.getByText('تم تحديث حالة الشحنة')).toBeVisible();
			await expect
				.poll(async () => (await page.locator('.s-st').innerText()).trim())
				.not.toBe(before);
		}
	});
}

test('shipment detail at 390px: settled, readable, and every section reachable above the dock', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/admin/dispatch');
	await page.waitForLoadState('networkidle');
	// 390 keeps the deep link rather than opening in place
	const narrowCode = (await page.locator('tbody .d-id a').first().innerText()).trim();
	await page.locator('tbody .d-id a').first().click();
	await page.waitForURL(/\/shipment\//);
	await page.waitForLoadState('networkidle');
	await expect(page.locator('.s-code')).toHaveText(narrowCode);
	await page.waitForTimeout(1200);
	const over = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(over).toBeLessThanOrEqual(0);
	// after the entrance animation settles, every timeline row is fully opaque
	const opacities = await page
		.locator('.s-tl li')
		.evaluateAll((els) => els.map((e) => Number(getComputedStyle(e).opacity)));
	expect(opacities.length).toBeGreaterThan(0);
	expect(Math.min(...opacities)).toBe(1);
	await page.screenshot({ path: 'screens/shipment-390.png' });
	// the last section scrolls fully above the bottom dock
	const last = page.locator('.s-tok');
	await last.scrollIntoViewIfNeeded();
	await page.waitForTimeout(300);
	const box = await last.boundingBox();
	const dock = await page.locator('.k-bottom').boundingBox();
	expect(box!.y + box!.height).toBeLessThanOrEqual(dock!.y);
	await page.screenshot({ path: 'screens/shipment-390-bottom.png' });
});
