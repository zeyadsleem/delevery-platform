import { expect, test } from '@playwright/test';
import { deliverShipmentForTest, firstCourier } from './helpers';

// Two handovers fired together must not spend the same custody twice: the guard is inside the
// INSERT, so the second one finds the balance already spent and writes nothing.
//
// Self-contained: each test delivers a shipment for the courier first, which is what credits 1020,
// so the pair does not spend seeded custody that nothing puts back. That is what lets the suite run
// twice against one database with no reseed in between.

async function creditCourier(page: import('@playwright/test').Page) {
	const courier = firstCourier();
	await deliverShipmentForTest(page.request, {
		courierId: courier.id,
		codAmount: 5000,
		tag: `ho-${Date.now().toString(36)}`
	});
	await page.goto('/admin/branch');
	await page.waitForLoadState('networkidle');
	const row = page.locator('.b-cr').filter({ hasText: courier.name }).first();
	await expect(row, 'the courier should be on the branch board after a delivery').toBeVisible();
	const held = Number((await row.locator('.b-cr-amt').innerText()).replace(/[^\d]/g, ''));
	expect(held, 'the delivery should have put cash in the courier’s hands').toBeGreaterThan(0);
	return { courier, row, held };
}

test('a courier cannot hand over the same cash twice at the same moment', async ({ page }) => {
	const { courier, row, held } = await creditCourier(page);

	await row.getByRole('button', { name: 'تسليم' }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog).toBeVisible();
	const courierId = await dialog.locator('input[name="courierId"]').inputValue();
	expect(courierId).toBe(courier.id);
	await dialog.getByRole('button', { name: 'إلغاء' }).click();
	await expect(dialog).toBeHidden();

	// strictly more than half, twice: two of these cannot both fit inside the custody
	const part = Math.max(1, Math.ceil(held * 0.6));
	const post = () =>
		page.request.post('/admin/branch?/handover', {
			form: { courierId, amount: String(part) },
			headers: { 'x-sveltekit-action': 'true' }
		});
	const [a, b] = await Promise.all([post(), post()]);
	const bodies = await Promise.all([a.text(), b.text()]);
	const ok = bodies.filter((t) => t.includes('"type":"success"')).length;
	const refused = bodies.filter((t) => t.includes('"type":"failure"')).length;
	expect(ok, `one handover may land: ${bodies.join(' | ').slice(0, 300)}`).toBe(1);
	expect(refused).toBe(1);
	const lost = bodies.find((t) => t.includes('"type":"failure"')) ?? '';
	expect(lost).toMatch(/insufficient_custody|العهدة/);

	await page.reload();
	await page.waitForLoadState('networkidle');
	const rowAfter = page.locator('.b-cr').filter({ hasText: courier.name }).first();
	const after = Number((await rowAfter.locator('.b-cr-amt').innerText()).replace(/[^\d]/g, ''));
	expect(after, 'exactly one handover came out of the custody').toBe(held - part);
});

// the boundary: handing over exactly what is held must be allowed, and must empty it
test('handing over exactly the custody is allowed and empties it', async ({ page }) => {
	const { courier, row, held } = await creditCourier(page);

	await row.getByRole('button', { name: 'تسليم' }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog).toBeVisible();
	const courierId = await dialog.locator('input[name="courierId"]').inputValue();
	await dialog.getByRole('button', { name: 'إلغاء' }).click();

	const res = await page.request.post('/admin/branch?/handover', {
		form: { courierId, amount: String(held) },
		headers: { 'x-sveltekit-action': 'true' }
	});
	expect(await res.text()).toContain('"type":"success"');

	// one pound more is now impossible: the guard is a comparison, not a tolerance
	const over = await page.request.post('/admin/branch?/handover', {
		form: { courierId, amount: '1' },
		headers: { 'x-sveltekit-action': 'true' }
	});
	expect(await over.text()).toContain('"type":"failure"');

	await page.reload();
	await page.waitForLoadState('networkidle');
	const rowAfter = page.locator('.b-cr').filter({ hasText: courier.name }).first();
	const after = Number((await rowAfter.locator('.b-cr-amt').innerText()).replace(/[^\d]/g, ''));
	expect(after, 'the exact handover empties the custody').toBe(0);
});
