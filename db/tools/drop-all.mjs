// Empties a D1 database: writes the SQL that drops every trigger, view and table the migrations made.
//   wrangler d1 execute <db> --json --command "SELECT type, name, tbl_name, sql FROM sqlite_master" > objects.json
//   node db/tools/drop-all.mjs objects.json > drop.sql
// Used by seed-staging's opt-in "wipe staging" run (D70: only CI writes to a remote database), so the seed can be
// applied to a fresh database. d1_migrations is dropped too, so the migrations apply again from 0000.
// Order matters:
//   1. triggers first: the append-only triggers (0001, 0002) RAISE on DELETE, and a cascade from a dropped parent
//      would fire them;
//   2. views;
//   3. tables, children before parents (found from `REFERENCES <table>` in each CREATE sql), so no table is dropped
//      while another still points at it. On a reference cycle the rest go in name order.
// The file is a plain list of statements. It must not rely on running as one transaction; the PRAGMA is a backstop.
// Names beginning sqlite_ or _cf_ are the engine's and D1's own, and are left alone. Any other name that is not a
// plain identifier is refused. Indexes go with their tables.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PLAIN_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const REFERENCES = /\bREFERENCES\s+(`[^`]+`|"[^"]+"|\[[^\]]+\]|[A-Za-z_][A-Za-z0-9_]*)/gi;

/** True for D1's and SQLite's own objects, which are never dropped. */
export const isInternal = (name) => name.startsWith('sqlite_') || name.startsWith('_cf_');

const unquote = (id) => (/^[`"[]/.test(id) ? id.slice(1, -1) : id);
const quote = (name) => `"${name}"`;

/** The `results` rows of `wrangler d1 execute --json` (an array of result objects), or an array of rows itself. */
export function objectsFromJson(json) {
  if (!Array.isArray(json)) throw new Error('drop-all: expected the JSON array that `wrangler d1 execute --json` prints');
  return json.flatMap((entry) => (entry && Array.isArray(entry.results) ? entry.results : [entry]));
}

/** The user tables of a listing, in the order they can be dropped: every table before the tables it references. */
export function tableDropOrder(tables) {
  const byLower = new Map(tables.map((t) => [t.name.toLowerCase(), t.name]));
  const referencers = new Map(tables.map((t) => [t.name, new Set()])); // parent -> the tables that point at it
  for (const t of tables) {
    for (const m of String(t.sql ?? '').matchAll(REFERENCES)) {
      const parent = byLower.get(unquote(m[1]).toLowerCase());
      if (parent && parent !== t.name) referencers.get(parent).add(t.name);
    }
  }
  const left = new Set(tables.map((t) => t.name));
  const order = [];
  while (left.size > 0) {
    const ready = [...left].filter((n) => [...referencers.get(n)].every((r) => !left.has(r))).sort();
    if (ready.length === 0) {
      order.push(...[...left].sort()); // a cycle: nothing left is free, so take the rest in a stable order
      break;
    }
    for (const n of ready) {
      order.push(n);
      left.delete(n);
    }
  }
  return order;
}

/** The SQL file, one statement a line, from the rows of `SELECT type, name, tbl_name, sql FROM sqlite_master`. */
export function dropAllSql(objects) {
  const kept = { trigger: [], view: [], table: [] };
  for (const o of objects) {
    if (typeof o?.name !== 'string' || !(o.type in kept) || isInternal(o.name)) continue;
    if (!PLAIN_NAME.test(o.name)) throw new Error(`drop-all: refusing ${o.type} name ${JSON.stringify(o.name.slice(0, 60))}`);
    kept[o.type].push(o);
  }
  return [
    'PRAGMA defer_foreign_keys = on;',
    ...kept.trigger.map((o) => o.name).sort().map((n) => `DROP TRIGGER IF EXISTS ${quote(n)};`),
    ...kept.view.map((o) => o.name).sort().map((n) => `DROP VIEW IF EXISTS ${quote(n)};`),
    ...tableDropOrder(kept.table).map((n) => `DROP TABLE IF EXISTS ${quote(n)};`),
  ].join('\n') + '\n';
}

/** The names of the user tables in a listing (the workflow's after-the-wipe check). */
export function userTables(objects) {
  return objects.filter((o) => o?.type === 'table' && typeof o.name === 'string' && !isInternal(o.name)).map((o) => o.name);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [file, flag] = process.argv.slice(2);
  try {
    if (!file) throw new Error('usage: drop-all.mjs <objects.json> [--list-tables]');
    const objects = objectsFromJson(JSON.parse(readFileSync(file, 'utf8')));
    process.stdout.write(flag === '--list-tables' ? userTables(objects).map((n) => `${n}\n`).join('') : dropAllSql(objects));
  } catch (e) {
    process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`);
    process.exitCode = 1;
  }
}
