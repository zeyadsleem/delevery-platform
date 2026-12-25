import { expect, type Page } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

// the lockout is per email, so the suite signs in as a different seeded account each run
export const ADMIN = { email: 'dispatcher@wasl.delivery', password: 'Alnour2026!' };

export async function login(page: Page, who = ADMIN) {
	await page.goto('/login');
	// Wait for hydration: a click landing before it turns into a plain POST
	// navigation, and the verify round trip then races the dev server's first
	// compile of the landing route (CI flake: waitForURL timed out on
	// /login?/verify while the same flow passed in setup).
	await page.waitForLoadState('networkidle');
	await page.fill('input[name="email"]', who.email);
	await page.fill('input[name="password"]', who.password);
	await page.getByRole('button', { name: /^دخول/ }).first().click();
	await page.waitForSelector('#otp-0', { timeout: 20000 });
	const html = await page.content();
	const match = /رمز تجريبي[^<]*<[^>]*>\s*(\d{6})\s*</.exec(html);
	expect(match, 'the local development code should be rendered on the code step').not.toBeNull();
	const code = match![1];
	// Fill each box directly instead of typing over the prefilled digits:
	// fast keystrokes can land before focus advances and mangle the code.
	for (let i = 0; i < code.length; i++) {
		await page.locator(`#otp-${i}`).fill(code[i]);
	}
	await expect(page.locator('input[name="code"]')).toHaveValue(code);
	await page.getByRole('button', { name: /تأكيد الدخول/ }).click();
	await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 60000 });
}

/**
 * Creates a shipment through the public API so a test owns its fixture instead of consuming
 * the seeded pool. The key and merchant code are the demo values in src/lib/server/db/seed.ts.
 */
export async function createShipmentForTest(
	request: import('@playwright/test').APIRequestContext,
	tag: string,
	options: { codAmount?: number; merchantId?: string } = {}
): Promise<string> {
	const res = await request.post('/v1/orders', {
		headers: {
			authorization: 'Bearer bgd_live_7f3c9a1e5b2d4c6f8a0e1b3d5f7a9c2e',
			'content-type': 'application/json'
		},
		data: {
			merchantId: options.merchantId ?? 'RHM',
			areaId: 'ar_krd',
			recipientName: `مستلم ${tag}`,
			recipientPhone: '0100 555 0123',
			// a real street in ar_krd (مدينة نصر): the address is checked against the area's list
			recipientAddress: '12 عباس العقاد، مدينة نصر',
			codAmount: options.codAmount ?? 0,
			weightGrams: 500,
			orderRef: `TEST-${tag}`
		}
	});
	if (!res.ok()) throw new Error(`order fixture failed: ${res.status()} ${await res.text()}`);
	const body = (await res.json()) as { code?: string };
	if (!body.code) throw new Error('order fixture returned no code');
	return body.code;
}

/** The local D1 database the dev server writes to, read-only. */
export function openLocalDb(): DatabaseSync {
	const dir = '.cloudflare/state/v3/d1/miniflare-D1DatabaseObject';
	const file = readdirSync(dir).find((f) => f.endsWith('.sqlite'));
	if (!file) throw new Error(`no local D1 database under ${dir}`);
	return new DatabaseSync(join(dir, file), { readOnly: true });
}

export function firstCourier(): { id: string; name: string } {
	const db = openLocalDb();
	const row = db.prepare('SELECT id, name FROM couriers ORDER BY id LIMIT 1').get() as
		| { id: string; name: string }
		| undefined;
	if (!row) throw new Error('no seeded courier');
	return row;
}

/**
 * A shipment this test owns, walked to `delivered` through the same action the UI posts to.
 * Delivery is what credits the courier's custody (the COD cash lands on 1020), and it is also what
 * gives a merchant something to settle - so a spec that needs either starts here instead of
 * spending the seeded pool.
 */
export async function deliverShipmentForTest(
	request: import('@playwright/test').APIRequestContext,
	input: { courierId?: string; merchantId?: string; codAmount?: number; tag?: string }
): Promise<{ code: string; id: string; courierId: string }> {
	const courierId = input.courierId ?? firstCourier().id;
	const tag = input.tag ?? Date.now().toString(36);
	const code = await createShipmentForTest(request, tag, {
		codAmount: input.codAmount ?? 5000,
		merchantId: input.merchantId
	});
	for (const step of [
		{ to: 'picked_up' },
		{ to: 'at_branch' },
		{ to: 'out_for_delivery', courierId },
		{ to: 'delivered' }
	]) {
		const res = await request.post(`/shipment/${code}?/transition`, {
			form: step,
			headers: { 'x-sveltekit-action': 'true' }
		});
		if (!res.ok()) {
			throw new Error(`fixture could not reach ${step.to}: ${res.status()} ${await res.text()}`);
		}
	}
	const db = openLocalDb();
	const id = (db.prepare('SELECT id FROM shipments WHERE code = ?').get(code) as { id: string }).id;
	return { code, id, courierId };
}
