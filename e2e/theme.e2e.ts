import { expect, test } from '@playwright/test';

test('the dispatch board carries both themes and the toggle is real', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 1000 });
	await page.goto('/admin/dispatch');
	await expect(page.locator('body')).toContainText('التوزيع');

	const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
	expect(await theme()).toBe('light');
	await page.screenshot({ path: 'screens/dispatch-light.png' });

	await page.getByRole('button', { name: /المظهر/ }).click();
	expect(await theme()).toBe('dark');
	expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe('dark');
	await page.screenshot({ path: 'screens/dispatch-dark.png' });

	await page.reload();
	expect(await theme(), 'the choice must survive a reload').toBe('dark');
});
