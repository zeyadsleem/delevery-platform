import type { ClientInit } from '@sveltejs/kit/hooks';
import { registerSW } from 'virtual:pwa-register';

const UPDATE_INTERVAL_MS = 60 * 60 * 1000;

export const init: ClientInit = () => {
	registerSW({
		immediate: true,
		onRegisteredSW(swUrl, registration) {
			if (!registration) return;

			const checkForUpdate = async (): Promise<void> => {
				if (registration.installing || !navigator.onLine) return;

				try {
					const response = await fetch(swUrl, {
						cache: 'no-store',
						headers: { 'cache-control': 'no-cache' }
					});
					if (response.status === 200) await registration.update();
				} catch {
					// Offline or transient network failure: the next interval retries.
				}
			};

			setInterval(() => {
				void checkForUpdate();
			}, UPDATE_INTERVAL_MS);
		},
		onRegisterError(error) {
			console.error('Service worker registration failed', error);
		}
	});
};
