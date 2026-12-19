import { expect, test } from '@playwright/test';
import { deliverShipmentForTest } from './helpers';

// A double submit must not take the merchant's money twice. The claim is a conditional
// UPDATE inside the same batch as the journal entry, so exactly one of the pair can win.
test('paying a settlement twice at the same moment pays it once', async ({ page }) => {
	// Self-contained: a merchant needs delivered shipments inside the window before the generator
	// will draft anything, so the spec delivers its own instead of depending on seeded activity.
	await deliverShipmentForTest(page.request, {
		merchantId: 'RHM',
		codAmount: 5000,
		tag: `st-${Date.now().toString(36)}`
	});
	await page.goto('/admin/settlements');
	await page.waitForLoadState('networkidle');
	await page.getByRole('button', { name: 'تسوية جديدة' }).click();
	await page.waitForTimeout(300);
	const merchantId = await page
		.locator('select[name="merchantId"] option')
		.nth(1)
		.getAttribute('value');
	expect(merchantId, 'the create dialog should offer a merchant').toBeTruthy();

	// the seed has merchants whose fees exceed their collections, and the generator refuses those,
	// so try the offered merchants until one produces a payable draft
	const merchantIds = await page
		.locator('select[name="merchantId"] option')
		.evaluateAll((options) =>
			options.map((o) => (o as HTMLOptionElement).value).filter((v) => v !== '')
		);
	let createdBody = '';
	let createdWith = '';
	for (const id of merchantIds) {
		const res = await page.request.post('/admin/settlements?/generate', {
			form: { merchantId: id, days: '7' },
			headers: { 'x-sveltekit-action': 'true' }
		});
		const body = await res.text();
		if (body.includes('"type":"success"')) {
			createdBody = body;
			createdWith = id;
			break;
		}
		createdBody = body;
	}
	expect(
		createdBody,
		`no merchant produced a payable draft: ${createdBody.slice(0, 160)}`
	).toContain('"type":"success"');
	expect(createdWith).not.toBe('');

	await page.goto('/admin/settlements');
	await page.waitForLoadState('networkidle');
	const draftRow = page
		.locator('tr', { has: page.getByRole('button', { name: 'اعتماد' }) })
		.first();
	await expect(draftRow).toBeVisible();
	const settlementId = await draftRow.locator('input[name="id"]').first().inputValue();

	const approved = await page.request.post('/admin/settlements?/approve', {
		form: { id: settlementId },
		headers: { 'x-sveltekit-action': 'true' }
	});
	expect(await approved.text()).toContain('"type":"success"');

	const [a, b] = await Promise.all([
		page.request.post('/admin/settlements?/pay', {
			form: { id: settlementId },
			headers: { 'x-sveltekit-action': 'true' }
		}),
		page.request.post('/admin/settlements?/pay', {
			form: { id: settlementId },
			headers: { 'x-sveltekit-action': 'true' }
		})
	]);
	const bodies = await Promise.all([a.text(), b.text()]);
	const winners = bodies.filter((t) => t.includes('"type":"success"')).length;
	const losers = bodies.filter((t) => t.includes('"type":"failure"')).length;
	expect(winners, 'exactly one of the pair may pay the settlement').toBe(1);
	expect(losers, 'the other one has to lose').toBe(1);
	const lostBody = bodies.find((t) => t.includes('"type":"failure"')) ?? '';
	expect(lostBody).toMatch(/invalid_state|مدفوعة/);
});
