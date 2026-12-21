import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 1000 } });

const routes = [
	'/admin',
	'/admin/dispatch',
	'/admin/live',
	'/admin/branch',
	'/admin/linehaul',
	'/admin/money',
	'/admin/reports',
	'/admin/settlements',
	'/admin/tariffs',
	'/admin/notifications',
	'/admin/webhooks',
	'/admin/api-keys',
	'/admin/audit',
	'/admin/search'
];

for (const r of routes) {
	test(`route ${r} renders in the console shell without overflow or errors`, async ({ page }) => {
		const errors: string[] = [];
		page.on('pageerror', (e) => errors.push(e.message));
		await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
		const res = await page.goto(r);
		expect(res?.status()).toBeLessThan(400);
		await page.waitForLoadState('networkidle');
		await expect(page.locator('.k-main')).toBeVisible();
		const over = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(over).toBeLessThanOrEqual(0);
		await page.screenshot({ path: `screens/route${r.replaceAll('/', '-')}.png` });
		expect(errors).toEqual([]);
	});
}
