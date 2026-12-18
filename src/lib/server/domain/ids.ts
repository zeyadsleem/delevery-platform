/** Random identifiers and display codes (Workers Web Crypto only). */

const TRACKING_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function randomInt(max: number): number {
	const buf = new Uint32Array(1);
	crypto.getRandomValues(buf);
	return buf[0] % max;
}

export function randomId(prefix: string, length = 12): string {
	let out = '';
	for (let i = 0; i < length; i++) out += TRACKING_ALPHABET[randomInt(TRACKING_ALPHABET.length)];
	return `${prefix}_${out}`;
}

/** Tracking token shaped `XXXXX-XXXXX` (unambiguous alphabet). */
export function generateTrackingToken(): string {
	let a = '';
	let b = '';
	for (let i = 0; i < 5; i++) a += TRACKING_ALPHABET[randomInt(TRACKING_ALPHABET.length)];
	for (let i = 0; i < 5; i++) b += TRACKING_ALPHABET[randomInt(TRACKING_ALPHABET.length)];
	return `${a}-${b}`;
}

export function generateSecret(bytes = 24): string {
	const buf = new Uint8Array(bytes);
	crypto.getRandomValues(buf);
	return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateOtp(): string {
	const buf = new Uint32Array(1);
	crypto.getRandomValues(buf);
	return String(100000 + (buf[0] % 900000));
}

export function generateApiKey(): { key: string; prefix: string } {
	const raw = generateSecret(20);
	const key = `bgd_live_${raw}`;
	return { key, prefix: `${key.slice(0, 14)}…` };
}

export async function sha256Hex(value: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
	return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hmacSha256Hex(secret: string, body: string): Promise<string> {
	const enc = new TextEncoder();
	const key = await crypto.subtle.importKey(
		'raw',
		enc.encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const sig = await crypto.subtle.sign('HMAC', key, enc.encode(body));
	return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
}
