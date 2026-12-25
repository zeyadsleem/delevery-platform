import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 1000 } });

for (const theme of ['light', 'dark'] as const) {
	test(`dispatch console, ${theme}: every control does something`, async ({ page }) => {
		await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
		await page.goto('/admin/dispatch');
		await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
		const rows = page.locator('tbody tr');
		await expect(rows.first()).toBeVisible();
		const total = await rows.count();
		expect(total).toBeGreaterThan(5);
		await page.waitForTimeout(1300);
		await page.screenshot({ path: `screens/console-${theme}.png` });

		// filter chip narrows the table
		await page
			.getByRole('radio', { name: /متأخرة/ })
			.or(page.getByRole('button', { name: /متأخرة/ }))
			.first()
			.click();
		const late = await rows.count();
		expect(late).toBeLessThan(total);
		await page
			.getByRole('radio', { name: /الكل/ })
			.or(page.getByRole('button', { name: /الكل/ }))
			.first()
			.click();
		expect(await rows.count()).toBe(total);

		// text search
		const first = (await rows.first().locator('.d-id').innerText()).trim();
		await page.getByPlaceholder(/رقم، منطقة/).fill(first);
		expect(await rows.count()).toBe(1);
		await page.getByPlaceholder(/رقم، منطقة/).fill('');

		// sort by amount flips order
		const before = await rows.first().locator('.d-id').innerText();
		await page.getByRole('button', { name: 'عند التسليم' }).click();
		await expect(
			page.locator('th[aria-sort="descending"], th[aria-sort="ascending"]').first()
		).toBeVisible();
		const after = await rows.first().locator('.d-id').innerText();
		expect(after).not.toBe(before);

		// palette: Ctrl K opens, a page is chosen with the keyboard and navigated to
		await page.keyboard.press('Control+k');
		await expect(page.getByPlaceholder(/رقم شحنة/)).toBeVisible();
		await page.screenshot({ path: `screens/console-palette-${theme}.png` });
		await page.keyboard.type('الخريطة');
		await page.keyboard.press('Enter');
		await page.waitForURL(/\/admin\/live/);
		// Palette navigation can replace the history entry (view transitions), so
		// goBack does not reliably restore the dispatch DOM in CI. Return with a
		// direct visit and wait for the table before touching the branch select.
		await page.goto('/admin/dispatch');
		await expect(page.locator('tbody tr').first()).toBeVisible();

		// branch select
		const branchSelect = page.getByRole('combobox', { name: 'الفرع' });
		await expect(branchSelect).toBeVisible();
		// A click landing before hydration is swallowed; keep opening (only
		// while collapsed, so a working open is never toggled shut) until the
		// options actually render.
		await expect
			.poll(
				async () => {
					if ((await branchSelect.getAttribute('aria-expanded')) !== 'true') {
						await branchSelect.click().catch(() => {});
					}
					return page.getByRole('option').count();
				},
				{ timeout: 15_000 }
			)
			.toBeGreaterThan(1);
		await page.getByRole('option').nth(1).click();
		await page.waitForURL(/branch=/);

		// theme toggle flips and persists
		await page.getByRole('button', { name: /المظهر/ }).click();
		await expect(page.locator('html')).toHaveAttribute(
			'data-theme',
			theme === 'dark' ? 'light' : 'dark'
		);
	});
}

test('assigning a courier from a row changes the shipment', async ({ page }) => {
	await page.goto('/admin/dispatch');
	await page.waitForLoadState('networkidle');
	const row = page
		.locator('tbody tr')
		.filter({ has: page.getByRole('button', { name: 'تعيين' }) })
		.first();
	const assign = row.getByRole('button', { name: 'تعيين' });
	await expect(assign).toBeVisible();
	const code = (await row.locator('.d-id').innerText()).trim();
	await assign.click();
	await page.getByRole('menuitem', { disabled: false }).first().click();
	await expect(page.getByText('تم تحديث حالة الشحنة')).toBeVisible();
	await expect(page.locator('tbody tr', { hasText: code }).locator('.d-who')).not.toHaveClass(
		/none/
	);
});

test('the theme choice survives a reload', async ({ page }) => {
	await page.addInitScript(() => {
		if (!sessionStorage.getItem('seeded')) {
			localStorage.setItem('theme', 'light');
			sessionStorage.setItem('seeded', '1');
		}
	});
	await page.goto('/admin/dispatch');
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
	await page.waitForLoadState('networkidle');
	await page.getByRole('button', { name: /المظهر/ }).click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await page.reload();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test.describe('phone layout, 390px', () => {
	test.use({ viewport: { width: 390, height: 844 } });
	for (const theme of ['light', 'dark'] as const) {
		test(`dispatch at 390px, ${theme}`, async ({ page }) => {
			await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
			await page.goto('/admin/dispatch');
			await page.waitForLoadState('networkidle');
			await expect(page.locator('tbody tr').first()).toBeVisible();
			await page.waitForTimeout(1300);
			// no sideways scroll, and the rail sits at the bottom
			const overflow = await page.evaluate(
				() => document.documentElement.scrollWidth - document.documentElement.clientWidth
			);
			expect(overflow).toBeLessThanOrEqual(0);
			const rail = await page.locator('nav.k-bottom').first().boundingBox();
			expect(rail!.y).toBeGreaterThan(700);
			await page.screenshot({ path: `screens/console-390-${theme}.png` });
			// interactions at 390: chip, palette, assign menu
			await page
				.getByRole('radio', { name: /متأخرة/ })
				.or(page.getByRole('button', { name: /متأخرة/ }))
				.first()
				.click();
			await page
				.getByRole('radio', { name: /الكل/ })
				.or(page.getByRole('button', { name: /الكل/ }))
				.first()
				.click();
			await page.getByRole('button', { name: 'بحث سريع' }).click();
			await expect(page.getByPlaceholder(/رقم شحنة/)).toBeVisible();
			await page.screenshot({ path: `screens/console-390-palette-${theme}.png` });
			await page.keyboard.press('Escape');
			const assign = page.getByRole('button', { name: 'تعيين' }).first();
			await assign.click();
			await expect(page.getByRole('menuitem').first()).toBeVisible();
			await page.screenshot({ path: `screens/console-390-menu-${theme}.png` });
		});
	}
});
