// db/expected-schema.json and the check against it (08 §13.1; JOB-10 reads the same file).
//   npm run db:snapshot           a fresh local D1, every migration applied, written to the file
//   npm run db:check              a fresh local D1, every migration applied, compared with the file
//   npm run db:check -- --local   the local D1 that `npm run db:migrate:local` keeps, compared with the file
// "Fresh" is an empty folder under .wrangler/, removed afterwards. Never remote (D70).
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildExpected, diffSchema, SCHEMA_QUERY } from '../expected-schema.ts';
import { applyLocal, queryLocal, repoRoot } from './lib.mjs';

const mode = process.argv[2];
const local = process.argv.includes('--local');
if (mode !== 'snapshot' && mode !== 'check') {
  console.error('Usage: node db/tools/schema.mjs snapshot | check [--local]');
  process.exit(2);
}
if (mode === 'snapshot' && local) {
  console.error('A snapshot is always taken from a fresh apply.');
  process.exit(2);
}

const expectedPath = join(repoRoot, 'db', 'expected-schema.json');
const freshDir = join(repoRoot, '.wrangler', 'db-schema');

let actual;
try {
  if (!local) {
    rmSync(freshDir, { recursive: true, force: true });
    applyLocal(freshDir);
  }
  actual = buildExpected(queryLocal(SCHEMA_QUERY, local ? undefined : freshDir));
} finally {
  if (!local) rmSync(freshDir, { recursive: true, force: true });
}

const c = actual.counts;
const summary =
  `${c.tables} tables (${c.withoutRowid} WITHOUT ROWID), ${c.indexes} indexes (${c.namedIndexes} named, ` +
  `${c.uniqueConstraintIndexes} for UNIQUE constraints), ${c.triggers} triggers (${c.versionTriggers} version, ${c.ruleTriggers} rule)`;

if (mode === 'snapshot') {
  writeFileSync(expectedPath, `${JSON.stringify(actual, null, 2)}\n`);
  console.log(`Wrote db/expected-schema.json: ${summary}.`);
} else {
  const diff = diffSchema(JSON.parse(readFileSync(expectedPath, 'utf8')), actual);
  if (diff.length > 0) {
    for (const d of diff) console.error(d);
    console.error(`db:check failed: ${diff.length} difference(s) from db/expected-schema.json${local ? ' in the local D1' : ''}.`);
    process.exit(1);
  }
  console.log(`db:check passed${local ? ' (local D1)' : ' (fresh local D1)'}: ${summary}.`);
}
