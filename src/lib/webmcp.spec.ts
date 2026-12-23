import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXTRA_SECTIONS, registerWebMcpTools, searchHelp, trackShipment } from './webmcp';

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('searchHelp', () => {
	it('finds the tracking topic in Arabic', () => {
		const hits = searchHelp('إزاي أتتبع شحنة؟');
		expect(hits[0].topic).toBe('تتبع شحنة');
	});

	it('falls back to all topics for unknown queries', () => {
		expect(searchHelp('xyz-unknown').length).toBeGreaterThan(3);
	});
});

describe('trackShipment', () => {
	it('strips token and COD amount from the public response', async () => {
		const tracking = {
			token: 'SECRET-TOKEN',
			code: 'EG-000214',
			status: 'out_for_delivery',
			statusLabel: 'في الطريق إليك',
			tone: 'move',
			areaLabel: 'القاهرة · مدينة نصر',
			codAmount: 125000,
			merchantName: 'متجر تجريبي',
			orderRef: 'ORD-1',
			createdAt: 1700000000000,
			deliveredAt: null,
			timeline: [{ status: 'registered', label: 'مسجلة', at: 1700000000000, note: '' }]
		};
		// oRPC RPC protocol: POST /v1/rpc/publicTrack, { json: output } envelope.
		vi.stubGlobal(
			'fetch',
			vi.fn((request: Request) => {
				expect(request.url).toContain('/v1/rpc/publicTrack');
				return Promise.resolve(
					new Response(JSON.stringify({ json: { tracking } }), {
						status: 200,
						headers: { 'content-type': 'application/json' }
					})
				);
			})
		);
		const result = await trackShipment(' eg-000214 ');
		expect(result.found).toBe(true);
		expect(JSON.stringify(result)).not.toContain('SECRET-TOKEN');
		expect(JSON.stringify(result)).not.toContain('125000');
		expect(result).not.toHaveProperty('codAmount');
	});

	it('reports not found without throwing', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(() =>
				Promise.resolve(
					new Response(JSON.stringify({ json: { tracking: null } }), {
						status: 200,
						headers: { 'content-type': 'application/json' }
					})
				)
			)
		);
		const result = await trackShipment('EG-999999');
		expect(result.found).toBe(false);
	});
});

describe('registerWebMcpTools', () => {
	it('is a no-op without WebMCP support', () => {
		vi.stubGlobal('document', {});
		vi.stubGlobal('navigator', {});
		expect(() => registerWebMcpTools()()).not.toThrow();
	});

	it('registers only the safe tool set with an abort signal', () => {
		const registerTool = vi.fn(() => Promise.resolve());
		vi.stubGlobal('document', { modelContext: { registerTool } });
		const unregister = registerWebMcpTools();
		const names = registerTool.mock.calls.map((c) => (c as unknown as [{ name: string }])[0].name);
		expect(names).toEqual([
			'track_shipment',
			'list_apps',
			'navigate_to_section',
			'demo_entry',
			'search_help'
		]);
		expect(names.join(' ')).not.toMatch(/settle|pay|delete|reverse|money/);
		for (const call of registerTool.mock.calls) {
			const opts = (call as unknown as [unknown, { signal: AbortSignal }])[1];
			expect(opts.signal).toBeInstanceOf(AbortSignal);
		}
		unregister();
	});

	it('extra sections include public tracking', () => {
		expect(EXTRA_SECTIONS.map((s) => s.key)).toContain('track');
	});
});
