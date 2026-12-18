import { animate } from 'motion';

/** Reads a motion duration token (e.g. --dur-2) in seconds. Zero when the person asked for less. */
export function tokenSeconds(name: string, fallback = 0.16): number {
	if (typeof document === 'undefined') return 0;
	const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
	if (!raw) return fallback;
	const n = parseFloat(raw);
	if (Number.isNaN(n)) return fallback;
	return raw.endsWith('ms') ? n / 1000 : n;
}

/** Press feedback for any button or link: a short, small scale-down that returns on release. */
export function press(node: HTMLElement) {
	const down = () => {
		const d = tokenSeconds('--dur-1');
		if (d > 0) animate(node, { scale: 0.96 }, { duration: d });
	};
	const up = () => {
		const d = tokenSeconds('--dur-2');
		if (d > 0) animate(node, { scale: 1 }, { duration: d, ease: [0.2, 0.8, 0.2, 1] });
	};
	node.addEventListener('pointerdown', down);
	node.addEventListener('pointerup', up);
	node.addEventListener('pointerleave', up);
	node.addEventListener('pointercancel', up);
	return {
		destroy() {
			node.removeEventListener('pointerdown', down);
			node.removeEventListener('pointerup', up);
			node.removeEventListener('pointerleave', up);
			node.removeEventListener('pointercancel', up);
		}
	};
}

/** Fade and rise on mount. The delay staggers a list; it is skipped under reduced motion. */
export function enter(node: HTMLElement, params: { delay?: number; y?: number } = {}) {
	const d = tokenSeconds('--dur-3');
	if (d === 0) return;
	animate(
		node,
		{ opacity: [0, 1], transform: [`translateY(${params.y ?? 4}px)`, 'translateY(0px)'] },
		{ duration: d, delay: params.delay ?? 0, ease: [0.2, 0.8, 0.2, 1] }
	);
}

/** Opening animation for an overlay panel. */
export function pop(node: HTMLElement) {
	const d = tokenSeconds('--dur-2');
	if (d === 0) return;
	animate(
		node,
		{ opacity: [0, 1], transform: ['translateY(-8px)', 'translateY(0px)'] },
		{ duration: d, ease: [0.2, 0.8, 0.2, 1] }
	);
}

/** Counts a number up to its value so a changed figure is noticed. */
export function countTo(node: HTMLElement, value: number) {
	const d = tokenSeconds('--dur-3');
	const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
	if (d === 0) {
		node.textContent = fmt(value);
		return;
	}
	animate(0, value, {
		duration: d * 2,
		ease: [0.2, 0.8, 0.2, 1],
		onUpdate: (v) => (node.textContent = fmt(v))
	});
}
