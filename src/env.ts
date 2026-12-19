import { defineEnvVars } from '@sveltejs/kit/env';
import { shouldSeedDemoData } from '#lib/domain/bootstrap.ts';

export const variables = defineEnvVars({
	ORIGIN: {
		description: 'The app origin (base URL), e.g. `http://localhost:5173`.'
	},
	BETTER_AUTH_SECRET: {
		description:
			'Secret used to sign tokens. For production use 32 characters generated with high entropy. See [Better Auth installation](https://www.better-auth.com/docs/installation).'
	},
	SEED_DEMO_DATA: {
		description:
			'Set to "true" to load the demo dataset into an empty database. Leave unset in production: the seed creates known accounts with one shared password.',
		schema: (value: string | undefined) => shouldSeedDemoData(value)
	}
});
