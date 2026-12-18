import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1100, height: 900 } });

test('waybill opens from the shipment, carries the QR, and hides its toolbar in print', async ({
	page
}) => {
	await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
	await page.goto('/admin/dispatch');
	await page.waitForLoadState('networkidle');
	const code = (await page.locator('tbody .d-id a').first().innerText()).trim();
	await page.goto(`/shipment/${code}`);
	await page.waitForLoadState('networkidle');
	await page.getByRole('link', { name: 'طباعة بوليصة' }).click();
	await page.waitForURL(/\/waybill$/);
	await expect(page.locator('.w-code')).toHaveText(code);
	await expect(page.locator('.w-qr svg')).toBeVisible();
	await expect(page.locator('.w-cod')).toContainText('ج.م');
	await page.screenshot({ path: 'screens/waybill-screen.png' });
	await page.emulateMedia({ media: 'print' });
	await expect(page.locator('.w-bar')).toBeHidden();
	await page.screenshot({ path: 'screens/waybill-print.png' });
	const pdf = await page.pdf({ format: 'A4' });
	expect(pdf.length).toBeGreaterThan(5000);
});
