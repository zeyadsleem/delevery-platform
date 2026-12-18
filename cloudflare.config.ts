import { defineConfig, bindings } from 'cf/config';

export default defineConfig({
	worker: {
		name: 'delevery-platform',
		compatibilityDate: '2026-12-16',
		env: {
			DB: bindings.d1(),
			ORIGIN: bindings.secret(),
			BETTER_AUTH_SECRET: bindings.secret()
		}
	}
});
