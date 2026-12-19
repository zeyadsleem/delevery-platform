import { describe, expect, it } from 'vitest';
import { shouldSeedDemoData } from './bootstrap';

describe('demo seed switch', () => {
	it('is off unless the environment says exactly true', () => {
		expect(shouldSeedDemoData(undefined)).toBe(false);
		expect(shouldSeedDemoData(null)).toBe(false);
		expect(shouldSeedDemoData('')).toBe(false);
		expect(shouldSeedDemoData('false')).toBe(false);
		expect(shouldSeedDemoData('1')).toBe(false);
		expect(shouldSeedDemoData('yes')).toBe(false);
	});
	it('is on for true in any case, with stray spaces', () => {
		expect(shouldSeedDemoData('true')).toBe(true);
		expect(shouldSeedDemoData(' TRUE ')).toBe(true);
	});
});
