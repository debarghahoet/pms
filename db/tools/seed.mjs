// The synthetic seed as files (08 §13.3, §A2; WI-LL-07), for `wrangler d1 execute --file` after the migrations.
//   npm run db:seed                         writes dist/seed/: seed-plain.sql, seed-content.sql if a KEK is set, people/
//   npm run db:seed -- --as-of 2027-01-05   another "today" for the seed (2026-10-01 to 2027-03-15); with none, today's IST date when
//                                           it is in that range, else the seed's default. The demo is read against the real clock, so it
//                                           has to be seeded on the day it is shown: meetings, goals and reviews are all dated from it.
//   npm run db:seed -- --people-only        a brand-new workspace: departments and people only, no goals, targets, 1:1s, feedback, reviews or cycles
//   npm run db:seed -- --admins-only        the company, settings and the five People Operations and Leadership personas only, for a staging that
//                                           will hold real people imported from Keka (seed-content.sql then holds just the data key)
//   npm run db:seed -- --require-content    fails if CONTENT_KEK_V<n> and KEK_CURRENT are not in the environment
//   npm run db:seed -- --pilot --pilot-bulk  also the fuller demo: every other member of Tech, Product and Marketing (seed-pilot-bulk.sql)
//   npm run db:seed -- --pilot              the KPI-and-feedback pilot's demo layer as well (pilot branch only): seed-pilot.sql, sealed, applied
//                                           after the other two. Needs the content key. The default seed is unchanged without it.
//   npm run db:seed:local                   writes the files, then applies them to the local staging copy
// Both SQL files are idempotent (a second run writes nothing) and start with a guard that aborts the whole file on
// any database holding a person outside the seed's domain: staging and local only. Only CI applies them to
// staging (D70). seed-content.sql is sealed with the current KEK from the environment and needs the plain file
// applied first; without a KEK it is not written, and a stale copy is removed.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { COMPANY_SETTINGS_SEED } from '@pms/contracts/config';
import { readSources } from '../../tools/config-load.ts';
import { dataKeyMarker, writeAdmins } from '../seed/admins.ts';
import { buildSeed } from '../seed/build.ts';
import { pilotBulkStatements, pilotStatements } from '../seed/pilot-sql.ts';
import { EARLIEST_AS_OF, LATEST_AS_OF } from '../seed/org.ts';
import { currentKek, seedSealer } from '../seed/seal.ts';
import { seedSql, SYNTHETIC_ONLY_GUARD, tierStatements } from '../seed/sql.ts';
import { executeLocalFile, repoRoot } from './lib.mjs';

const { values } = parseArgs({
  options: {
    out: { type: 'string', default: 'dist/seed' },
    'as-of': { type: 'string' },
    'require-content': { type: 'boolean', default: false },
    'apply-local': { type: 'boolean', default: false },
    'people-only': { type: 'boolean', default: false },
    'admins-only': { type: 'boolean', default: false },
    pilot: { type: 'boolean', default: false },
    'pilot-bulk': { type: 'boolean', default: false },
  },
});

if (values['admins-only'] && (values.pilot || values['pilot-bulk'] || values['people-only'])) {
  console.error('seed: --admins-only goes on its own: it writes no pilot layer and no other people');
  process.exit(1);
}
const out = resolve(repoRoot, values.out);
mkdirSync(join(out, 'people'), { recursive: true });
/** Today's date in IST (UTC+05:30), when the seed supports it: the demo's "today" is the day it is built, unless one was asked for. */
const todayIst = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const asOf = values['as-of'] ?? (todayIst >= EARLIEST_AS_OF && todayIst <= LATEST_AS_OF ? todayIst : undefined);
// admins-only is read against real people and the real clock, so its day is today whatever the demo's range is
const seed = values['admins-only']
  ? { asOf: values['as-of'] ?? todayIst, ops: writeAdmins().ops, files: [] }
  : await buildSeed({ sources: readSources(repoRoot), ...(asOf ? { asOf } : {}), ...(values['people-only'] ? { peopleOnly: true } : {}) });

const write = (name, lines) => {
  writeFileSync(join(out, name), `${lines.join('\n')}\n`);
  console.log(`${join(values.out, name)}: ${lines.length} statements`);
  return join(out, name);
};

const files = [write('seed-plain.sql', await seedSql(seed, 'plain'))];
const kek = currentKek(process.env);
const contentPath = join(out, 'seed-content.sql');
if (kek) {
  const at = `${seed.asOf}T03:30:00.000Z`; // 09:00 IST on the as-of day
  const sealedOps = values['admins-only'] ? [dataKeyMarker(seed.asOf)] : seed.ops;
  const sealer = await seedSealer(kek, sealedOps, COMPANY_SETTINGS_SEED.calendar.performanceYearStartMonth, at);
  files.push(write('seed-content.sql', [SYNTHETIC_ONLY_GUARD, ...sealer.header, ...(await tierStatements(seed.ops, 'content', sealer.seal))]));
} else {
  rmSync(contentPath, { force: true });
  if (values['require-content']) {
    console.error('seed: --require-content, but CONTENT_KEK_V<n> and KEK_CURRENT are not set');
    process.exit(1);
  }
  console.log('seed-content.sql: not written (no CONTENT_KEK_V<n> and KEK_CURRENT in the environment)');
}
const pilotPath = join(out, 'seed-pilot.sql');
if (values.pilot) {
  if (!kek) {
    console.error('seed: --pilot needs CONTENT_KEK_V<n> and KEK_CURRENT: the pilot layer is sealed text');
    process.exit(1);
  }
  files.push(write('seed-pilot.sql', await pilotStatements(seed, kek)));
  // the fuller demo (pilot-bulk.ts): every other member of the three teams, after the curated layer
  if (values['pilot-bulk']) files.push(write('seed-pilot-bulk.sql', await pilotBulkStatements(seed, kek)));
} else {
  rmSync(pilotPath, { force: true });
}
for (const f of seed.files) writeFileSync(join(out, 'people', f.name), f.text);
if (seed.files.length > 0) console.log(`${join(values.out, 'people')}: ${seed.files.map((f) => f.name).join(', ')}`);

if (values['apply-local']) {
  for (const file of files) {
    executeLocalFile(file);
    console.log(`applied to the local staging copy: ${file}`);
  }
}
