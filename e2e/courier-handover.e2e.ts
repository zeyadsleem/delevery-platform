import { expect, test } from '@playwright/test';

// Two handovers fired together must not spend the same custody twice: the guard is inside the
// INSERT, so the second one finds the balance already spent and writes nothing.
//
// NOT YET RUNNING: it spends the seeded custody and nothing puts custody back, so a second run
// finds no courier with cash. It needs a self-contained fixture (deliver a shipment for the courier
// first, which is what credits 1020) before it can be un-skipped.
//
// Verified live at 1d2604b by un-skipping it for one run against a freshened database: two
// concurrent handovers of 60% of the custody produced one success and one 422
// «المبلغ أكبر من العهدة الحالية (2660 ج.م)», with the custody reduced by exactly one handover.
test.fixme('a courier cannot hand over the same cash twice at the same moment', async ({
	page
}) => {
	await page.goto('/admin/branch');
	await page.waitForLoadState('networkidle');

	const row = page
		.locator('.b-cr')
		.filter({ has: page.locator('button.b-btn:not([disabled])') })
		.first();
	await expect(row).toBeVisible();
	const name = (await row.locator('.b-cr-n').innerText()).trim();
	const amount = await row.locator('.b-cr-amt').innerText();
	const held = Number(amount.replace(/[^\d]/g, ''));
	expect(held, 'the courier should be holding something').toBeGreaterThan(0);

	await row.getByRole('button', { name: 'تسليم' }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog).toBeVisible();
	const courierId = await dialog.locator('input[name="courierId"]').inputValue();
	expect(courierId).not.toBe('');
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
	console.log('LOSER BODY', lost);
	expect(lost).toMatch(/insufficient_custody|العهدة/);

	await page.reload();
	await page.waitForLoadState('networkidle');
	const rowAfter = page.locator('.b-cr').filter({ hasText: name }).first();
	const after = Number((await rowAfter.locator('.b-cr-amt').innerText()).replace(/[^\d]/g, ''));
	expect(after, 'exactly one handover came out of the custody').toBe(held - part);
});

// the boundary: handing over exactly what is held must be allowed, and must empty it
test.fixme('handing over exactly the custody is allowed and empties it', async ({ page }) => {
	await page.goto('/admin/branch');
	await page.waitForLoadState('networkidle');
	const row = page
		.locator('.b-cr')
		.filter({ has: page.locator('button.b-btn:not([disabled])') })
		.first();
	await expect(row).toBeVisible();
	const held = Number((await row.locator('.b-cr-amt').innerText()).replace(/[^\d]/g, ''));
	expect(held).toBeGreaterThan(0);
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
});
