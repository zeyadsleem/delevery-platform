import { expect, test } from '@playwright/test';
import { login } from './helpers';

test('the dispatch board lists live shipments with status glyph and word', async ({ page }) => {
	await login(page);
	await page.goto('/admin/dispatch');
	const body = page.locator('body');
	await expect(body).toContainText('التوزيع');
	const codes = page.getByText(/BGD-\d{6}/);
	expect(await codes.count(), 'the board should list shipments').toBeGreaterThan(0);
	await expect(body).toContainText(/تسليم|تأخير|إرجاع|مندوب|نقل|انتظار/);
	const first = (await codes.first().innerText()).trim();
	await page.goto(`/shipment/${first}`);
	await expect(page.locator('body')).toContainText(first);
});
