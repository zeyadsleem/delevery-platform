import { expect, test } from '@playwright/test';
import { login } from './helpers';

// the login page is the thing under test here, so this file starts signed out
test.use({ storageState: { cookies: [], origins: [] } });

test('admin signs in through password and code, and reaches the console', async ({ page }) => {
	const errors: string[] = [];
	page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
	page.on('pageerror', (e) => errors.push(String(e)));
	await login(page);
	await expect(page).not.toHaveURL(/\/login/);
	await expect(page.locator('body')).toContainText('شركة النور للتوصيل');
	expect(errors, errors.join('\n')).toEqual([]);
});

test('a wrong password is refused and does not open a session', async ({ page }) => {
	await page.goto('/login');
	await page.fill('input[name="email"]', 'zeyad@alnour.iq');
	await page.fill('input[name="password"]', 'not-the-password');
	await page
		.getByRole('button', { name: /دخول|تسجيل/ })
		.first()
		.click();
	await expect(page.locator('#otp-0')).toHaveCount(0);
	await expect(page).toHaveURL(/\/login/);
});
