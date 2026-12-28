// Staging only: gives every Keka-linked person on the pilot staging site a generic name and an example.test address
// (owner, 28 Dec: staging shows no names from Keka). A later Keka import matches people by Keka id and changes only their
// department and manager, so the names stay; run this again after an import to name the newcomers. Then rerun
// tools/pilot-staging-personas.mjs --put, since the demo buttons find people by address.
//   node tools/pilot-staging-generic-names.mjs [--apply]
// Prints only counts per generic label, never a name or an address from Keka.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { PILOT_CONFIG, readStaging, repoRoot } from './pilot-staging.mjs';
import { genericNames, isGeneric } from './pilot-staging-names.ts';
import { pickPersonas } from './pilot-staging-pick.ts';

const { values } = parseArgs({ options: { apply: { type: 'boolean', default: false } } });
const TODAY = `date('now', '+330 minutes')`;
const people = readStaging(`SELECT p.id, p.display_name AS name, p.work_email AS email, d.name AS departmentName,
  EXISTS (SELECT 1 FROM org_unit_head h WHERE h.org_unit_id = p.department_id AND h.head_person_id = p.id AND h.valid_to IS NULL) AS isHead,
  (SELECT r.manager_person_id FROM reporting_line r WHERE r.person_id = p.id AND r.kind = 'primary' AND r.voided_at IS NULL
     AND r.valid_from <= ${TODAY} AND (r.valid_to IS NULL OR r.valid_to > ${TODAY}) LIMIT 1) AS managerId,
  (SELECT count(*) FROM reporting_line r WHERE r.manager_person_id = p.id AND r.kind = 'primary' AND r.voided_at IS NULL
     AND r.valid_from <= ${TODAY} AND (r.valid_to IS NULL OR r.valid_to > ${TODAY})) AS reports
  FROM person p LEFT JOIN org_unit d ON d.id = p.department_id AND d.kind = 'department'
  WHERE p.hr_system_id IS NOT NULL`).map((p) => ({ ...p, isHead: p.isHead === 1 }));
// No recorded head (the import records none): the top of the team's tree, as the demo buttons choose it.
const heads = new Set(pickPersonas(people).flatMap((pick) => (pick.slot.endsWith('_head') && pick.person !== undefined ? [pick.person.id] : [])));
for (const p of people) p.isHead ||= heads.has(p.id);

const renames = genericNames(people);
const byLabel = new Map();
for (const r of renames) {
  const label = r.name.replace(/ \d+$/, '');
  byLabel.set(label, (byLabel.get(label) ?? 0) + 1);
}
console.log(`Keka-linked people: ${people.length}; already generic: ${people.filter(isGeneric).length}; to rename: ${renames.length}`);
for (const [label, n] of [...byLabel].sort()) console.log(`  ${label}: ${n}`);
if (!values.apply || renames.length === 0) process.exit(0);

const quote = (s) => `'${s.replace(/'/g, "''")}'`;
const sql = renames
  .map(
    (r) =>
      `UPDATE person SET display_name = ${quote(r.name)}, work_email = ${quote(r.email)}, version = version + 1, ` +
      `updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ${quote(r.id)} AND hr_system_id IS NOT NULL;`,
  )
  .join('\n');
const dir = mkdtempSync(join(tmpdir(), 'pilot-names-'));
try {
  const file = join(dir, 'rename.sql');
  writeFileSync(file, `${sql}\n`, { mode: 0o600 });
  const res = spawnSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--remote', '--config', PILOT_CONFIG, '--yes', '--file', file], {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  });
  if (res.status !== 0) {
    // the statements hold only generic names, so wrangler's complaint is safe to show
    console.error(`wrangler d1 execute failed (${res.status ?? res.signal})\n${(res.stderr ?? "").split("\n").slice(-6).join("\n")}`);
    process.exit(1);
  }
  console.log(`renamed ${renames.length}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
