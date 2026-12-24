import { expect, request, test, type Page } from '@playwright/test';
import { createShipmentForTest, login, openLocalDb } from './helpers.ts';

const AHMED = { email: 'ahmed@wasl.delivery', password: 'Alnour2026!' };

// the courier signs in as himself, not with the suite's dispatcher session
test.use({ storageState: { cookies: [], origins: [] } });

/** A shipment this test owns, assigned to Ahmed and out for delivery. */
async function assignedToAhmed(_page: Page, tag: string, codAmount: number): Promise<string> {
	// transitions need a staff session; the courier context itself starts signed out
	const staff = await request.newContext({
		baseURL: `http://localhost:${process.env.E2E_PORT ?? 5173}`,
		storageState: 'e2e/.auth/user.json'
	});
	try {
		const code = await createShipmentForTest(staff, tag, { codAmount });
		for (const step of [
			{ to: 'picked_up' },
			{ to: 'at_branch' },
			{ to: 'out_for_delivery', courierId: 'cr_ahmed' }
		]) {
			const res = await staff.post(`/shipment/${code}?/transition`, {
				form: step,
				headers: { 'x-sveltekit-action': 'true' }
			});
			const payload = (await res.json().catch(() => null)) as { type?: string } | null;
			if (!res.ok() || payload?.type !== 'success')
				throw new Error(`fixture could not reach ${step.to}: ${res.status()} ${payload?.type}`);
		}
		return code;
	} finally {
		await staff.dispose();
	}
}

function statusOf(code: string): string {
	const db = openLocalDb();
	const row = db.prepare('SELECT status FROM shipments WHERE code = ?').get(code) as
		| { status: string }
		| undefined;
	db.close();
	return row?.status ?? 'missing';
}

async function openCourier(page: Page, width: number) {
	await page.setViewportSize({ width, height: 844 });
	await login(page, AHMED);
	await page.goto('/courier');
	await expect(
		page.getByText('أقدم مهمة مسندة إليك').or(page.getByText('المهام المسندة'))
	).toBeVisible();
	// no horizontal clipping at phone widths
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
}

test('courier: login, today list, COD confirmation, delivery', async ({ page }) => {
	const tag = `courier-${Date.now().toString(36)}`;
	const cod = 2750;
	const code = await assignedToAhmed(page, tag, cod);

	await openCourier(page, 390);
	await page.screenshot({ path: 'screens/courier-390.png' });

	// pick this test's shipment out of the assigned list
	const pick = page.getByRole('button', { name: `اختيار الشحنة ${code}` });
	if (await pick.count()) {
		// A click before hydration is lost and the oldest task stays current, so
		// retry until the selection actually lands instead of delivering the
		// wrong shipment and blaming the server.
		await expect(async () => {
			await pick.first().click();
			await expect(page.getByText('الشحنة المختارة')).toBeVisible({ timeout: 1_000 });
		}).toPass({ timeout: 15_000 });
	}
	await expect(page.getByText(code).first()).toBeVisible();

	await page.getByRole('button', { name: /تم التسليم/ }).click();
	const collected = page.locator('input[name="collectedAmount"]');
	await expect(collected).toHaveValue(String(cod));

	// a partial collection is refused before anything moves
	await collected.fill(String(cod - 250));
	await page.getByRole('button', { name: /تأكيد التسليم والتحصيل/ }).click();
	await expect(page.getByText(/التحصيل الجزئي غير مسجل/)).toBeVisible();
	expect(statusOf(code)).toBe('out_for_delivery');

	await collected.fill(String(cod));
	await page.getByRole('button', { name: /تأكيد التسليم والتحصيل/ }).click();
	await expect(page.getByText(new RegExp(`تسليم الشحنة ${code}`))).toBeVisible();
	expect(statusOf(code)).toBe('delivered');

	// wallet shows the cash now in custody and the recent delivery
	await page.goto('/courier?view=wallet');
	await expect(page.getByText(code).first()).toBeVisible();
});

test('courier: offline delivery queues on device, then replays on reconnect', async ({
	page,
	context
}) => {
	const tag = `courier-off-${Date.now().toString(36)}`;
	const code = await assignedToAhmed(page, tag, 1500);

	await openCourier(page, 360);
	const pick = page.getByRole('button', { name: `اختيار الشحنة ${code}` });
	if (await pick.count()) {
		// A click before hydration is lost and the oldest task stays current, so
		// retry until the selection actually lands instead of delivering the
		// wrong shipment and blaming the server.
		await expect(async () => {
			await pick.first().click();
			await expect(page.getByText('الشحنة المختارة')).toBeVisible({ timeout: 1_000 });
		}).toPass({ timeout: 15_000 });
	}
	await expect(page.getByText(code).first()).toBeVisible();

	await context.setOffline(true);
	await page.getByRole('button', { name: /تم التسليم/ }).click();
	await page.getByRole('button', { name: /تأكيد التسليم والتحصيل/ }).click();
	await expect(page.getByTestId('courier-queue')).toBeVisible();
	await expect(page.getByText(/لم تسجل بعد/)).toBeVisible();
	// the server has not seen it: still out for delivery
	expect(statusOf(code)).toBe('out_for_delivery');

	await context.setOffline(false);
	await expect
		.poll(() => statusOf(code), { timeout: 20_000, message: 'queued delivery should replay' })
		.toBe('delivered');
	await expect(page.getByTestId('courier-queue')).toHaveCount(0);
});
