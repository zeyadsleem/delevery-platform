import { expect, test } from '@playwright/test';
import { login } from './helpers';

test.use({ viewport: { width: 1440, height: 1000 }, storageState: { cookies: [], origins: [] } });

test('merchant portal opens in the console look and its tabs navigate', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
	await login(page, { email: 'rahma@alnour.iq', password: 'Alnour2026!' });
	await page.goto('/merchant');
	await page.waitForLoadState('networkidle');
	await page.screenshot({ path: 'screens/merchant-dark.png' });
	await page.getByRole('link', { name: 'المحفظة' }).click();
	await page.waitForURL(/tab=wallet/);
	await page.screenshot({ path: 'screens/merchant-wallet-dark.png' });
});
