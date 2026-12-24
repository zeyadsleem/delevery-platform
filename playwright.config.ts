import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 5173);

export default defineConfig({
	webServer: {
		command: `pnpm dev --port ${port} --bypass-lock`,
		url: `http://localhost:${port}/login`,
		reuseExistingServer: false,
		timeout: 120_000
	},
	use: { baseURL: `http://localhost:${port}`, channel: 'chrome', trace: 'retain-on-failure' },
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
