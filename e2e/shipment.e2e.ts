import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 1000 } });

for (const theme of ['light', 'dark'] as const) {
	test(`shipment detail, ${theme}: timeline, price snapshot and a real transition`, async ({
		page
	}) => {
		await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
		await page.goto('/admin/dispatch');
		await page.waitForLoadState('networkidle');
		const link = page.locator('tbody .d-id a').first();
		const code = (await link.innerText()).trim();
		await link.click();
		await page.waitForURL(/\/shipment\//);
		await page.waitForLoadState('networkidle');
		await expect(page.locator('.s-code')).toHaveText(code);
		await expect(page.getByText('لقطة السعر وقت الإنشاء')).toBeVisible();
		await expect(page.getByText('سجل الحركات')).toBeVisible();
		await page.waitForTimeout(600);
		await page.screenshot({ path: `screens/shipment-${theme}.png` });
		if (theme === 'dark') {
			// a shipment that is out for delivery can be marked delivered; that is a real write
			await page.goto('/admin/dispatch');
			await page.waitForLoadState('networkidle');
			// the board now filters by what the operator has to do, not by in-transit, so pick
			// the first row whose own stage word is "مع المندوب": only those can be delivered
			const row = page
				.locator('tbody tr')
				.filter({ has: page.locator('.d-stage', { hasText: 'مع المندوب' }) })
				.first();
			await expect(row).toBeVisible();
			await row.locator('.d-id a').click();
			await page.waitForURL(/\/shipment\//);
			await page.waitForLoadState('networkidle');
			const before = (await page.locator('.s-st').innerText()).trim();
			await page.getByRole('button', { name: 'تم التسليم' }).click();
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
	await page.locator('tbody .d-id a').first().click();
	await page.waitForURL(/\/shipment\//);
	await page.waitForLoadState('networkidle');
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
	const dock = await page.locator('.k-rail').boundingBox();
	expect(box!.y + box!.height).toBeLessThanOrEqual(dock!.y);
	await page.screenshot({ path: 'screens/shipment-390-bottom.png' });
});
