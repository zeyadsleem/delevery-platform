import { test as setup } from '@playwright/test';
import { login } from './helpers';

// One sign-in for the whole run: the login form is the thing under test in auth.e2e.ts,
// every other spec just needs a signed-in browser.
setup('sign in once and save the session', async ({ page }) => {
	// Warm the server first. On a cold start the very first request compiles the routes and
	// bootstraps the database (schema plus demo seed), which can take longer than the 30 second
	// OTP lifetime: the code then expires before the verify step and the sign-in never lands.
	// Paying that cost here keeps it out of the code window. This is setup only; auth.e2e.ts
	// still exercises the real flow from scratch.
	await page.goto('/login');
	await page.waitForLoadState('networkidle');
	await page.waitForTimeout(500);

	await login(page);
	await page.context().storageState({ path: 'e2e/.auth/user.json' });
});
