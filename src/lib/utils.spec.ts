import { describe, expect, it } from 'vitest';
import { cn } from './utils';

describe('cn', () => {
	it('merges conflicting Tailwind classes', () => {
		expect(cn('px-2', 'px-4')).toBe('px-4');
	});

	it('joins truthy classes and ignores empty values', () => {
		expect(cn('flex', undefined, null, 'gap-2')).toBe('flex gap-2');
	});
});
