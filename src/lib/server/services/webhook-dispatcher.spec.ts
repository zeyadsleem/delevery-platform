import { describe, expect, it } from 'vitest';
import { backoffFor, parseOutboxPayload, settleOutbox, MAX_ATTEMPTS } from './webhook-dispatcher';
import type { WebhookSendResult } from './webhook-send';

/**
 * The retry rule, on its own: a failed send has to stay in the outbox and come back later, not
 * vanish. The wiring around it (claim, real request, delivery row) is exercised by the live run;
 * this is the part that decides what a row becomes, and it is where a silent drop would live.
 */

const ok: WebhookSendResult = { ok: true, responseCode: 200, durationMs: 12, note: '' };
const fail500: WebhookSendResult = {
	ok: false,
	responseCode: 500,
	durationMs: 40,
	note: 'استجابة 500: {"error":"this endpoint fails on purpose"}'
};
const unreachable: WebhookSendResult = {
	ok: false,
	responseCode: 0,
	durationMs: 5000,
	note: 'تعذر الوصول إلى الخادم — TimeoutError: signal timed out'
};

describe('outbox retry rule', () => {
	it('a send every endpoint accepted is final', () => {
		const outcome = settleOutbox({ attempts: 0 }, [ok], 1_000);
		expect(outcome).toMatchObject({ state: 'sent', attempts: 1, lastError: '' });
	});

	it('one failure keeps the row pending and moves it forward, with the real code and error', () => {
		const outcome = settleOutbox({ attempts: 0 }, [ok, fail500], 1_000);
		expect(outcome.state).toBe('pending');
		expect(outcome.attempts).toBe(1);
		expect(outcome.nextAttemptAt).toBe(1_000 + backoffFor(1));
		expect(outcome.nextAttemptAt).toBeGreaterThan(1_000);
		expect(outcome.lastResponseCode).toBe(500);
		expect(outcome.lastError).toContain('this endpoint fails on purpose');
	});

	it('backoff grows and is capped at the last step', () => {
		const steps = [1, 2, 3, 4, 5, 9].map((n) => backoffFor(n));
		expect(steps).toEqual([60_000, 300_000, 1_800_000, 7_200_000, 7_200_000, 7_200_000]);
	});

	it('the cap makes it dead, with the last error kept and no further attempt scheduled', () => {
		const outcome = settleOutbox({ attempts: MAX_ATTEMPTS - 1 }, [fail500], 1_000);
		expect(outcome.state).toBe('dead');
		expect(outcome.attempts).toBe(MAX_ATTEMPTS);
		expect(outcome.lastResponseCode).toBe(500);
		expect(outcome.nextAttemptAt).toBe(1_000);
	});

	it('a server that never answered keeps the row and records that nothing answered', () => {
		const outcome = settleOutbox({ attempts: 1 }, [unreachable], 2_000);
		expect(outcome.state).toBe('pending');
		expect(outcome.lastResponseCode).toBeNull();
		expect(outcome.lastError).toContain('تعذر الوصول');
	});
});

describe('claimed payload parsing', () => {
	it('parses a stored object payload as-is', () => {
		expect(parseOutboxPayload('{"codAmount":1500,"status":"delivered"}')).toEqual({
			codAmount: 1500,
			status: 'delivered'
		});
	});

	it('a malformed payload sends as the bare envelope instead of stranding claimed rows', () => {
		expect(parseOutboxPayload('{not json')).toEqual({});
		expect(parseOutboxPayload(null)).toEqual({});
		expect(parseOutboxPayload('')).toEqual({});
	});

	it('a payload that parses to a non-object sends as the bare envelope', () => {
		expect(parseOutboxPayload('[1,2]')).toEqual({});
		expect(parseOutboxPayload('"text"')).toEqual({});
		expect(parseOutboxPayload('42')).toEqual({});
	});
});
