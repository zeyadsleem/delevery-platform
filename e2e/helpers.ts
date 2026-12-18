import { expect, type Page } from '@playwright/test';

// the lockout is per email, so the suite signs in as a different seeded account each run
export const ADMIN = { email: 'dispatcher@alnour.iq', password: 'Alnour2026!' };

export async function login(page: Page, who = ADMIN) {
	await page.goto('/login');
	await page.fill('input[name="email"]', who.email);
	await page.fill('input[name="password"]', who.password);
	await page.getByRole('button', { name: /^دخول/ }).first().click();
	await page.waitForSelector('#otp-0', { timeout: 20000 });
	const html = await page.content();
	const match = /رمز تجريبي[^<]*<[^>]*>\s*(\d{6})\s*</.exec(html);
	expect(match, 'the local development code should be rendered on the code step').not.toBeNull();
	const code = match![1];
	await page.locator('#otp-0').click();
	await page.keyboard.type(code, { delay: 40 });
	await page.getByRole('button', { name: /تأكيد الدخول/ }).click();
	await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 20000 });
}
