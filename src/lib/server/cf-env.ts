/**
 * Runtime environment access.
 *
 * SvelteKit 3 + adapter-cloudflare 10 no longer populate `event.platform`;
 * bindings come from the `cloudflare:workers` module. Only hooks.server.ts
 * imports that module (the adapter stubs it in `vite dev`, workerd provides
 * it in production) and registers the bindings here, so route/lib modules —
 * which Alchemy's route analysis loads in plain Node, where the
 * `cloudflare:` URL scheme is unsupported — and tests can read env without
 * statically importing a Workers-only module.
 *
 * Call `getEnv()` lazily, inside functions/handlers, never at module scope:
 * registration happens when hooks.server.ts is evaluated, before any request
 * is handled.
 */
export interface CfEnv {
	DB: D1Database;
	ORIGIN?: string;
	BETTER_AUTH_SECRET?: string;
	WEBHOOK_DISPATCH_TOKEN?: string;
	SEED_DEMO_DATA?: string;
}

const globalRef = globalThis as typeof globalThis & { __delevery_env?: CfEnv };

export function registerEnv(env: CfEnv | undefined | null) {
	if (env && Object.keys(env).length) globalRef.__delevery_env = env;
}

export function getEnv(): CfEnv {
	const fromProcess: CfEnv =
		typeof process !== 'undefined' && process.env ? (process.env as unknown as CfEnv) : ({} as CfEnv);
	// Worker bindings/secrets win over process.env; empty strings don't.
	const merged: CfEnv = { ...fromProcess };
	for (const [key, value] of Object.entries(globalRef.__delevery_env ?? {})) {
		if (value !== undefined && value !== '') {
			(merged as unknown as Record<string, unknown>)[key] = value;
		}
	}
	return merged;
}
