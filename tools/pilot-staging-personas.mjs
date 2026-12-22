// Points staging's personas at real, imported people, chosen by the shape of their teams. Run after the Keka import:
//   node tools/pilot-staging-personas.mjs [--put] [--secrets-dir <dir>]
// Writes pms-progress/.pilot-secrets/PERSONA_EMAILS (private) and prints only each slot and how many reports the choice has, never who.
// --put also sets it as the pilot Worker's PERSONA_EMAILS secret.
import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { IMPORTED_PEOPLE_SQL } from '../db/seed/pilot-demo-sql.ts';
import { putSecret, readStaging, secretsDir } from './pilot-staging.mjs';
import { personaEmailsJson, pickPersonas } from './pilot-staging-pick.ts';

const { values } = parseArgs({ options: { put: { type: 'boolean', default: false }, 'secrets-dir': { type: 'string' } } });

const picks = pickPersonas(readStaging(IMPORTED_PEOPLE_SQL).map((p) => ({ ...p, isHead: p.isHead === 1 })));
for (const p of picks) console.log(`${p.slot} → ${p.person === undefined ? 'none' : `chosen (${p.reports} reports)`}`);
if (picks.every((p) => p.person === undefined)) {
  console.error('pilot-staging-personas: nobody to choose. Is the Keka import done on staging?');
  process.exit(1);
}
const json = personaEmailsJson(picks);
const file = join(secretsDir(values['secrets-dir']), 'PERSONA_EMAILS');
writeFileSync(file, json, { mode: 0o600 });
chmodSync(file, 0o600); // the mode above applies only to a new file
console.log(`written: ${file}`);
if (values.put) putSecret('PERSONA_EMAILS', json);
