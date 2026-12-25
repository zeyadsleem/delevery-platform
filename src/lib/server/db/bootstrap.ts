import { sql } from 'drizzle-orm';
import type { Db } from './index';
import { getDb } from './index';
import { DDL_STATEMENTS } from './ddl';
import { shipments } from './schema';
import { seedDatabase } from './seed';
import { ensureAreaStreets } from './area-streets-seed';

const SCHEMA_VERSION = '7';

let bootstrapPromise: Promise<void> | null = null;

/**
 * Column additions for databases that already have the table. Each carries the table and column it
 * adds, because the check that makes it safe is per statement: the column is looked up in that
 * table's pragma and the statement runs only when it is absent.
 */
const ALTER_STATEMENTS = [
	{
		table: 'webhook_outbox',
		column: 'claim_token',
		sql: 'ALTER TABLE `webhook_outbox` ADD COLUMN `claim_token` text'
	},
	{
		table: 'notifications',
		column: 'read_at',
		sql: 'ALTER TABLE `notifications` ADD COLUMN `read_at` integer'
	},
	{
		table: 'journal_entries',
		column: 'reverses_entry_id',
		sql: 'ALTER TABLE `journal_entries` ADD COLUMN `reverses_entry_id` text'
	},
	{
		table: 'shipments',
		column: 'address_override',
		sql: "ALTER TABLE `shipments` ADD COLUMN `address_override` text NOT NULL DEFAULT ''"
	},
	{
		table: 'shipments',
		column: 'address_override_by',
		sql: "ALTER TABLE `shipments` ADD COLUMN `address_override_by` text NOT NULL DEFAULT ''"
	},
	{
		table: 'shipments',
		column: 'version',
		sql: 'ALTER TABLE `shipments` ADD COLUMN `version` integer NOT NULL DEFAULT 0'
	},
	{
		table: 'linehaul_shipments',
		column: 'active',
		sql: 'ALTER TABLE `linehaul_shipments` ADD COLUMN `active` integer NOT NULL DEFAULT 1'
	},
	{
		table: 'login_challenges',
		column: 'auth_session_id',
		sql: 'ALTER TABLE `login_challenges` ADD COLUMN `auth_session_id` text'
	},
	{
		table: 'webhook_outbox',
		column: 'lease_until',
		sql: 'ALTER TABLE `webhook_outbox` ADD COLUMN `lease_until` integer'
	},
	{
		table: 'webhook_deliveries',
		column: 'outbox_id',
		sql: 'ALTER TABLE `webhook_deliveries` ADD COLUMN `outbox_id` text'
	},
	{
		table: 'journal_entries',
		column: 'idempotency_key',
		sql: 'ALTER TABLE `journal_entries` ADD COLUMN `idempotency_key` text'
	},
	{
		table: 'shipment_events',
		column: 'idempotency_key',
		sql: 'ALTER TABLE `shipment_events` ADD COLUMN `idempotency_key` text'
	}
];

const CONCURRENCY_INDEXES = [
	'shipments_merchant_idempotency_unique',
	'linehaul_shipments_active_shipment_unique',
	'login_challenges_auth_session_unique',
	'journal_handover_idempotency_unique',
	'shipment_events_idempotency_unique',
	'webhook_deliveries_outbox_success_unique',
	'notification_attempts_once'
];

function idempotent(sqlText: string): string {
	return sqlText
		.replace(/^CREATE TABLE /, 'CREATE TABLE IF NOT EXISTS ')
		.replace(/^CREATE UNIQUE INDEX /, 'CREATE UNIQUE INDEX IF NOT EXISTS ')
		.replace(/^CREATE INDEX /, 'CREATE INDEX IF NOT EXISTS ');
}

export async function ensureSchema(d1: D1Database): Promise<void> {
	// Fast path (2026-12-22, navigation latency): a cold isolate used to replay
	// the whole DDL batch + 5 sequential pragmas before answering anything,
	// adding ~0.5-1.5s to the first navigation. One probe query now proves the
	// schema is already whole — version row present, every DDL table exists,
	// and every guarded-ALTER column is there — and only then skips the replay.
	// Anything missing falls through to the full idempotent block below, so a
	// database whose version matches while its tables do not is still repaired.
	try {
		const expectedTables = DDL_STATEMENTS.filter((st) => st.startsWith('CREATE TABLE')).length;
		const probe = await d1
			.prepare(
				`SELECT
					(SELECT value FROM __meta WHERE key = 'schema_version') AS version,
					(SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%') AS tables,
					(SELECT count(*) FROM pragma_table_info('webhook_outbox') WHERE name = 'claim_token')
					+ (SELECT count(*) FROM pragma_table_info('notifications') WHERE name = 'read_at')
					+ (SELECT count(*) FROM pragma_table_info('journal_entries') WHERE name = 'reverses_entry_id')
					+ (SELECT count(*) FROM pragma_table_info('shipments') WHERE name IN ('address_override', 'address_override_by', 'version'))
				+ (SELECT count(*) FROM pragma_table_info('linehaul_shipments') WHERE name = 'active')
				+ (SELECT count(*) FROM pragma_table_info('login_challenges') WHERE name = 'auth_session_id')
				+ (SELECT count(*) FROM pragma_table_info('webhook_outbox') WHERE name = 'lease_until')
				+ (SELECT count(*) FROM pragma_table_info('webhook_deliveries') WHERE name = 'outbox_id')
				+ (SELECT count(*) FROM pragma_table_info('journal_entries') WHERE name = 'idempotency_key')
				+ (SELECT count(*) FROM pragma_table_info('shipment_events') WHERE name = 'idempotency_key') AS alter_cols,
				(SELECT count(*) FROM sqlite_master WHERE type = 'index' AND name IN (${CONCURRENCY_INDEXES.map((n) => `'${n}'`).join(', ')})) AS concurrency_indexes`
			)
			.first<{
				version: string | null;
				tables: number;
				alter_cols: number;
				concurrency_indexes: number;
			}>();
		if (
			probe?.version === SCHEMA_VERSION &&
			Number(probe.tables) >= expectedTables &&
			Number(probe.alter_cols) >= ALTER_STATEMENTS.length &&
			Number(probe.concurrency_indexes) >= CONCURRENCY_INDEXES.length
		) {
			return;
		}
	} catch {
		/* __meta missing on a fresh database: fall through to full bootstrap */
	}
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

	// Columns added to a table after it shipped: each statement is checked against the table's own
	// pragma for its own column, then run. Safe on every boot, cannot be skipped by a database whose
	// stored version happens to match, and cannot run twice. Nothing here swallows an error: after a
	// pragma check a duplicate column is a real fault and should be loud.
	const pragmaResults = await Promise.all(
		ALTER_STATEMENTS.map((alter) =>
			d1.prepare(`PRAGMA table_info('${alter.table}')`).all<{ name: string }>()
		)
	);
	for (const [i, alter] of ALTER_STATEMENTS.entries()) {
		const cols = pragmaResults[i];
		if ((cols.results ?? []).some((c) => c.name === alter.column)) continue;
		await d1.prepare(alter.sql).run();
	}

	// Concurrency constraints (2026-12-24). Cleanup first, in the same every-boot block, so a
	// database that already contains rows written by the old races can still gain the unique
	// indexes instead of failing every boot: the earliest shipment keeps its idempotency key
	// (later duplicates keep the shipment, lose only the key), and a shipment keeps at most
	// one ACTIVE linehaul membership — the one shipments.linehaul_id points at when it exists.
	// Every statement is a no-op once the indexes exist, because the races can no longer
	// create the duplicates these statements remove.
	await d1.batch([
		d1.prepare(
			`UPDATE shipments SET idempotency_key = NULL
			 WHERE idempotency_key IS NOT NULL AND EXISTS (
				SELECT 1 FROM shipments earlier
				WHERE earlier.merchant_id = shipments.merchant_id
				  AND earlier.idempotency_key = shipments.idempotency_key
				  AND (earlier.created_at < shipments.created_at
				       OR (earlier.created_at = shipments.created_at AND earlier.id < shipments.id))
			 )`
		),
		d1.prepare(
			`UPDATE linehaul_shipments SET active = 0
			 WHERE active = 1 AND NOT EXISTS (
				SELECT 1 FROM linehauls
				WHERE linehauls.id = linehaul_shipments.linehaul_id
				  AND linehauls.status IN ('loading', 'in_transit')
			 )`
		),
		d1.prepare(
			`UPDATE linehaul_shipments SET active = 0
			 WHERE active = 1 AND EXISTS (
				SELECT 1 FROM shipments
				JOIN linehaul_shipments kept
				  ON kept.shipment_id = shipments.id AND kept.linehaul_id = shipments.linehaul_id AND kept.active = 1
				WHERE shipments.id = linehaul_shipments.shipment_id
				  AND linehaul_shipments.linehaul_id <> shipments.linehaul_id
			 )`
		),
		d1.prepare(
			`UPDATE linehaul_shipments SET active = 0
			 WHERE active = 1
			   AND NOT EXISTS (
				SELECT 1 FROM shipments
				WHERE shipments.id = linehaul_shipments.shipment_id
				  AND shipments.linehaul_id = linehaul_shipments.linehaul_id
			   )
			   AND EXISTS (
				SELECT 1 FROM linehaul_shipments other
				WHERE other.shipment_id = linehaul_shipments.shipment_id
				  AND other.active = 1
				  AND other.linehaul_id < linehaul_shipments.linehaul_id
			   )`
		),
		d1.prepare(
			`UPDATE shipments SET linehaul_id = (
				SELECT linehaul_id FROM linehaul_shipments
				WHERE shipment_id = shipments.id AND active = 1 LIMIT 1
			 )
			 WHERE EXISTS (
				SELECT 1 FROM linehaul_shipments
				WHERE shipment_id = shipments.id AND active = 1
				  AND (shipments.linehaul_id IS NULL OR shipments.linehaul_id <> linehaul_shipments.linehaul_id)
			 )`
		),
		d1.prepare(
			`UPDATE shipments SET linehaul_id = NULL
			 WHERE linehaul_id IS NOT NULL AND NOT EXISTS (
				SELECT 1 FROM linehaul_shipments
				WHERE shipment_id = shipments.id AND active = 1
			 )`
		),
		d1.prepare(
			'CREATE UNIQUE INDEX IF NOT EXISTS `shipments_merchant_idempotency_unique` ON `shipments` (`merchant_id`, `idempotency_key`) WHERE `idempotency_key` IS NOT NULL'
		),
		d1.prepare(
			'CREATE UNIQUE INDEX IF NOT EXISTS `linehaul_shipments_active_shipment_unique` ON `linehaul_shipments` (`shipment_id`) WHERE `active` = 1'
		),
		d1.prepare(
			'CREATE UNIQUE INDEX IF NOT EXISTS `login_challenges_auth_session_unique` ON `login_challenges` (`auth_session_id`) WHERE `auth_session_id` IS NOT NULL'
		),
		// Retry-safety constraints (2026-12-25): one handover entry per courier+key, one
		// transition event per shipment+key, one recorded success per outbox row+endpoint
		// (a partial-success retry must not resend to endpoints that already accepted), and
		// one attempt row per notification attempt number.
		// Old count-based attempt ids could record the same attempt number twice; keep the
		// earliest row so the unique index below can land on a database that already raced.
		d1.prepare(
			`DELETE FROM notification_attempts WHERE EXISTS (
				SELECT 1 FROM notification_attempts earlier
				WHERE earlier.notification_id = notification_attempts.notification_id
				  AND earlier.attempt_no = notification_attempts.attempt_no
				  AND earlier.rowid < notification_attempts.rowid
			 )`
		),
		d1.prepare(
			'CREATE UNIQUE INDEX IF NOT EXISTS `journal_handover_idempotency_unique` ON `journal_entries` (`ref_type`, `ref_id`, `idempotency_key`) WHERE `idempotency_key` IS NOT NULL'
		),
		d1.prepare(
			'CREATE UNIQUE INDEX IF NOT EXISTS `shipment_events_idempotency_unique` ON `shipment_events` (`shipment_id`, `idempotency_key`) WHERE `idempotency_key` IS NOT NULL'
		),
		d1.prepare(
			"CREATE UNIQUE INDEX IF NOT EXISTS `webhook_deliveries_outbox_success_unique` ON `webhook_deliveries` (`outbox_id`, `endpoint_id`) WHERE `outbox_id` IS NOT NULL AND `status` = 'success'"
		),
		d1.prepare(
			'CREATE UNIQUE INDEX IF NOT EXISTS `notification_attempts_once` ON `notification_attempts` (`notification_id`, `attempt_no`)'
		)
	]);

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
	/**
	 * The origin the app is served from, so the seeded test webhook endpoints point at the echo
	 * route on whatever port the developer runs. Hardcoding 5173 made every seeded delivery fail
	 * on a different port for a reason that had nothing to do with the code.
	 */
	origin?: string;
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
	// Fast path: one probe instead of rebrand batch + area-streets + count on
	// every cold isolate. Only when something is actually missing do we run
	// the writes below.
	try {
		const probe = await d1
			.prepare(
				`SELECT (SELECT count(*) FROM shipments) AS shipments,
					(SELECT count(*) FROM area_streets) AS streets,
					(SELECT count(*) FROM \`user\` WHERE email LIKE '%@alnour.iq') AS old_emails`
			)
			.first<{ shipments: number; streets: number; old_emails: number }>();
		if (
			probe &&
			Number(probe.shipments) > 0 &&
			Number(probe.streets) > 0 &&
			Number(probe.old_emails) === 0
		) {
			return;
		}
	} catch {
		/* fall through to the full path */
	}
	// Wasl rebrand: demo accounts seeded under the old النور domain move to
	// wasl.delivery. Idempotent — after the first boot nothing matches.
	await d1.batch([
		d1.prepare(
			"UPDATE `user` SET email = replace(email, '@alnour.iq', '@wasl.delivery') WHERE email LIKE '%@alnour.iq'"
		),
		d1.prepare(
			"UPDATE audit_events SET actor_name = replace(actor_name, '@alnour.iq', '@wasl.delivery') WHERE actor_name LIKE '%@alnour.iq'"
		),
		d1.prepare(
			"UPDATE shipment_events SET actor_name = replace(actor_name, '@alnour.iq', '@wasl.delivery') WHERE actor_name LIKE '%@alnour.iq'"
		),
		d1.prepare("DELETE FROM login_guards WHERE email LIKE '%@alnour.iq'")
	]);
	const db = getDb(d1);
	// A database seeded before area_streets existed has shipments, so the demo seed below
	// never runs again; backfill the street lists here or the address↔area check would
	// find every area unlisted and silently never bind. No-op once the lists exist.
	await ensureAreaStreets(db);
	const [row] = await db.select({ n: sql<number>`count(*)` }).from(shipments);
	if (Number(row?.n ?? 0) > 0) return;
	await seedDatabase(db, { origin: options.origin });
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
