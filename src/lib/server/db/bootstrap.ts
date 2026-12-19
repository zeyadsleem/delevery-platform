import { sql } from 'drizzle-orm';
import type { Db } from './index';
import { getDb } from './index';
import { DDL_STATEMENTS } from './ddl';
import { shipments } from './schema';
import { seedDatabase } from './seed';

const SCHEMA_VERSION = '5';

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
	// EVERYTHING IN THIS BLOCK RUNS ON EVERY BOOT, so everything in it has to be idempotent:
	// CREATE ... IF NOT EXISTS, and ALTER only when a pragma has just checked the column is not
	// there. An unguarded ALTER or a backfill works once and then fails every boot after it.
	//
	// Guarded ALTERs belong here rather than behind the version check, because the version number
	// is informational: two branches can both call themselves version 5 and neither is wrong, so a
	// migration gated on it can be skipped silently. A column that is checked for and then added
	// cannot be skipped, and cannot run twice.
	//
	// The idempotent DDL runs on every boot, not behind the version check. CREATE TABLE IF NOT
	// EXISTS cannot be wrong, and gating it meant a database whose stored version matched while its
	// tables did not was silently left broken: the app reported itself current while every query
	// against a table the code believes it created failed with "no such table". That happened on a
	// database carried across branches, and one batch of no-op statements removes the class.
	await d1.batch(DDL_STATEMENTS.map((statement) => d1.prepare(idempotent(statement))));

	// A column added to a table after it shipped: checked for, then added. Safe every boot, and it
	// cannot be missed by a database whose stored version happens to match.
	const cols = await d1.prepare("PRAGMA table_info('notifications')").all<{ name: string }>();
	if (!(cols.results ?? []).some((c) => c.name === 'read_at')) {
		await d1.prepare('ALTER TABLE notifications ADD COLUMN read_at integer').run();
	}

	// Only the version write is gated now; everything above is safe to repeat on every boot.
	const row = await d1
		.prepare('SELECT value FROM __meta WHERE key = ?')
		.bind('schema_version')
		.first<{ value: string }>();
	if (row?.value === SCHEMA_VERSION) return;
	await d1
		.prepare(
			'INSERT INTO __meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
		)
		.bind('schema_version', SCHEMA_VERSION)
		.run();
}

export type BootstrapOptions = {
	/** demo rows are written only when this is true; src/env.ts parses SEED_DEMO_DATA into it */
	seedDemoData?: boolean;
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
	if (!options.seedDemoData) return;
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
