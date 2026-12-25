/**
 * The only place a webhook leaves this process.
 *
 * Everything that reaches an endpoint's server goes through `postWebhook`, which returns the status
 * code that server actually answered with, or the real error when nothing answered. Nothing here
 * infers an outcome from the endpoint's own row: an endpoint marked `failing` is not a failure until
 * its server says so, and an endpoint marked `active` is not a success until it answers 2xx.
 */

export type WebhookSendResult = {
	ok: boolean;
	responseCode: number;
	durationMs: number;
	note: string;
};

/** `sha256=HMAC(secret, timestamp + "." + body)` — the receiver can rebuild it from the headers. */
export async function signWebhook(secret: string, timestamp: string, body: string): Promise<string> {
	const encoder = new TextEncoder();
	const key = await crypto.subtle.importKey(
		'raw',
		encoder.encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(`${timestamp}.${body}`));
	const bytes = new Uint8Array(mac);
	let hex = '';
	for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
	return `sha256=${hex}`;
}

export async function postWebhook(
	url: string,
	secret: string,
	payload: Record<string, unknown>,
	options: { timeoutMs?: number; now?: number; eventId?: string } = {}
): Promise<WebhookSendResult> {
	const body = JSON.stringify(payload);
	const timestamp = String(Math.floor((options.now ?? Date.now()) / 1000));
	const signature = await signWebhook(secret, timestamp, body);
	const started = Date.now();
	try {
		const response = await fetch(url, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				// Stable across every retry of the same outbox row: receivers dedupe on this.
				...(options.eventId ? { 'x-wasl-event-id': options.eventId } : {}),
				'x-wasl-timestamp': timestamp,
				'x-wasl-signature': signature,
				// Legacy aliases so existing receivers keep verifying after the rebrand.
				'x-nour-timestamp': timestamp,
				'x-nour-signature': signature
			},
			body,
			signal: AbortSignal.timeout(options.timeoutMs ?? 5000)
		});
		const durationMs = Date.now() - started;
		// The body is not trusted for the verdict, only the status the server returned.
		const text = await response.text().catch(() => '');
		return {
			ok: response.ok,
			responseCode: response.status,
			durationMs,
			note: response.ok ? '' : `استجابة ${response.status}${text ? `: ${text.slice(0, 120)}` : ''}`
		};
	} catch (error) {
		const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
		return {
			ok: false,
			responseCode: 0,
			durationMs: Date.now() - started,
			note: `تعذر الوصول إلى الخادم — ${message}`
		};
	}
}
