import { defineConfig } from 'drizzle-kit';

export default defineConfig({
	schema: './src/lib/server/db/schema.ts',
	dialect: 'sqlite',
	out: './drizzle-local',
	dbCredentials: { url: './.cloudflare/local-dev.sqlite' }
});
