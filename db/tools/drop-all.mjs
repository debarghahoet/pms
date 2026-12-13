// Empties a D1 database: writes the SQL that drops every trigger, view and table the migrations made.
//   wrangler d1 execute <db> --json --command "SELECT type, name, tbl_name, sql FROM sqlite_master" > objects.json
//   node db/tools/drop-all.mjs objects.json > drop.sql
// Used by seed-staging's opt-in "wipe staging" run (D70: only CI writes to a remote database), so the seed can be
// applied to a fresh database. d1_migrations is dropped too, so the migrations apply again from 0000.
//
// D1 enforces foreign keys and runs each statement of a remote file in its own implicit transaction ("D1 runs every
// query inside an implicit transaction", D1 foreign-key docs). `PRAGMA defer_foreign_keys` therefore lasts one
// statement, so the file uses none and must be valid statement by statement: no DROP TABLE may leave a row pointing
// at a table that is gone. (13 Dec: the first remote run failed on exactly that, at "assignment"; the local proof had
// run the file as one transaction, where the deferral covered everything.)
// Order:
//   1. triggers: the append-only triggers (0001, 0002) RAISE on DELETE and UPDATE;
//   2. views;
//   3. ring breaks: tables that point at each other in a ring (programme <-> programme_version, assignment ->
//      outcome -> assignment, ...) have no safe drop order, so each nullable foreign-key column inside a ring is set
//      to NULL first. If the NOT NULL columns alone still form a ring, nothing is written and the run stops;
//   4. tables, children before parents. A table's references to itself are fine: its DROP deletes all of its rows in
//      one statement, and foreign keys are checked when that statement ends.
// Names beginning sqlite_ or _cf_ are the engine's and D1's own, and are left alone. Any other table, trigger, view
// or ring-column name that is not a plain identifier is refused. Indexes go with their tables.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PLAIN_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const IDENT = String.raw`(?:\x60[^\x60]+\x60|"[^"]+"|\[[^\]]+\]|[A-Za-z_][A-Za-z0-9_]*)`;
const LEADING_IDENT = new RegExp(String.raw`^(${IDENT})\s*`);
const CONSTRAINT_NAME = new RegExp(String.raw`^CONSTRAINT\s+${IDENT}\s*`, 'i');
const TABLE_FOREIGN_KEY = new RegExp(String.raw`^FOREIGN\s+KEY\s*\(([^)]*)\)\s*REFERENCES\s+(${IDENT})`, 'i');
const TABLE_PRIMARY_KEY = /^PRIMARY\s+KEY\s*\(([^)]*)\)/i;
const COLUMN_REFERENCES = new RegExp(String.raw`\bREFERENCES\s+(${IDENT})`, 'i');

/** True for D1's and SQLite's own objects, which are never dropped. */
export const isInternal = (name) => name.startsWith('sqlite_') || name.startsWith('_cf_');

const unquote = (id) => (/^[`"[]/.test(id) ? id.slice(1, -1) : id);
const quote = (name) => `"${name}"`;
const plain = (kind, name) => {
  if (!PLAIN_NAME.test(name)) throw new Error(`drop-all: refusing ${kind} name ${JSON.stringify(String(name).slice(0, 60))}`);
  return name;
};

/** The definitions inside CREATE TABLE's outer brackets, split at the commas that are not inside brackets or quotes. */
function definitionParts(sql) {
  const s = String(sql ?? '');
  const start = s.indexOf('(');
  if (start < 0) return [];
  const parts = [];
  let depth = 0;
  let closer = null;
  let cur = '';
  for (let i = start + 1; i < s.length; i++) {
    const ch = s[i];
    if (closer) {
      cur += ch;
      if (ch === closer) closer = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') closer = ch;
    else if (ch === '[') closer = ']';
    else if (ch === '(') depth++;
    else if (ch === ')') {
      if (depth === 0) return [...parts, cur.trim()].filter(Boolean);
      depth--;
    } else if (ch === ',' && depth === 0) {
      parts.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  throw new Error('drop-all: a CREATE TABLE statement has unbalanced brackets');
}

/** A column definition without its bracketed parts (CHECK, DEFAULT, type sizes) and string literals. */
function outerText(def) {
  let out = '';
  let depth = 0;
  let inString = false;
  for (const ch of def) {
    if (inString) {
      if (ch === "'") inString = false;
      continue;
    }
    if (ch === "'") inString = true;
    else if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (depth === 0) out += ch;
  }
  return out;
}

/**
 * The foreign keys of one CREATE TABLE statement, and which columns are NOT NULL.
 * A column counts as NOT NULL if its own definition says NOT NULL or PRIMARY KEY, or a table PRIMARY KEY names it.
 * When unsure, a column counts as NOT NULL: that can only make the tool refuse, never write a wrong file.
 */
export function tableShape(sql) {
  const foreignKeys = [];
  const notNull = new Set();
  for (const part of definitionParts(sql)) {
    const def = part.replace(CONSTRAINT_NAME, '');
    const fk = def.match(TABLE_FOREIGN_KEY);
    if (fk) {
      foreignKeys.push({ columns: fk[1].split(',').map((c) => unquote(c.trim())), parent: unquote(fk[2]) });
      continue;
    }
    const pk = def.match(TABLE_PRIMARY_KEY);
    if (pk) {
      for (const c of pk[1].split(',')) notNull.add(unquote(c.trim().split(/\s+/)[0]).toLowerCase());
      continue;
    }
    if (/^(UNIQUE|CHECK)\b/i.test(def) || def !== part) continue; // other table constraints
    const lead = def.match(LEADING_IDENT);
    if (!lead) continue;
    const column = unquote(lead[1]);
    const rest = outerText(def.slice(lead[0].length));
    if (/\bNOT\s+NULL\b|\bPRIMARY\s+KEY\b/i.test(rest)) notNull.add(column.toLowerCase());
    const ref = rest.match(COLUMN_REFERENCES);
    if (ref) foreignKeys.push({ columns: [column], parent: unquote(ref[1]) });
  }
  return { foreignKeys, notNull };
}

/** Strongly connected components (Tarjan): a map from each name to its component number. */
function components(names, parentsOf) {
  const index = new Map();
  const low = new Map();
  const comp = new Map();
  const stack = [];
  const onStack = new Set();
  let next = 0;
  let count = 0;
  const visit = (v) => {
    index.set(v, next);
    low.set(v, next);
    next++;
    stack.push(v);
    onStack.add(v);
    for (const w of parentsOf.get(v) ?? []) {
      if (!index.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v), low.get(w)));
      } else if (onStack.has(w)) low.set(v, Math.min(low.get(v), index.get(w)));
    }
    if (low.get(v) === index.get(v)) {
      let w;
      do {
        w = stack.pop();
        onStack.delete(w);
        comp.set(w, count);
      } while (w !== v);
      count++;
    }
  };
  for (const n of [...names].sort()) if (!index.has(n)) visit(n);
  return comp;
}

/**
 * How to drop the user tables of a listing with foreign keys on, one statement at a time:
 * `breaks` are the ring columns to set to NULL first, `order` drops every table before the tables it references.
 */
export function dropPlan(tables) {
  const byLower = new Map(tables.map((t) => [t.name.toLowerCase(), t.name]));
  const edges = [];
  for (const t of tables) {
    const { foreignKeys, notNull } = tableShape(t.sql);
    for (const fk of foreignKeys) {
      const parent = byLower.get(fk.parent.toLowerCase());
      if (!parent || parent === t.name) continue; // a missing parent cannot block; a self-reference is fine
      edges.push({ child: t.name, parent, columns: fk.columns, nullable: fk.columns.every((c) => !notNull.has(c.toLowerCase())) });
    }
  }
  const parentsOf = new Map();
  for (const e of edges) (parentsOf.get(e.child) ?? parentsOf.set(e.child, new Set()).get(e.child)).add(e.parent);
  const comp = components(tables.map((t) => t.name), parentsOf);

  const breaks = new Map(); // table -> columns set to NULL first
  const referencers = new Map(tables.map((t) => [t.name, new Set()])); // parent -> the tables still pointing at it
  for (const e of edges) {
    if (e.nullable && comp.get(e.child) === comp.get(e.parent)) {
      const cols = breaks.get(e.child) ?? breaks.set(e.child, new Set()).get(e.child);
      for (const c of e.columns) cols.add(plain('column', c));
    } else referencers.get(e.parent).add(e.child);
  }

  const left = new Set(tables.map((t) => t.name));
  const order = [];
  while (left.size > 0) {
    const ready = [...left].filter((n) => [...referencers.get(n)].every((r) => !left.has(r))).sort();
    if (ready.length === 0) {
      throw new Error(`drop-all: no safe drop order; these tables still point at each other through NOT NULL columns: ${[...left].sort().join(', ')}`);
    }
    for (const n of ready) {
      order.push(n);
      left.delete(n);
    }
  }
  return {
    breaks: [...breaks.keys()].sort().map((table) => ({ table, columns: [...breaks.get(table)].sort() })),
    order,
  };
}

/** The user tables of a listing in the order they can be dropped (after the ring breaks). */
export const tableDropOrder = (tables) => dropPlan(tables).order;

/** The SQL file, one statement a line, from the rows of `SELECT type, name, tbl_name, sql FROM sqlite_master`. */
export function dropAllSql(objects) {
  const kept = { trigger: [], view: [], table: [] };
  for (const o of objects) {
    if (typeof o?.name !== 'string' || !(o.type in kept) || isInternal(o.name)) continue;
    kept[o.type].push({ ...o, name: plain(o.type, o.name) });
  }
  const plan = dropPlan(kept.table);
  return [
    ...kept.trigger.map((o) => o.name).sort().map((n) => `DROP TRIGGER IF EXISTS ${quote(n)};`),
    ...kept.view.map((o) => o.name).sort().map((n) => `DROP VIEW IF EXISTS ${quote(n)};`),
    ...plan.breaks.map(({ table, columns }) => `UPDATE ${quote(table)} SET ${columns.map((c) => `${quote(c)} = NULL`).join(', ')};`),
    ...plan.order.map((n) => `DROP TABLE IF EXISTS ${quote(n)};`),
  ].join('\n') + '\n';
}

/** The names of the user tables in a listing (the workflow's after-the-wipe check). */
export function userTables(objects) {
  return objects.filter((o) => o?.type === 'table' && typeof o.name === 'string' && !isInternal(o.name)).map((o) => o.name);
}

/** The `results` rows of `wrangler d1 execute --json` (an array of result objects), or an array of rows itself. */
export function objectsFromJson(json) {
  if (!Array.isArray(json)) throw new Error('drop-all: expected the JSON array that `wrangler d1 execute --json` prints');
  return json.flatMap((entry) => (entry && Array.isArray(entry.results) ? entry.results : [entry]));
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
