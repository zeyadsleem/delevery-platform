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
			const before = (await page.locator('.s-st').innerText()).trim();
			const actions = page.locator('.s-actions .s-btn');
			await expect(actions.first()).toBeVisible();
			const simple = page
				.locator('.s-actions button.s-btn:not([disabled])')
				.filter({ hasNotText: 'تعذر' })
				.first();
			expect(await simple.count(), 'the oldest row has a plain next step').toBeGreaterThan(0);
			{
				await simple.click();
				await expect(page.getByText('تم تحديث حالة الشحنة')).toBeVisible();
				await expect
					.poll(async () => (await page.locator('.s-st').innerText()).trim())
					.not.toBe(before);
			}
		}
	});
}

test('shipment detail at 390px has no sideways scroll', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/admin/dispatch');
	await page.waitForLoadState('networkidle');
	await page.locator('tbody .d-id a').first().click();
	await page.waitForURL(/\/shipment\//);
	await page.waitForLoadState('networkidle');
	const over = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(over).toBeLessThanOrEqual(0);
	await page.screenshot({ path: 'screens/shipment-390.png' });
});
