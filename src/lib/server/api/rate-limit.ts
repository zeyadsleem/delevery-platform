/**
 * Fixed-window rate limiter for the /v1 API.
 *
 * State is per-isolate memory: on Cloudflare each worker isolate counts
 * independently, so this is a best-effort brake on enumeration/abuse (public
 * tracking lookups, API-key guessing), not a billing-grade quota. It needs
 * no extra binding and never touches the money paths. For a hard global
 * limit, front the worker with a Cloudflare rate-limiting rule.
 */

export interface RateLimitResult {
	allowed: boolean;
	limit: number;
	remaining: number;
	/** Seconds until the current window resets (0 when allowed). */
	retryAfterSec: number;
}

interface Window {
	count: number;
	resetAt: number;
}

export function createFixedWindowLimiter(options: {
	limit: number;
	windowMs: number;
	maxKeys?: number;
}) {
	const { limit, windowMs } = options;
	const maxKeys = options.maxKeys ?? 10_000;
	const windows = new Map<string, Window>();

	return {
		hit(key: string, now: number = Date.now()): RateLimitResult {
			let entry = windows.get(key);
			if (!entry || entry.resetAt <= now) {
				if (windows.size >= maxKeys) {
					// Bound memory under key-spraying: drop expired windows first,
					// then the oldest entries if everything is still live.
					for (const [k, v] of windows) if (v.resetAt <= now) windows.delete(k);
					while (windows.size >= maxKeys) {
						const oldest = windows.keys().next().value;
						if (oldest === undefined) break;
						windows.delete(oldest);
					}
				}
				entry = { count: 0, resetAt: now + windowMs };
				windows.set(key, entry);
			}
			entry.count += 1;
			const allowed = entry.count <= limit;
			return {
				allowed,
				limit,
				remaining: Math.max(0, limit - entry.count),
				retryAfterSec: allowed ? 0 : Math.max(1, Math.ceil((entry.resetAt - now) / 1000))
			};
		}
	};
}

/** Client identity for limiting: Cloudflare's connecting IP, never a spoofable chain tail. */
export function clientIp(headers: Headers): string {
	const cf = headers.get('cf-connecting-ip')?.trim();
	if (cf) return cf;
	const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
	return forwarded || 'unknown';
}
