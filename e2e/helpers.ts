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
	await page.keyboard.type(code, { delay: 0 });
	await page.getByRole('button', { name: /تأكيد الدخول/ }).click();
	await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 20000 });
}

/**
 * Creates a shipment through the public API so a test owns its fixture instead of consuming
 * the seeded pool. The key and merchant code are the demo values in src/lib/server/db/seed.ts.
 */
export async function createShipmentForTest(
	request: import('@playwright/test').APIRequestContext,
	tag: string
): Promise<string> {
	const res = await request.post('/v1/orders', {
		headers: {
			authorization: 'Bearer bgd_live_7f3c9a1e5b2d4c6f8a0e1b3d5f7a9c2e',
			'content-type': 'application/json'
		},
		data: {
			merchantId: 'RHM',
			areaId: 'ar_krd',
			recipientName: `مستلم ${tag}`,
			recipientPhone: '0100 555 0123',
			recipientAddress: 'شارع الاختبار 12، مدينة نصر',
			codAmount: 0,
			weightGrams: 500,
			orderRef: `TEST-${tag}`
		}
	});
	if (!res.ok()) throw new Error(`order fixture failed: ${res.status()} ${await res.text()}`);
	const body = (await res.json()) as { code?: string };
	if (!body.code) throw new Error('order fixture returned no code');
	return body.code;
}
