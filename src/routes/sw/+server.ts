// The PWA plugin generates sw.js into the client output, but the Alchemy
// deploy does not publish root-level .js assets, so /sw.js 404'd in
// production and registration failed. Serve the worker from a route
// instead: same scope (/), correct MIME, never cached by the browser.
// The route is /sw, not /sw.js: a .js route directory in the adapter
// output crashes adapter-cloudflare's restore_wasm_imports (EISDIR).
const SW = `
const CACHE = 'wasl-v3';
self.addEventListener('install', (event) => {
	event.waitUntil(
		caches.open(CACHE).then((cache) => cache.add('/offline.html')).catch(() => {})
	);
	self.skipWaiting();
});
self.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))
			)
			.then(() => self.clients.claim())
	);
});
self.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;
	const url = new URL(request.url);
	if (url.origin !== self.location.origin) return;
	if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/v1/')) return;
	if (request.mode === 'navigate') {
		event.respondWith(
			fetch(request).catch(async () => {
				const cache = await caches.open(CACHE);
				return (await cache.match('/offline.html')) || Response.error();
			})
		);
		return;
	}
	event.respondWith(
		caches.match(request).then(
			(cached) =>
				cached ||
				fetch(request).then((response) => {
					if (response.ok && url.pathname.startsWith('/_app/')) {
						const copy = response.clone();
						caches.open(CACHE).then((cache) => cache.put(request, copy));
					}
					return response;
				})
		)
	);
});
`;

export function GET() {
	return new Response(SW, {
		headers: {
			'content-type': 'application/javascript; charset=utf-8',
			'cache-control': 'no-cache',
			'service-worker-allowed': '/'
		}
	});
}
