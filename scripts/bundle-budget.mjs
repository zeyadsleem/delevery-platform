// Bundle size report + budget gate.
//
// Run after a build (`pnpm analyze` builds with the visualizer enabled and
// then runs this; `pnpm bundle:budget` re-checks the last build). Scans the
// adapter-cloudflare client output (or the Alchemy dist/ as a fallback),
// prints the largest JS/CSS assets with gzip sizes, and fails when total
// client JS gzip exceeds the budget. Raise the budget deliberately, in the
// same commit that grows the bundle, so growth is reviewed not accidental.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

const BUDGET_JS_GZIP_KB = Number(process.env.BUNDLE_BUDGET_JS_GZIP_KB ?? 350);
const CANDIDATES = ['.svelte-kit/cloudflare', 'dist/client', 'build'];

const root = CANDIDATES.find((dir) => existsSync(dir));
if (!root) {
	console.error(`bundle-budget: no build output found in ${CANDIDATES.join(', ')} — build first`);
	process.exit(1);
}

function walk(dir) {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		return entry.isDirectory() ? walk(path) : [path];
	});
}

const assets = walk(root)
	.filter((path) => /\.(js|css)$/.test(path))
	.map((path) => {
		const bytes = readFileSync(path);
		return {
			path: relative(root, path),
			kb: statSync(path).size / 1024,
			gzipKb: gzipSync(bytes).length / 1024,
			isJs: path.endsWith('.js')
		};
	})
	.sort((a, b) => b.gzipKb - a.gzipKb);

const jsGzipKb = assets.filter((a) => a.isJs).reduce((sum, a) => sum + a.gzipKb, 0);
const cssGzipKb = assets.filter((a) => !a.isJs).reduce((sum, a) => sum + a.gzipKb, 0);

console.log(`bundle-budget: ${root} — ${assets.length} JS/CSS assets`);
for (const asset of assets.slice(0, 15)) {
	console.log(
		`  ${asset.gzipKb.toFixed(1).padStart(8)} kB gzip  ${asset.kb.toFixed(1).padStart(8)} kB  ${asset.path}`
	);
}
console.log(`  total JS  ${jsGzipKb.toFixed(1)} kB gzip (budget ${BUDGET_JS_GZIP_KB} kB)`);
console.log(`  total CSS ${cssGzipKb.toFixed(1)} kB gzip`);

if (jsGzipKb > BUDGET_JS_GZIP_KB) {
	console.error(
		`bundle-budget: FAIL — client JS is ${(jsGzipKb - BUDGET_JS_GZIP_KB).toFixed(1)} kB gzip over budget. ` +
			'Open stats.html (pnpm analyze) to see what grew.'
	);
	process.exit(1);
}
console.log('bundle-budget: OK');
