// npm run db:generate -- <name>: the one way to change the schema (08 §13.1, D70).
//  1. `drizzle-kit generate --name=<name>`: tables, CHECKs and indexes from db/schema.
//  2. WITHOUT ROWID added to that file's CREATE TABLE statements for the tables db/schema marks.
//  3. A version trigger (08 §3.14, LL-02) for every table with a `version` column that lacks one, written
//     to a new custom migration. New tables get theirs; so does a table drizzle-kit rebuilt, since a
//     rebuild drops a table's triggers. A rebuilt table's rule triggers are not re-created: the run
//     stops and names them, to be re-created by hand (`npm run db:sql -- <name>` makes the file).
//  4. Checks on an in-memory apply, then db/expected-schema.json from a fresh local D1 (`db:snapshot`).
// Forward-only (08 §13.1): applied migration files are never edited; only files this run created are.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { addWithoutRowid, BREAKPOINT, versionTriggerName, versionTriggerSql } from '../migrations.ts';
import { applyInMemory, listMigrations, migrationsDir, readMigration, run } from './lib.mjs';

const name = process.argv[2];
if (!name || !/^[a-z][a-z0-9_]*$/.test(name)) {
  console.error('Usage: npm run db:generate -- <name>   (lower_snake_case, describing the change)');
  process.exit(2);
}

const triggerNames = (db) => new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'").all().map((r) => r.name));
const versionedTables = (db) =>
  db
    .prepare("SELECT m.name AS name FROM sqlite_master m, pragma_table_info(m.name) p WHERE m.type = 'table' AND p.name = 'version'")
    .all()
    .map((r) => r.name)
    .filter((t) => !t.startsWith('sqlite_'))
    .sort();
const isVersionTrigger = (trigger) => /^trg_[a-z0-9_]+_version$/.test(trigger);

const beforeFiles = listMigrations();
const beforeTriggers = triggerNames(applyInMemory());

run('npx', ['drizzle-kit', 'generate', `--name=${name}`]);
const created = listMigrations().filter((f) => !beforeFiles.includes(f));

const { WITHOUT_ROWID } = await import('../schema/index.ts');
for (const file of created) {
  const { text, patched } = addWithoutRowid(readMigration(file), WITHOUT_ROWID);
  if (patched.length > 0) {
    writeFileSync(join(migrationsDir, file), text);
    console.log(`${file}: WITHOUT ROWID on ${patched.join(', ')}`);
  }
}

let db = applyInMemory();
const lost = [...beforeTriggers].filter((t) => !isVersionTrigger(t) && !triggerNames(db).has(t));
if (lost.length > 0) {
  console.error(`drizzle-kit rebuilt a table and dropped its rule triggers: ${lost.join(', ')}.`);
  console.error('Re-create them in a custom migration (npm run db:sql -- <name>), then run db:generate again.');
  process.exit(1);
}

const present = triggerNames(db);
const missing = versionedTables(db).filter((t) => !present.has(versionTriggerName(t)));
if (missing.length > 0) {
  const before = listMigrations();
  run('npx', ['drizzle-kit', 'generate', '--custom', '--name=version_triggers']);
  const [file, ...more] = listMigrations().filter((f) => !before.includes(f));
  if (!file || more.length > 0) throw new Error('expected drizzle-kit to create exactly one custom migration');
  const header = '-- Version triggers (08 §3.14, LL-02), written by npm run db:generate (db/tools/generate.mjs). Do not edit.\n';
  writeFileSync(join(migrationsDir, file), `${header}${missing.map(versionTriggerSql).join(`\n${BREAKPOINT}\n`)}\n`);
  console.log(`${file}: version triggers on ${missing.length} tables`);
}

db = applyInMemory();
const problems = [];
const triggers = new Map(db.prepare("SELECT name, tbl_name, sql FROM sqlite_master WHERE type = 'trigger'").all().map((r) => [r.name, r]));
const versioned = versionedTables(db);
for (const t of versioned) {
  const trg = triggers.get(versionTriggerName(t));
  if (!trg) problems.push(`no version trigger on ${t}`);
  else if (trg.sql !== versionTriggerSql(t).replace(/;$/, '')) problems.push(`${trg.name} is not the generated trigger`);
}
for (const [trigger, row] of triggers) {
  if (isVersionTrigger(trigger) && !versioned.includes(row.tbl_name)) problems.push(`${trigger} is on a table without a version column`);
}
for (const row of db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table'").all()) {
  if (row.name.startsWith('sqlite_')) continue;
  const marked = /\)\s*WITHOUT\s+ROWID\s*$/i.test(row.sql);
  if (marked !== WITHOUT_ROWID.has(row.name)) problems.push(`${row.name}: WITHOUT ROWID is ${marked ? 'set' : 'missing'}, db/schema says otherwise`);
}
if (problems.length > 0) {
  for (const p of problems) console.error(p);
  process.exit(1);
}
console.log(`Checked: ${versioned.length} version triggers, ${WITHOUT_ROWID.size} WITHOUT ROWID tables.`);

run('node', ['--disable-warning=ExperimentalWarning', 'db/tools/schema.mjs', 'snapshot']);
