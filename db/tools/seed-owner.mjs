// The owner's demo history, as files for `wrangler d1 execute --file` (db/seed/owner-demo.ts). Staging only, and only CI applies them (D70).
//   node db/tools/seed-owner.mjs --print as-of      the query CI runs first: the day the staging seed was made for (a date)
//   node db/tools/seed-owner.mjs --print owners     the query CI runs first: how many owner accounts the database holds (a count)
//   node db/tools/seed-owner.mjs --env staging --database pms-staging --as-of 2026-12-10 --owners 1 --out dist/owner
//                                                   writes owner-plain.sql and owner-content.sql (sealed with the current KEK from the environment)
// Offline: it never reaches a database. It refuses any target but the staging environment's pms-staging, as apps/pms-web/wrangler.toml names them. Neither the
// files nor this output hold an address, a name or an id of the owner: the files read the owner from the database when they run. Output is counts only.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { COMPANY_SETTINGS_SEED } from '@pms/contracts/config';
import { assertStagingTarget, BASE_AS_OF_SQL, buildOwnerDemo, ownerDemoContent, ownerDemoPlain, OWNER_COUNT_SQL } from '../seed/owner-demo.ts';
import { currentKek, seedSealer } from '../seed/seal.ts';
import { repoRoot } from './lib.mjs';

const { values } = parseArgs({
  options: {
    print: { type: 'string' },
    env: { type: 'string' },
    database: { type: 'string' },
    'as-of': { type: 'string' },
    owners: { type: 'string' },
    out: { type: 'string', default: 'dist/owner' },
  },
});

if (values.print !== undefined) {
  if (values.print === 'as-of') console.log(BASE_AS_OF_SQL);
  else if (values.print === 'owners') console.log(OWNER_COUNT_SQL);
  else {
    console.error(`seed-owner: nothing to print for "${values.print}"`);
    process.exit(1);
  }
  process.exit(0);
}

const fail = (message) => {
  console.error(`seed-owner: ${message}`);
  process.exit(1);
};

try {
  assertStagingTarget({ env: values.env ?? '', database: values.database ?? '' }, readFileSync(join(repoRoot, 'apps/pms-web/wrangler.toml'), 'utf8'));
} catch (e) {
  fail(e instanceof Error ? e.message : String(e));
}
const asOf = values['as-of'];
const owners = Number.parseInt(values.owners ?? '', 10);
if (asOf === undefined || !/^\d{4}-\d{2}-\d{2}$/.test(asOf)) fail('--as-of must be a date, YYYY-MM-DD');
if (!Number.isInteger(owners) || owners < 1) fail('--owners must be the number of owner accounts, 1 or more');
const kek = currentKek(process.env);
if (!kek) fail('CONTENT_KEK_V<n> and KEK_CURRENT are not set: the history is sealed text, and half of it would be missing without the key');

const demo = await buildOwnerDemo({ asOf, owners });
const sealer = await seedSealer(kek, demo.ops, COMPANY_SETTINGS_SEED.calendar.performanceYearStartMonth, `${asOf}T03:30:00.000Z`);
const out = resolve(repoRoot, values.out);
mkdirSync(out, { recursive: true });
const write = (name, lines) => {
  writeFileSync(join(out, name), `${lines.join('\n')}\n`);
  console.log(`${join(values.out, name)}: ${lines.length} statements`);
};
write('owner-plain.sql', await ownerDemoPlain(demo));
write('owner-content.sql', await ownerDemoContent(demo, sealer));
console.log(`as-of ${asOf}, ${owners} owner account(s)`);
