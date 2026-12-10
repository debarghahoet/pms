// Test 4c (08 §A4.1a): the persona picker and the staging banner are in the staging build only.
// - `production` (npm run check, deploy-prod): the built SPA must contain neither marker.
// - `staging` (deploy-staging): it must contain both, so the check can't pass because a marker changed.
// The markers: every staging-only root element carries `data-staging-only`, and the banner reads
// "Staging — synthetic data". The staging build is `npm run build -- --mode staging`.
// Usage, after a build: node tools/check-spa-build.mjs production|staging
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

const DIST = 'dist/spa';
const TEXT = new Set(['.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.svg', '.txt', '.map']);
const MARKERS = [
  { name: 'the data-staging-only attribute', pattern: /data-staging-only/ },
  { name: "the staging banner's text", pattern: /synthetic data/i },
];

const mode = process.argv[2];
if (mode !== 'production' && mode !== 'staging') {
  console.error('Usage: node tools/check-spa-build.mjs production|staging');
  process.exit(2);
}
if (!existsSync(join(DIST, 'index.html'))) {
  console.error(`${DIST}/index.html is missing. Build the SPA first.`);
  process.exit(1);
}

function* files(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) yield* files(path);
    else yield path;
  }
}

const hits = new Map(MARKERS.map((marker) => [marker.name, []]));
let checked = 0;
for (const path of files(DIST)) {
  if (!TEXT.has(extname(path))) continue;
  checked += 1;
  const text = readFileSync(path, 'utf8');
  for (const marker of MARKERS) if (marker.pattern.test(text)) hits.get(marker.name).push(relative(DIST, path));
}

// 11 §13.1: the cascade layers' order is declared first in every stylesheet, so the first one the page links sets it (the kit's
// chunk is linked before the entry's index.css, and a file that opened with `@layer components` would put components lowest).
const LAYER_ORDER = '@layer reset, tokens, base, components;';
const unordered = [...files(DIST)].filter((path) => extname(path) === '.css' && !readFileSync(path, 'utf8').startsWith(LAYER_ORDER));
if (unordered.length > 0) {
  console.error(`These stylesheets don't open with the layer order (${LAYER_ORDER}): ${unordered.map((path) => relative(DIST, path)).join(', ')}`);
  process.exit(1);
}

if (mode === 'production') {
  const leaks = [...hits].filter(([, where]) => where.length > 0);
  if (leaks.length > 0) {
    for (const [name, where] of leaks) console.error(`Production's SPA build contains ${name}: ${where.join(', ')}`);
    console.error('Staging-only code must sit behind import.meta.env.MODE === \'staging\' at its use site (08 §A4.1a).');
    process.exit(1);
  }
  console.log(`Production's SPA build has no persona picker and no staging banner (${checked} files checked).`);
} else {
  const missing = [...hits].filter(([, where]) => where.length === 0).map(([name]) => name);
  if (missing.length > 0) {
    console.error(`The staging SPA build lacks ${missing.join(' and ')}. Was it built with --mode staging?`);
    process.exit(1);
  }
  console.log(`The staging SPA build has the persona picker's and the banner's markers (${checked} files checked).`);
}
