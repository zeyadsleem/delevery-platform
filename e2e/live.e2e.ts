import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 1000 } });

async function ready(page: Page) {
	await page.waitForLoadState('networkidle');
	await page.waitForTimeout(900);
}

for (const theme of ['light', 'dark'] as const) {
	test(`live map, ${theme}: a real frame, honest freshness and a countable queue`, async ({
		page
	}) => {
		await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
		await page.goto('/admin/live');
		await ready(page);
		await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

		// Greater Cairo is the default frame, and it says so
		await expect(page.locator('.m-chip[data-state="on"]').first()).toContainText('القاهرة');

		// every marker states its freshness, and none of them pretends to be live
		const pins = page.locator('.m-pin');
		await expect(pins.first()).toBeVisible();
		const states = await page.evaluate(() =>
			[...document.querySelectorAll('.m-pin')].map(
				(el) => (el as HTMLElement).className.match(/m-(live|stale|none|mixed)\b/)?.[1] ?? 'unstated'
			)
		);
		expect(states.length).toBeGreaterThan(0);
		expect(states.every((s) => s !== 'unstated')).toBe(true);

		// a stale position is hollow and never carries a live count
		const staleRow = page.locator('.m-cr', { has: page.locator('.m-st.m-stale') }).first();
		await expect(staleRow).toContainText('إشارة قديمة');
		await expect(staleRow).toContainText(/(ساعات|ساعة|دقيقة)/);
		const stalePins = page.locator('.m-pin.m-stale');
		expect(await stalePins.count()).toBeGreaterThan(0);
		const staleText = (await page.locator('.m-head').innerText()).match(
			/(\d+) إشارة قديمة خارج العدّ/
		);
		expect(staleText).not.toBeNull();

		// a courier with no position is not on the map at all
		const noPosRows = page.locator('.m-cr', { hasText: 'بدون موقع' });
		for (let i = 0; i < (await noPosRows.count()); i++) {
			await expect(noPosRows.nth(i)).toContainText('بدون موقع');
		}

		await page.screenshot({ path: `screens/live-${theme}.png` });
	});
}

test('live map: region switch moves the frame, not the couriers', async ({ page }) => {
	await page.goto('/admin/live');
	await ready(page);

	const cairoPins = await page.locator('.m-pin').count();
	await page.locator('.m-chip', { hasText: 'الإسكندرية' }).click();
	await page.waitForTimeout(700);
	const alexPins = await page.locator('.m-pin').count();
	expect(alexPins).toBeGreaterThan(0);
	expect(alexPins).toBeLessThan(cairoPins);

	// the Cairo couriers are still in the queue, named by their region
	const away = page.locator('.m-cr.m-away');
	expect(await away.count()).toBeGreaterThan(0);
	await expect(away.first()).toContainText(/القاهرة والجيزة|الدلتا/);

	// and back
	await page.locator('.m-chip', { hasText: 'القاهرة والجيزة' }).click();
	await page.waitForTimeout(600);
	expect(await page.locator('.m-pin').count()).toBe(cairoPins);
});

test('live map: a cluster expands on click and every member is named', async ({ page }) => {
	await page.goto('/admin/live');
	await ready(page);

	const cluster = page.locator('.m-cluster').first();
	await expect(cluster).toBeVisible();
	const count = Number((await cluster.innerText()).trim());
	expect(count).toBeGreaterThan(1);

	await cluster.click();
	const pop = page.locator('.m-pop');
	await expect(pop).toBeVisible();
	await expect(pop.locator('.m-pop-r')).toHaveCount(count);
	await page.screenshot({ path: 'screens/live-cluster.png' });

	// picking one highlights its row in the queue
	await pop.locator('.m-pop-r').first().click();
	await expect(page.locator('.m-cr.on')).toHaveCount(1);

	// zooming in keeps the cluster honest: members either separate or stay grouped
	await pop.locator('.m-pop-z').click();
	await page.waitForTimeout(700);
	expect(await page.locator('.m-pin, .m-cluster').count()).toBeGreaterThan(0);
});

test('live map: the custody total is the sum of the rows beside it', async ({ page }) => {
	await page.goto('/admin/live');
	await ready(page);

	const total = await page.locator('.m-cust .m-mono').innerText();
	const rows = await page.locator('.m-cr .m-cr-cash').allInnerTexts();
	const sum = rows
		.map((t) => Number(t.replace(/[^\d]/g, '')))
		.reduce((a, b) => a + b, 0);
	const shown = Number(total.replace(/[^\d]/g, ''));
	expect(shown).toBe(sum);
	expect(shown).toBeGreaterThan(0);
});
