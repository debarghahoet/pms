// npm run config:check — YAML → JSON for every reviewed definition in config/, validation layers 1–3 (08 §4.10),
// then dist/config/*.json with a sha256 per definition. Any failure prints one line per issue and exits 1, and no
// output is left behind, so a stale bundle can't be shipped. No YAML parser runs in the app (08 §2.3).
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildOutputs, checkSources, formatIssue, readSources } from './config-load.ts';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(repoRoot, 'dist', 'config');

rmSync(outDir, { recursive: true, force: true });
const sources = readSources(repoRoot);
const { sets, issues } = checkSources(sources);

if (issues.length > 0) {
  for (const i of issues) process.stderr.write(`${formatIssue(i)}\n`);
  process.stderr.write(`config:check failed: ${issues.length} issue${issues.length === 1 ? '' : 's'} in ${sources.length} files.\n`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
for (const [name, content] of Object.entries(buildOutputs(sets))) {
  writeFileSync(join(outDir, name), `${JSON.stringify(content, null, 2)}\n`);
}
process.stdout.write(
  `config:check passed: ${sets.programmes.length} programmes and ${sets.ratingDefinitions.length} rating definition, layers 1–3; wrote dist/config/.\n`,
);
