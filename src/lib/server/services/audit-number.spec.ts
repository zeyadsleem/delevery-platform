import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { DDL_STATEMENTS } from '../db/ddl';
import { recordAudit } from './audit';
import type { Db } from '../db/index';
import type { Actor } from './types';

/**
 * Two audits landing at the same moment must get two codes.
 *
 * The code used to be `count(*) + 1` read before the insert, so a pair could pick the same number
 * and the unique index on `event_code` turned an ordinary action into a 500. The allocation now
 * happens inside the INSERT, which is the only place it cannot be stale.
 *
 * The shim below runs each statement against real SQLite. It does not model two statements
 * overlapping inside the engine - it runs them in turn - so what it proves is that the code is
 * allocated by the statement rather than by a read before it. Restore the old shape and this spec
 * fails on the unique index, which is the mutation check for it.
 */
/** The shim is not a whole D1; the parameter is what makes the assertion honest. */
function asDb(client: unknown): Db {
	return { $client: client } as Db;
}

function makeD1() {
	const db = new DatabaseSync(':memory:');
	for (const statement of DDL_STATEMENTS) db.exec(statement);
	const client = {
		prepare: (sql: string) => ({
			bind: (...params: unknown[]) => ({
				run: () => Promise.resolve(db.prepare(sql).run(...(params as never[]))),
				first: () => Promise.resolve(db.prepare(sql).get(...(params as never[])))
			})
		})
	};
	// the shim is only the slice of D1 that recordAudit uses
	return { db, handle: asDb(client) };
}

const actor: Actor = {
	id: 'u_1',
	name: 'موزع',
	role: 'dispatcher',
	device: 'test',
	ip: '127.0.0.1'
};

const audit = (title: string) => ({
	category: 'shipment' as const,
	title,
	pill: 'change' as const,
	actor,
	note: ''
});

describe('audit event codes', () => {
	it('gives two audits landing together two different, sequential codes', async () => {
		const { db, handle } = makeD1();
		const [first, second] = await Promise.all([
			recordAudit(handle, audit('نقل الشحنة EG-1')),
			recordAudit(handle, audit('نقل الشحنة EG-2'))
		]);

		expect(first).not.toBe(second);
		const codes = (
			db.prepare('SELECT event_code FROM audit_events ORDER BY event_code').all() as {
				event_code: string;
			}[]
		).map((row) => row.event_code);
		expect(codes).toHaveLength(2);
		expect(codes[0]).toMatch(/^EVT-\d{4}-0001$/);
		expect(codes[1]).toMatch(/^EVT-\d{4}-0002$/);
		expect(new Set(codes).size, 'the two codes have to be different').toBe(2);
	});

	it('starts each year at 0001 rather than continuing the previous count', async () => {
		const { db, handle } = makeD1();
		db.exec(`INSERT INTO audit_events (id, event_code, category, title, pill, actor_name, actor_role, note, device, ip, created_at)
			VALUES ('aud_old', 'EVT-2025-0042', 'shipment', 'قديم', 'info', 'system', 'system', '', '', '', 1)`);
		await recordAudit(handle, audit('نقل الشحنة EG-3'));
		const codes = (
			db.prepare(`SELECT event_code FROM audit_events WHERE event_code LIKE 'EVT-2026-%'`).all() as {
				event_code: string;
			}[]
		).map((row) => row.event_code);
		expect(codes).toEqual(['EVT-2026-0001']);
	});
});
