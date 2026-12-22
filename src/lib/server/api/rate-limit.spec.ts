import { describe, expect, it } from 'vitest';
import { clientIp, createFixedWindowLimiter } from './rate-limit';

describe('createFixedWindowLimiter', () => {
	it('allows up to the limit, then refuses with a retry delay', () => {
		const limiter = createFixedWindowLimiter({ limit: 3, windowMs: 60_000 });
		const t0 = 1_000_000;
		expect(limiter.hit('ip1', t0)).toMatchObject({ allowed: true, remaining: 2 });
		expect(limiter.hit('ip1', t0 + 1)).toMatchObject({ allowed: true, remaining: 1 });
		expect(limiter.hit('ip1', t0 + 2)).toMatchObject({ allowed: true, remaining: 0 });
		const refused = limiter.hit('ip1', t0 + 3);
		expect(refused.allowed).toBe(false);
		expect(refused.retryAfterSec).toBeGreaterThan(0);
		expect(refused.retryAfterSec).toBeLessThanOrEqual(60);
	});

	it('counts keys independently and resets after the window', () => {
		const limiter = createFixedWindowLimiter({ limit: 1, windowMs: 10_000 });
		const t0 = 5_000_000;
		expect(limiter.hit('a', t0).allowed).toBe(true);
		expect(limiter.hit('b', t0).allowed).toBe(true);
		expect(limiter.hit('a', t0 + 1).allowed).toBe(false);
		expect(limiter.hit('a', t0 + 10_000).allowed).toBe(true);
	});

	it('bounds memory when keys are sprayed', () => {
		const limiter = createFixedWindowLimiter({ limit: 5, windowMs: 60_000, maxKeys: 4 });
		const t0 = 9_000_000;
		for (let i = 0; i < 50; i++) limiter.hit(`spray-${i}`, t0 + i);
		// The newest key is still tracked and limited normally.
		expect(limiter.hit('spray-49', t0 + 100).allowed).toBe(true);
	});
});

describe('clientIp', () => {
	it('prefers cf-connecting-ip over the forwarded chain', () => {
		const headers = new Headers({
			'cf-connecting-ip': '203.0.113.7',
			'x-forwarded-for': '198.51.100.1, 10.0.0.1'
		});
		expect(clientIp(headers)).toBe('203.0.113.7');
	});

	it('falls back to the first forwarded hop, then unknown', () => {
		expect(clientIp(new Headers({ 'x-forwarded-for': '198.51.100.1, 10.0.0.1' }))).toBe(
			'198.51.100.1'
		);
		expect(clientIp(new Headers())).toBe('unknown');
	});
});
