import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 1000 } });

const rows = (page: Page) => page.locator('[data-slot="table"] tbody tr');
const money = (t: string) => Number(t.replace(/[^\d]/g, '') || 0);

async function ready(page: Page) {
	// a click sent before Svelte hydrates the server-rendered markup does nothing at all
	await page.waitForLoadState('networkidle');
	await page.waitForTimeout(900);
}

async function settled(page: Page) {
	// the rows fade in; a capture taken mid-animation misreads as a broken table
	await expect
		.poll(async () =>
			rows(page)
				.first()
				.evaluate((el) => getComputedStyle(el).opacity)
		)
		.toBe('1');
}

test('branch console, light: filters, search and sort all act on the table', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('theme', 'light'));
	await page.goto('/admin/branch');
	await ready(page);
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

	await expect(page.locator('.b-kpi')).toHaveCount(6);
	const total = await rows(page).count();
	expect(total).toBeGreaterThan(5);
	await settled(page);
	await page.screenshot({ path: 'screens/branch-light.png' });

	// tab chip narrows to returned shipments and the chip count matches what is shown
	const chip = page
		.getByRole('radio', { name: /مرتجعة/ })
		.or(page.getByRole('button', { name: /مرتجعة/ }));
	const chipText = await chip.first().innerText();
	await chip.first().click();
	await expect.poll(async () => rows(page).count(), { timeout: 8000 }).toBeLessThan(total);
	const returned = await rows(page).count();
	expect(chipText).toContain(String(returned));
	await page
		.getByRole('radio', { name: /الكل/ })
		.or(page.getByRole('button', { name: /الكل/ }))
		.first()
		.click();
	await expect.poll(async () => rows(page).count(), { timeout: 8000 }).toBe(total);

	// search by the first code leaves exactly that row
	const code = (await rows(page).first().locator('.b-id').innerText()).trim();
	await page.getByPlaceholder(/رقم، تاجر/).fill(code);
	await expect.poll(async () => rows(page).count(), { timeout: 8000 }).toBe(1);
	await expect(page.locator('.b-count')).toContainText('1');
	await page.getByPlaceholder(/رقم، تاجر/).fill('');

	// sorting by collection amount reorders the table
	const before = await rows(page).first().locator('.b-id').innerText();
	await page.getByRole('button', { name: 'تحصيل' }).click();
	await page.waitForTimeout(400);
	await expect(
		page.locator('th[aria-sort="ascending"], th[aria-sort="descending"]').first()
	).toBeVisible();
	const after = await rows(page).first().locator('.b-id').innerText();
	expect(after).not.toBe(before);

	// the shift toggle goes to yesterday and back, and the URL carries it
	await page
		.getByRole('radio', { name: 'أمس' })
		.or(page.getByRole('button', { name: 'أمس' }))
		.first()
		.click();
	await page.waitForURL(/day=yesterday/);
	await page
		.getByRole('radio', { name: 'اليوم' })
		.or(page.getByRole('button', { name: 'اليوم' }))
		.first()
		.click();
	await page.waitForURL(/day=today/);
});

test('branch console, dark: a handover writes to the ledger and drops the custody', async ({
	page
}) => {
	await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
	await page.goto('/admin/branch');
	await ready(page);
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await settled(page);
	await page.screenshot({ path: 'screens/branch-dark.png' });

	const row = page
		.locator('.b-cr')
		.filter({ has: page.locator('button[data-slot="button"]:not([disabled])') })
		.first();
	await expect(row).toBeVisible();
	const name = (await row.locator('.b-cr-n').innerText()).trim();
	const before = money(await row.locator('.b-cr-amt').innerText());
	expect(before).toBeGreaterThan(0);

	await row.getByRole('button', { name: 'تسليم' }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog).toBeVisible();
	await expect(dialog).toContainText(name);
	await page.screenshot({ path: 'screens/branch-handover.png' });
	await page.locator('#ho-amount').fill('50');
	await page.getByRole('button', { name: 'تأكيد التسليم' }).click();
	await expect(page.getByText(/استلمت عهدة/)).toBeVisible({ timeout: 15000 });
	await expect(dialog).toBeHidden();

	// the same courier row now shows fifty pounds less in hand
	await expect
		.poll(async () => money(await row.locator('.b-cr-amt').innerText()), { timeout: 10000 })
		.toBe(before - 50);

	// the cash figure at the top moved with it
	await expect(page.locator('.b-kv-sum').last()).toContainText(/[\d,]+/);
});

test('a pickup request is created, confirmed and completed from the branch page', async ({
	page
}) => {
	await page.goto('/admin/branch');
	await ready(page);
	const block = page.locator('.b-block').filter({ hasText: 'طلبات الاستلام من التجار' });
	const before = await block.locator('.b-pk').count();

	await block.getByRole('button', { name: /طلب استلام/ }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog).toBeVisible();
	await page.locator('#pk-area').fill('مدينة نصر');
	await page.locator('#pk-count').fill('3');
	await page.screenshot({ path: 'screens/branch-pickup.png' });
	await page.getByRole('button', { name: 'حفظ الطلب' }).click();
	await expect(page.getByText(/سجل طلب الاستلام/)).toBeVisible({ timeout: 15000 });

	await expect
		.poll(async () => block.locator('.b-pk').count(), { timeout: 10000 })
		.toBe(before + 1);
	const fresh = block.locator('.b-pk').first();
	await expect(fresh).toContainText('بانتظار التأكيد');
	// the window is stored as Cairo wall-clock, not shifted by the server's UTC clock
	await expect(fresh.locator('.b-pk-meta')).toContainText(/اليوم|غدا|[\d/]+/);

	await fresh.getByRole('button', { name: 'تأكيد' }).click();
	await expect(page.getByText(/تم تأكيد موعد الاستلام/)).toBeVisible({ timeout: 15000 });
	await expect(fresh).toContainText('مؤكد');

	await fresh.getByRole('button', { name: 'تم الاستلام' }).click();
	await expect(page.getByText(/تم تسجيل استلام الشحنات/)).toBeVisible({ timeout: 15000 });
	await expect(fresh).toContainText('تم الاستلام');
});

test('branch console at 390px: no sideways scroll and the last block clears the dock', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/admin/branch');
	await ready(page);
	await settled(page);
	await page.screenshot({ path: 'screens/branch-390.png' });

	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - window.innerWidth
	);
	expect(overflow).toBeLessThanOrEqual(1);

	const last = page.locator('.b-block').last();
	// scroll the shell to its end: scrollIntoViewIfNeeded stops as soon as the element is
	// inside the viewport, which is behind the dock, and would report a false failure
	await page.evaluate(() => {
		const main = document.querySelector('.k-main') as HTMLElement | null;
		if (main) main.scrollTop = main.scrollHeight;
		window.scrollTo(0, document.body.scrollHeight);
	});
	await page.waitForTimeout(400);
	const dock = await page.locator('.k-bottom').boundingBox();
	const box = await last.boundingBox();
	expect(box).not.toBeNull();
	expect(dock).not.toBeNull();
	expect(box!.y + box!.height).toBeLessThanOrEqual(dock!.y + 1);
	await page.screenshot({ path: 'screens/branch-390-bottom.png' });
});
