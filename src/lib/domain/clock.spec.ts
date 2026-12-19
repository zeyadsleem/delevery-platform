import { describe, expect, it } from 'vitest';
import { baghdadParts, cairoOffsetMs, fromBaghdad, parseCairoInput } from './clock';

const H = 3600_000;

describe('Cairo display clock', () => {
	it('is UTC+2 in winter and UTC+3 in summer', () => {
		expect(cairoOffsetMs(Date.UTC(2026, 11, 18, 12))).toBe(2 * H);
		expect(cairoOffsetMs(Date.UTC(2026, 6, 15, 12))).toBe(3 * H);
	});
	it('round-trips a wall-clock time through both seasons', () => {
		for (const [y, m, d] of [
			[2026, 11, 18],
			[2026, 6, 15]
		]) {
			const ms = fromBaghdad(y, m, d, 9, 30);
			const p = baghdadParts(ms);
			expect([p.year, p.month, p.day, p.hour, p.minute]).toEqual([y, m, d, 9, 30]);
		}
	});
});

describe('parseCairoInput', () => {
	it('reads a form wall-clock value as Cairo time, not the runtime zone', () => {
		// winter is UTC+2, summer UTC+3; Date.parse would use the server zone (UTC) instead
		expect(parseCairoInput('2026-12-19T10:00')).toBe(Date.UTC(2026, 11, 19, 8, 0));
		expect(parseCairoInput('2026-07-15T10:00')).toBe(Date.UTC(2026, 6, 15, 7, 0));
		const p = baghdadParts(parseCairoInput('2026-12-19T10:00'));
		expect([p.year, p.month, p.day, p.hour, p.minute]).toEqual([2026, 11, 19, 10, 0]);
	});
	it('rejects impossible dates and values it cannot read', () => {
		expect(Number.isNaN(parseCairoInput('2026-02-31T10:00'))).toBe(true);
		expect(Number.isNaN(parseCairoInput(''))).toBe(true);
		expect(Number.isNaN(parseCairoInput('19/12/2026 10:00'))).toBe(true);
	});
});
