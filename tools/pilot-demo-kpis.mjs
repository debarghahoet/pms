// Demo KPIs and check-ins (no ratings, self feedback or notifications) for the real people staging imported from Keka:
//   node tools/pilot-demo-kpis.mjs --out <file.sql> [--as-of 2026-12-23] [--secrets-dir <dir>]
// Reads staging's people (ids, department names, managers), writes the SQL to --out and prints counts only. It does not apply it:
//   npx wrangler d1 execute DB --remote --config apps/pms-web/wrangler.pilot.toml --yes --file <file.sql>
// Seals with CONTENT_KEK_V1 from the secret folder, which must be the pilot Worker's. Insert-only: a second run adds nothing already there.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { IMPORTED_PEOPLE_SQL, pilotDemoStatements } from '../db/seed/pilot-demo-sql.ts';
import { currentKek } from '../db/seed/seal.ts';
import { readStaging, secretsDir } from './pilot-staging.mjs';

const { values } = parseArgs({ options: { out: { type: 'string' }, 'as-of': { type: 'string' }, 'secrets-dir': { type: 'string' } } });
if (!values.out) {
  console.error('pilot-demo-kpis: --out <file.sql> is required');
  process.exit(1);
}
const kek = currentKek({ CONTENT_KEK_V1: readFileSync(join(secretsDir(values['secrets-dir']), 'CONTENT_KEK_V1'), 'utf8'), KEK_CURRENT: '1' });
const asOf = values['as-of'] ?? new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const { statements, counts } = await pilotDemoStatements(readStaging(IMPORTED_PEOPLE_SQL), asOf, kek);
if (counts.kpis === 0) {
  console.error('pilot-demo-kpis: no imported people in Tech, Product or Marketing. Is the Keka import done on staging?');
  process.exit(1);
}
writeFileSync(resolve(values.out), `${statements.join('\n')}\n`, { mode: 0o600 });
console.log(`people ${counts.people}, departments ${counts.departments}, KPIs ${counts.kpis} (assigned ${counts.assigned}, own ${counts.own}), check-ins ${counts.checkins}`);
console.log(`${statements.length} statements written to ${resolve(values.out)}`);
