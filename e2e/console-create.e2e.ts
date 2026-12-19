import { expect, test } from '@playwright/test';
import { openLocalDb } from './helpers';

/**
 * The price the form shows is the price the shipment is charged.
 *
 * That is the one place a form and an API can drift apart: the panel quotes from the area's rate
 * card in one request, and the create action quotes again in another. If those two ever compute
 * differently, the operator promises a number the shipment is not charged, and the waybill is what
 * the courier collects against.
 */
test('the fee shown on the create form is the fee the shipment is charged', async ({ page }) => {
	await page.goto('/admin/shipments/new');
	await page.waitForLoadState('networkidle');

	const merchant = page.locator('select[name="merchantId"]');
	await merchant.selectOption({ index: 1 });
	const area = page.locator('select[name="areaId"]');
	await area.selectOption({ index: 1 });

	await page.locator('input[name="recipientName"]').fill('مستلم اختبار السعر');
	await page.locator('input[name="recipientPhone"]').fill('0100 555 0199');
	await page.locator('input[name="recipientAddress"]').fill('7 شارع مصدق، الدقي');
	// the visible field, not the hidden one the quote form posts through
	const cod = page.locator('.n-f input[name="codAmount"]');
	const weight = page.locator('.n-f input[name="weightKg"]');
	await cod.fill('4000');
	await weight.fill('1');
	await weight.blur();

	// the panel quotes through its own action; wait for the total rather than a fixed sleep
	const total = page.locator('.n-total dd');
	await expect(total).toBeVisible({ timeout: 10000 });
	await expect(total).not.toHaveText('—');
	const shown = Number((await total.innerText()).replace(/[^\d]/g, ''));
	expect(shown, 'the panel should quote a real fee before saving').toBeGreaterThan(0);

	await page.getByRole('button', { name: /حفظ وطباعة البوليصة/ }).click();
	await page.waitForURL(/\/shipment\/[^/]+\/waybill/, { timeout: 15000 });
	const code = /\/shipment\/([^/]+)\/waybill/.exec(page.url())?.[1] ?? '';
	expect(code, 'creating should land on the waybill for the new shipment').not.toBe('');

	const db = openLocalDb();
	const row = db
		.prepare('SELECT total_fee, delivery_fee, cod_fee FROM shipments WHERE code = ?')
		.get(code) as { total_fee: number; delivery_fee: number; cod_fee: number } | undefined;
	expect(row, `the shipment ${code} should exist`).toBeTruthy();
	expect(
		Number(row?.total_fee),
		`the form showed ${shown} and the shipment was charged ${row?.total_fee}`
	).toBe(shown);
});
