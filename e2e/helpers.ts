import { expect, type Page } from '@playwright/test';

// the lockout is per email, so the suite signs in as a different seeded account each run
export const ADMIN = { email: 'dispatcher@alnour.iq', password: 'Alnour2026!' };

export async function login(page: Page, who = ADMIN) {
	await page.goto('/login');
	await page.fill('input[name="email"]', who.email);
	await page.fill('input[name="password"]', who.password);
	await page.getByRole('button', { name: /^دخول/ }).first().click();
	await page.waitForSelector('#otp-0', { timeout: 20000 });
	const code = (await page.locator('b.ltr').first().innerText()).replace(/\D/g, '');
	expect(code).toHaveLength(6);
	for (let i = 0; i < 6; i++) await page.fill(`#otp-${i}`, code[i]);
	await page.getByRole('button', { name: /تأكيد الدخول/ }).click();
	await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 20000 });
}
