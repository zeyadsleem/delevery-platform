import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	webServer: {
		command: 'pnpm dev --port 5173 --bypass-lock',
		url: 'http://localhost:5173/login',
		reuseExistingServer: false,
		timeout: 120_000
	},
	use: { baseURL: 'http://localhost:5173', channel: 'chrome', trace: 'retain-on-failure' },
	projects: [
		{ name: 'setup', testMatch: /auth\.setup\.ts/ },
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'], channel: 'chrome', storageState: 'e2e/.auth/user.json' },
			dependencies: ['setup']
		}
	],
	testMatch: '**/*.e2e.{ts,js}',
	workers: 1,
	// GitHub reporter turns failures into check annotations (visible
	// without downloading logs/artifacts); list keeps local output.
	reporter: process.env.CI ? [['github'], ['list']] : [['list']]
});
