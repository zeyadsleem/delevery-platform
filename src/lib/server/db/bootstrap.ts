import { sql } from 'drizzle-orm';
import type { Db } from './index';
import { getDb } from './index';
import { DDL_STATEMENTS } from './ddl';
import { shipments } from './schema';
import { seedDatabase } from './seed';
import { shouldSeedDemoData } from '#lib/domain/bootstrap.ts';

const SCHEMA_VERSION = '1';

let bootstrapPromise: Promise<void> | null = null;

function idempotent(sqlText: string): string {
	return sqlText
		.replace(/^CREATE TABLE /, 'CREATE TABLE IF NOT EXISTS ')
		.replace(/^CREATE UNIQUE INDEX /, 'CREATE UNIQUE INDEX IF NOT EXISTS ')
		.replace(/^CREATE INDEX /, 'CREATE INDEX IF NOT EXISTS ');
}

export async function ensureSchema(d1: D1Database): Promise<void> {
	await d1
		.prepare('CREATE TABLE IF NOT EXISTS __meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
		.run();
	const row = await d1
		.prepare('SELECT value FROM __meta WHERE key = ?')
		.bind('schema_version')
		.first<{ value: string }>();
	if (row?.value === SCHEMA_VERSION) return;

	await d1.batch(DDL_STATEMENTS.map((statement) => d1.prepare(idempotent(statement))));
	await d1
		.prepare(
			'INSERT INTO __meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
		)
		.bind('schema_version', SCHEMA_VERSION)
		.run();
}

export type BootstrapOptions = {
	/** raw SEED_DEMO_DATA value; demo rows are only written when it is exactly "true" */
	seedDemoData?: string | null;
};

/**
 * Applies DDL always, and the demo dataset only when seeding is explicitly enabled.
 * An empty production database stays empty instead of publishing the demo accounts.
 */
export async function bootstrapDatabase(
	d1: D1Database,
	options: BootstrapOptions = {}
): Promise<void> {
	await ensureSchema(d1);
	if (!shouldSeedDemoData(options.seedDemoData)) return;
	const db = getDb(d1);
	const [row] = await db.select({ n: sql<number>`count(*)` }).from(shipments);
	if (Number(row?.n ?? 0) > 0) return;
	await seedDatabase(db, d1);
}

/** Called from hooks; failures reset the cached promise so the next request retries. */
export function ensureBootstrapped(d1: D1Database, options: BootstrapOptions = {}): Promise<void> {
	if (!bootstrapPromise) {
		bootstrapPromise = bootstrapDatabase(d1, options).catch((error: unknown) => {
			bootstrapPromise = null;
			throw error;
		});
	}
	return bootstrapPromise;
}

export type { Db };
