import { describe, expect, it } from 'vitest';
import { baghdadParts, cairoOffsetMs, fromBaghdad } from './clock';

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
