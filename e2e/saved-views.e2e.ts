import { expect, test } from '@playwright/test';
import { createShipmentForTest } from './helpers';

/**
 * A saved view is a filter, not a photograph.
 *
 * The thing worth asserting is that it applies its filter to the data as it is when opened, not to
 * the rows that were there when it was saved. So this saves a view while the filter matches nothing,
 * creates a shipment that matches it, and then opens the view: the new shipment has to be there.
 */
test('a saved view applies its filter after the data has moved', async ({ page, request }) => {
	const token = Date.now().toString(36);
	// the fixture writes orderRef as TEST-<tag>, so this is the needle that will match exactly one
	const needle = `TEST-${token}`;

	// 1. a filter that matches nothing yet
	await page.goto(`/admin/shipments?q=${encodeURIComponent(needle)}`);
	await page.waitForLoadState('networkidle');
	await expect(page.locator('tbody tr').filter({ hasNot: page.locator('td.s-empty') })).toHaveCount(0);

	// 2. save it as a view (saved views live collapsed behind one toolbar control)
	const name = `عرض ${token}`;
	await page.locator('.s-saved-btn').click();
	await page.getByLabel('اسم العرض المحفوظ').fill(name);
	await page.getByRole('button', { name: 'حفظ العرض', exact: true }).click();
	const link = page.locator('.s-vlink', { hasText: name }).first();
	await expect(link).toBeVisible({ timeout: 10000 });
	const href = await link.getAttribute('href');
	expect(href, 'the view should store the query string').toContain(encodeURIComponent(needle));

	// 3. the data moves: a shipment matching the filter arrives after the view was saved
	const code = await createShipmentForTest(request, token);

	// 4. opening the view shows the shipment that did not exist when it was saved
	await page.goto(href!);
	await page.waitForLoadState('networkidle');
	await expect(page.locator('tbody tr').filter({ hasNot: page.locator('td.s-empty') })).toHaveCount(1);
	await expect(page.locator('tbody')).toContainText(code);

	// 5. and the filter is still a filter: a shipment that does not match does not appear
	await createShipmentForTest(request, `x${token}x`);
	await page.goto(href!);
	await page.waitForLoadState('networkidle');
	expect(
		await page.locator('tbody tr').filter({ hasNot: page.locator('td.s-empty') }).count(),
		'the view returns its own filter, not everything'
	).toBe(1);
});
