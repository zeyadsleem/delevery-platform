// Architecture gate: layer direction + token contrast (both themes).
// Backend: domain (pure, knows nobody) <- services (domain+db) <- api (on top).
// Frontend: components/ui (UI SDK/shadcn) <- features <- routes (pages).
// Tokens: src/lib/styles/tokens.css is the single source of truth.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const files = [];
(function walk(dir) {
	for (const name of readdirSync(dir)) {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) walk(p);
		else if (/\.(ts|svelte)$/.test(name)) files.push(p);
	}
})(join(root, 'src'));

const layerOf = (rel) => {
	if (rel.startsWith('src/lib/domain/') || rel.startsWith('src/lib/server/domain/'))
		return 'domain';
	if (rel.startsWith('src/lib/server/db/')) return 'db';
	if (rel.startsWith('src/lib/server/services/')) return 'services';
	if (rel.startsWith('src/lib/server/api/') || rel.startsWith('src/lib/server/web')) return 'api';
	if (rel.startsWith('src/lib/components/ui/')) return 'ui';
	if (rel.startsWith('src/lib/features/')) return 'features';
	if (rel.startsWith('src/routes/')) return 'pages';
	return 'other';
};
// What each layer may import (by target layer). Specs may reach db fixtures.
const allowed = {
	domain: ['domain'],
	db: ['db', 'domain', 'services'], // seed/bootstrap compose services
	services: ['services', 'domain', 'db'],
	api: ['api', 'services', 'domain', 'db', 'other'],
	ui: ['ui', 'other'],
	features: ['features', 'ui', 'domain', 'other'],
	pages: ['pages', 'features', 'ui', 'domain', 'services', 'db', 'api', 'other'],
	other: ['other', 'domain', 'ui', 'features', 'services', 'db', 'api']
};
const targetLayer = (spec, fromRel) => {
	let s = spec.replace(/^#lib\//, 'src/lib/').replace(/^\$lib\//, 'src/lib/');
	if (s.startsWith('.')) {
		const parts = fromRel.split('/').slice(0, -1);
		for (const seg of s.split('/')) {
			if (seg === '..') parts.pop();
			else if (seg !== '.') parts.push(seg);
		}
		s = parts.join('/');
	}
	if (!s.startsWith('src/')) return null; // external package
	return layerOf(s.endsWith('/') ? s : s + '/');
};

let failures = 0;
for (const file of files) {
	const rel = relative(root, file);
	const layer = layerOf(rel);
	const isSpec = rel.includes('.spec.');
	const text = readFileSync(file, 'utf8');
	for (const m of text.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
		const spec = m[1];
		if (layer === 'domain' && !isSpec && !spec.startsWith('.') && !spec.startsWith('#lib/domain')) {
			console.error(`DOMAIN NOT PURE: ${rel} imports external '${spec}'`);
			failures++;
			continue;
		}
		const target = targetLayer(spec, rel);
		if (!target) continue;
		if (isSpec && (target === 'db' || target === 'services')) continue;
		// Type-only imports are erased at runtime; they carry shapes, not dependencies.
		if (/import type[^;]*$/.test(text.slice(Math.max(0, m.index - 300), m.index))) continue;
		if (!allowed[layer].includes(target)) {
			console.error(`LAYER: ${rel} (${layer}) must not import ${spec} (${target})`);
			failures++;
		}
	}
}

// Token contrast: measured, both themes, WCAG AA for text (>= 4.5).
const css = readFileSync(join(root, 'src/lib/styles/tokens.css'), 'utf8');
const block = (start) => {
	const i = css.indexOf(start);
	return Object.fromEntries(
		[...css.slice(i, css.indexOf('}', i)).matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [
			m[1],
			m[2]
		])
	);
};
const themes = { light: block("[data-theme='light']"), dark: block("[data-theme='dark']") };
const lum = (hex) => {
	const c = [1, 3, 5]
		.map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
		.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
	return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => {
	const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
};
const pairs = [
	['--tx-1', '--bg'],
	['--tx-1', '--bg-2'],
	['--tx-2', '--bg'],
	['--tx-2', '--bg-2'],
	['--tx-3', '--bg'],
	['--tx-3', '--bg-2'],
	['--brand-accent', '--bg'],
	['--st-move-tx', '--bg-2'],
	['--st-late-tx', '--bg-2'],
	['--st-fail-tx', '--bg-2'],
	['--st-done-tx', '--bg-2'],
	['--on-primary-solid', '--primary-solid']
];
for (const [theme, tokens] of Object.entries(themes)) {
	for (const [fg, bg] of pairs) {
		if (!tokens[fg] || !tokens[bg]) continue;
		const r = ratio(tokens[fg], tokens[bg]);
		console.log(`contrast ${theme} ${fg} on ${bg}: ${r.toFixed(2)}`);
		if (r < 4.5) {
			console.error(`CONTRAST FAIL ${theme} ${fg}/${bg} = ${r.toFixed(2)} < 4.5`);
			failures++;
		}
	}
}
if (failures) {
	console.error(`architecture check: ${failures} failure(s)`);
	process.exit(1);
}
console.log('architecture check: layers + contrast OK');
