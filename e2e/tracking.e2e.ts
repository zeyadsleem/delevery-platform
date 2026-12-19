import { expect, test } from '@playwright/test';

// Public tracking: no account, no session. The suite's storage state is irrelevant here,
// which is the point — a recipient opens these pages from an SMS link.
const KNOWN_CODE = 'EG-000110';

test.describe('public tracking', () => {
	test('the entry page explains the lookup and rejects an unknown code', async ({ page }) => {
		await page.goto('/track');
		await expect(page.getByRole('heading', { name: 'أين شحنتي؟' })).toBeVisible();
		await expect(page.getByLabel('رمز المتابعة أو رمز الشحنة')).toBeVisible();

		await page.getByLabel('رمز المتابعة أو رمز الشحنة').fill('ZZZZZ-ZZZZZ');
		await page.getByRole('button', { name: 'تتبع الشحنة' }).click();

		await expect(page.getByRole('alert')).toContainText('لم نعثر على شحنة');
		await expect(page).toHaveURL(/\/track\?q=ZZZZZ-ZZZZZ/);
	});

	test('a known code lands on its tracking page with status and next step', async ({ page }) => {
		await page.goto(`/track?q=${KNOWN_CODE}`);

		await expect(page).toHaveURL(/\/t\/[A-Z0-9]+-[A-Z0-9]+$/);
		await expect(page.getByRole('heading', { name: 'رحلة الشحنة' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'بيانات الشحنة' })).toBeVisible();
		await expect(page.locator('.ptk-st')).not.toBeEmpty();
		await expect(page.locator('.ptk-next')).not.toBeEmpty();
		await expect(page.locator('.ptk-tl li').first()).toBeVisible();
	});

	test('the page shows status only: no courier name and no full address', async ({ page }) => {
		await page.goto(`/track?q=${KNOWN_CODE}`);
		await expect(page.getByText('تعرض هذه الصفحة حالة الشحنة ومراحلها فقط')).toBeVisible();

		// the privacy promise is structural: the page has no field that could carry them
		await expect(page.getByText('المندوب', { exact: true })).toHaveCount(0);
		await expect(page.getByText('العنوان', { exact: true })).toHaveCount(0);
	});

	test('an unknown token says so and offers the way back', async ({ page }) => {
		await page.goto('/t/AAAAA-AAAAA');
		await expect(page.getByRole('heading', { name: 'لم نعثر على الشحنة' })).toBeVisible();
		await page.getByRole('link', { name: 'متابعة شحنة أخرى' }).click();
		await expect(page).toHaveURL(/\/track$/);
	});
});

test('the delivered copy never claims the recipient paid', async ({ page }) => {
	await page.goto(`/track?q=${KNOWN_CODE}`);
	await expect(page.locator('.ptk-tl')).toBeVisible();
	// the amount due is not proof of payment, so no wording may say the cash was collected
	await expect(page.locator('body')).not.toContainText('دفعت');
	await expect(page.locator('body')).not.toContainText('استلام المبلغ');
});

for (const theme of ['light', 'dark'] as const) {
	test(`public tracking capture, ${theme}`, async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
		await page.goto(`/track?q=${KNOWN_CODE}`);
		await page.waitForLoadState('networkidle');
		await page.waitForTimeout(700);
		await page.screenshot({ path: `screens/track-${theme}.png`, fullPage: true });
	});
}

test('public tracking capture, 390px', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto(`/track?q=${KNOWN_CODE}`);
	await page.waitForLoadState('networkidle');
	await page.waitForTimeout(700);
	await page.screenshot({ path: 'screens/track-390.png', fullPage: true });
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - window.innerWidth
	);
	expect(overflow).toBeLessThanOrEqual(1);
});
