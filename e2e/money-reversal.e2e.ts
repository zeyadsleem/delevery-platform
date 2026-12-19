import { expect, test } from '@playwright/test';
import { deliverShipmentForTest, openLocalDb } from './helpers';

/**
 * Reversing a posted entry from the money screen.
 *
 * The fixture is a delivery this test makes itself, so the entry it reverses is its own and the
 * suite can run twice against one database. What is asserted is the whole claim the screen makes:
 * the button exists on an ordinary entry, the confirm dialog demands a reason, the success banner
 * names the new entry number that actually landed in the ledger, the original then says it was
 * reversed and offers no second reversal, and the reversal entry itself cannot be reversed -
 * neither by a button (there is none) nor by posting the action directly.
 */
test('an entry can be reversed once from the money screen, and a reversal cannot', async ({
	page
}) => {
	const { id: shipmentId } = await deliverShipmentForTest(page.request, {
		codAmount: 3000,
		tag: `rev-${Date.now().toString(36)}`
	});
	const db = openLocalDb();
	const original = db
		.prepare(
			"SELECT id, entry_no FROM journal_entries WHERE ref_type = 'shipment_delivery' AND ref_id = ?"
		)
		.get(shipmentId) as { id: string; entry_no: string } | undefined;
	expect(original, 'the delivery should have posted a journal entry').toBeTruthy();

	await page.goto(`/admin/money?range=today&entry=${encodeURIComponent(original!.id)}`);
	await page.waitForLoadState('networkidle');
	const reverseButton = page.getByRole('button', { name: 'عكس القيد', exact: true });
	await expect(reverseButton).toBeVisible();
	await reverseButton.click();

	const dialog = page.getByRole('dialog', { name: 'عكس القيد' });
	await expect(dialog).toBeVisible();
	await expect(dialog).toContainText(original!.entry_no);
	await dialog.locator('input[name="reason"]').fill('رحل في اختبار العكس');
	await dialog.getByRole('button', { name: 'تأكيد عكس القيد' }).click();
	await expect(dialog).toBeHidden({ timeout: 15000 });

	// the banner names the entry that landed, and the ledger agrees with the name
	const banner = page.locator('.banner.ok[role="status"]');
	await expect(banner).toContainText(`عكس القيد ${original!.entry_no} بالقيد العكسي JE-`);
	const reversalNo = /بالقيد العكسي (JE-\d+)/.exec(await banner.innerText())?.[1] ?? '';
	expect(reversalNo, 'the banner should name the reversal entry').not.toBe('');

	const reversal = db
		.prepare('SELECT id, reverses_entry_id FROM journal_entries WHERE entry_no = ?')
		.get(reversalNo) as { id: string; reverses_entry_id: string } | undefined;
	expect(reversal?.reverses_entry_id).toBe(original!.id);
	const sums = db
		.prepare(
			`SELECT
				(SELECT COALESCE(SUM(debit), 0) FROM journal_lines WHERE entry_id = ?) AS original_debit,
				(SELECT COALESCE(SUM(credit), 0) FROM journal_lines WHERE entry_id = ?) AS reversal_credit`
		)
		.get(original!.id, reversal!.id) as { original_debit: number; reversal_credit: number };
	expect(sums.reversal_credit).toBe(sums.original_debit);
	expect(sums.original_debit).toBeGreaterThan(0);
	const audit = db
		.prepare("SELECT title, note FROM audit_events WHERE category = 'money' AND title LIKE ?")
		.get(`%${reversalNo}%`) as { title: string; note: string } | undefined;
	expect(audit?.title).toContain(original!.entry_no);
	expect(audit?.note).toBe('رحل في اختبار العكس');

	// the original now says it was reversed, by which entry, and offers no second reversal
	await expect(page.getByRole('button', { name: 'عكس القيد', exact: true })).toHaveCount(0);
	await expect(page.locator('body')).toContainText(`عكس هذا القيد بالقيد`);

	// the reversal entry itself: no button, and the screen says why
	await page.goto(`/admin/money?range=today&entry=${encodeURIComponent(reversal!.id)}`);
	await page.waitForLoadState('networkidle');
	await expect(page.getByRole('button', { name: 'عكس القيد', exact: true })).toHaveCount(0);
	await expect(page.locator('body')).toContainText('هذا قيد عكسي');
	await expect(page.locator('body')).toContainText('لا يمكن عكسه');

	// and posting the action directly is refused visibly, for both entries
	for (const [entryId, code] of [
		[reversal!.id, 'reversal_of_reversal'],
		[original!.id, 'already_reversed']
	] as const) {
		const res = await page.request.post('/admin/money?/reverse', {
			form: { entryId, reason: 'محاولة ثانية' },
			headers: { 'x-sveltekit-action': 'true' }
		});
		const body = await res.text();
		expect(body, `reversing ${entryId} should be refused`).toContain('"type":"failure"');
		expect(body).toContain(code);
	}
	const reversals = db
		.prepare('SELECT count(*) AS n FROM journal_entries WHERE reverses_entry_id = ?')
		.get(original!.id) as { n: number };
	expect(reversals.n).toBe(1);
});
