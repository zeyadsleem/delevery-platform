import { expect, test, type Page } from '@playwright/test';
import { openLocalDb } from './helpers';

/**
 * The address is bound to the pricing area: the fee comes from the area's card, so an
 * address outside that area must not register silently at that area's price. A miss is
 * refused until the operator adds the street to the area or writes why the address is
 * accepted as-is — and that reason is stored and printed on the waybill.
 */
async function fillCreate(page: Page, address: string) {
	await page.goto('/admin/shipments/new');
	await page.waitForLoadState('networkidle');
	await page.locator('select[name="merchantId"]').selectOption({ index: 1 });
	// الدقي: base fee 45, COD fee 10%
	await page.locator('select[name="areaId"]').selectOption('ar_mns');
	await page.locator('input[name="recipientName"]').fill('مستلم اختبار العنوان');
	await page.locator('input[name="recipientPhone"]').fill('0100 555 0199');
	const addr = page.locator('input[name="recipientAddress"]');
	await addr.fill(address);
	await addr.blur();
}

test('a Maadi address priced as Dokki is blocked, then accepted only with a recorded reason', async ({
	page
}) => {
	await fillCreate(page, 'شارع 9، المعادي');

	// the verdict is visible before the save is attempted
	await expect(page.getByRole('alert').filter({ hasText: 'قائمة الدقي' })).toBeVisible({
		timeout: 10000
	});

	await page.getByRole('button', { name: /حفظ وطباعة البوليصة/ }).click();
	// refused: still on the create screen, with the reason field offered
	await expect(page).toHaveURL(/\/admin\/shipments\/new/);
	const override = page.locator('input[name="addressOverride"]');
	await expect(override).toBeVisible({ timeout: 10000 });

	await override.fill('العميل أكد العنوان والمنطقة المتفق عليها مع التاجر');
	await page.getByRole('button', { name: /حفظ وطباعة البوليصة/ }).click();
	await page.waitForURL(/\/shipment\/[^/]+\/waybill/, { timeout: 15000 });
	const code = /\/shipment\/([^/]+)\/waybill/.exec(page.url())?.[1] ?? '';
	expect(code).not.toBe('');

	// the waybill says the address was accepted outside the area's list, and why
	await expect(page.getByText(/قُبل العنوان خارج قائمة الدقي/)).toBeVisible();

	const db = openLocalDb();
	const row = db
		.prepare(
			'SELECT area_id, total_fee, address_override, address_override_by FROM shipments WHERE code = ?'
		)
		.get(code) as
		| { area_id: string; total_fee: number; address_override: string; address_override_by: string }
		| undefined;
	expect(row?.area_id).toBe('ar_mns');
	expect(row?.address_override).toContain('العميل أكد العنوان');
	expect(row?.address_override_by).not.toBe('');
});

test('an address inside the chosen area registers at that area\u2019s fee with no override', async ({
	page
}) => {
	await fillCreate(page, '12 شارع مصدق، الدقي');
	await expect(page.getByText(/العنوان داخل قائمة الدقي/)).toBeVisible({ timeout: 10000 });

	await page.locator('.n-f input[name="codAmount"]').fill('4000');
	await page.locator('.n-f input[name="weightKg"]').fill('1');
	await page.getByRole('button', { name: /حفظ وطباعة البوليصة/ }).click();
	await page.waitForURL(/\/shipment\/[^/]+\/waybill/, { timeout: 15000 });
	const code = /\/shipment\/([^/]+)\/waybill/.exec(page.url())?.[1] ?? '';
	expect(code).not.toBe('');

	const db = openLocalDb();
	const row = db
		.prepare(
			'SELECT area_id, delivery_fee, cod_fee, total_fee, address_override FROM shipments WHERE code = ?'
		)
		.get(code) as
		| {
				area_id: string;
				delivery_fee: number;
				cod_fee: number;
				total_fee: number;
				address_override: string;
		  }
		| undefined;
	// Dokki's card: 45 base + 10% of 4,000 COD = 85, and no override was needed or recorded
	expect(row).toMatchObject({
		area_id: 'ar_mns',
		delivery_fee: 45,
		cod_fee: 40,
		total_fee: 85,
		address_override: ''
	});
});
