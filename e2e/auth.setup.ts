import { test as setup } from '@playwright/test';
import { login } from './helpers';

// One sign-in for the whole run: the login form is the thing under test in auth.e2e.ts,
// every other spec just needs a signed-in browser.
setup('sign in once and save the session', async ({ page }) => {
	await login(page);
	await page.context().storageState({ path: 'e2e/.auth/user.json' });
});
