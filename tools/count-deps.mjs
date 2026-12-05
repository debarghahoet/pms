// NFR-17: at most 30 direct runtime dependencies across the repo (LL-30).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const CEILING = 30;
const names = new Set();
function walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry.startsWith('.') || entry === 'dist') continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path);
    else if (entry === 'package.json') {
      for (const name of Object.keys(JSON.parse(readFileSync(path, 'utf8')).dependencies ?? {})) names.add(name);
    }
  }
}
walk('.');
console.log(`Runtime dependencies: ${names.size} of ${CEILING}: ${[...names].sort().join(', ')}`);
if (names.size > CEILING) {
  console.error('Over the NFR-17 ceiling. Adding a dependency needs a CODEOWNERS review.');
  process.exit(1);
}
