// What every schema file uses (08 §3.1, D70). drizzle-kit generates the DDL from these tables, so:
// - every CHECK is a named table constraint, `<table>_<column>` when it is about one column, and D1's
//   message names it ("CHECK constraint failed: person_status");
// - `checks(t)` adds the CHECKs 08 §1.1's conventions imply, read from the columns themselves:
//   enumerations (text with `enum`), booleans (`flag`), `_json` (json_valid) and `_ct` (the envelope's
//   'v1.' prefix, D77), plus /* std */'s three whenever a table has created_at, updated_at and version;
// - `fk('person')` points a foreign key at a table in another schema file without importing that file,
//   so the schema files form no import cycle (dependency-cruiser's no-circular); index.ts registers them;
// - `withoutRowid(table)` records the tables 08 declares WITHOUT ROWID. drizzle-kit can't express it,
//   so `npm run db:generate` adds it to the generated CREATE TABLE (db/tools/generate.mjs), and
//   db/expected-schema.json records it per table.
// A nullable column's CHECK starts `x IS NULL OR`, as 08's DDL writes it.
import type { IsoDate, IsoInstant } from '@pms/platform/time';
import { getTableColumns, getTableName, is, type SQL, sql } from 'drizzle-orm';
import { type AnySQLiteColumn, check, integer, SQLiteTable, text } from 'drizzle-orm/sqlite-core';

type Check = ReturnType<typeof check>;
type Columns = Record<string, AnySQLiteColumn>;

const INSTANT_PATTERN = sql.raw(`'____-__-__T__:__:__.___Z'`); // U4; 25 bytes, inside LL-16's 50
const ENVELOPE_PATTERN = sql.raw(`'v1.%'`); // §12.2, D77
const LITERAL = /^[A-Za-z0-9_.*-]+$/;

/** A UUIDv4 text key (D77, 08 §1.1). */
export const id = (name = 'id') => text(name).primaryKey();
/** An instant: UTC ISO 8601 with milliseconds and `Z`; columns end `_at` (08 §1.1). */
export const instant = (name: string) => text(name).$type<IsoInstant>();
/** A business date in IST, `YYYY-MM-DD`; columns end `_on` (08 §1.1). */
export const bizDate = (name: string) => text(name).$type<IsoDate>();
/** A 0/1 integer (08 §1.1 Booleans). `checks()` adds `IN (0,1)`. */
export const flag = (name: string) => integer(name, { mode: 'boolean' });

/** 08 §3.1's `/* std *\/`: created_at, updated_at and version. `checks()` adds their CHECKs. */
export const std = () => ({
  createdAt: instant('created_at').notNull(),
  updatedAt: instant('updated_at').notNull(),
  version: integer('version').notNull().default(1),
});

function tableOf(col: AnySQLiteColumn): string {
  return getTableName(col.table);
}

function nameFor(col: AnySQLiteColumn): string {
  return `${tableOf(col)}_${col.name}`;
}

/** `cond`, or `x IS NULL OR cond` when the column is nullable. */
function nullableOr(col: AnySQLiteColumn, cond: SQL): SQL {
  return col.notNull ? cond : sql`${col} IS NULL OR ${cond}`;
}

function literalList(values: readonly (string | number)[]): SQL {
  for (const v of values) {
    if (typeof v === 'string' && !LITERAL.test(v)) throw new Error(`schema: enumeration value not a plain literal: ${v}`);
  }
  return sql.raw(values.map((v) => (typeof v === 'number' ? String(v) : `'${v}'`)).join(','));
}

/** `x IN (…)`, named `<table>_<column>`. */
export function oneOf(col: AnySQLiteColumn, values: readonly (string | number)[], name = nameFor(col)): Check {
  if (values.length === 0) throw new Error(`schema: empty list for ${name}`);
  return check(name, nullableOr(col, sql`${col} IN (${literalList(values)})`));
}

/** `/* ts(x) *\/` and the std instants: `x LIKE '____-__-__T__:__:__.___Z'` (U4). */
export function isInstant(col: AnySQLiteColumn, name = nameFor(col)): Check {
  return check(name, nullableOr(col, sql`${col} LIKE ${INSTANT_PATTERN}`));
}

/** `/* d(x) *\/`: `date(x) IS x`, which refuses 2027-02-30 and 2027-01-04 10:00 (U4). */
export function isDate(col: AnySQLiteColumn, name = nameFor(col)): Check {
  return check(name, nullableOr(col, sql`date(${col}) IS ${col}`));
}

/** The CHECKs the columns imply (see the header): enumerations, flags, `_json`, `_ct` and std. */
export function checks(t: Columns): Check[] {
  const cols = Object.values(t);
  const names = new Set(cols.map((c) => c.name));
  const out: Check[] = [];
  for (const c of cols) {
    if (c.columnType === 'SQLiteBoolean') out.push(oneOf(c, [0, 1]));
    else if (Array.isArray(c.enumValues) && c.enumValues.length > 0) out.push(oneOf(c, c.enumValues));
    if (c.name.endsWith('_json')) out.push(check(nameFor(c), nullableOr(c, sql`json_valid(${c})`)));
    if (c.name.endsWith('_ct')) out.push(check(nameFor(c), nullableOr(c, sql`${c} LIKE ${ENVELOPE_PATTERN}`)));
  }
  if (names.has('created_at') && names.has('updated_at') && names.has('version')) {
    const col = (n: string) => cols.find((c) => c.name === n) as AnySQLiteColumn;
    out.push(isInstant(col('created_at')), isInstant(col('updated_at')));
    out.push(check(nameFor(col('version')), sql`${col('version')} >= 1`));
  }
  return out;
}

const registry = new Map<string, SQLiteTable>();
const withoutRowidTables = new Set<string>();

/** Registers every table a schema module exports, so `fk()` can find it. Called once, by index.ts. */
export function registerTables(...modules: Record<string, unknown>[]): void {
  for (const mod of modules) {
    for (const value of Object.values(mod)) {
      if (!is(value, SQLiteTable)) continue;
      const name = getTableName(value);
      const seen = registry.get(name);
      if (seen && seen !== value) throw new Error(`schema: two tables named ${name}`);
      registry.set(name, value);
    }
  }
}

/** A lazy reference to `<table>.<column>` (08 §3.1: declared, enforced, no cascades, LL-09). */
export function fk(table: string, column = 'id'): () => AnySQLiteColumn {
  return () => {
    const target = registry.get(table);
    if (!target) throw new Error(`schema: foreign key to ${table}, which db/schema/index.ts does not register`);
    const col = Object.values(getTableColumns(target)).find((c) => c.name === column);
    if (!col) throw new Error(`schema: foreign key to ${table}.${column}, which does not exist`);
    return col as AnySQLiteColumn;
  };
}

/** A text column referencing `<table>.<column>`: `ref('subject_person_id', 'person').notNull()`. */
export const ref = (name: string, table: string, column = 'id') => text(name).references(fk(table, column));

/** Marks a table WITHOUT ROWID (08 §3): every one has a primary key. */
export function withoutRowid<T extends SQLiteTable>(table: T): T {
  withoutRowidTables.add(getTableName(table));
  return table;
}

/** The tables 08 declares WITHOUT ROWID, by name. */
export const WITHOUT_ROWID: ReadonlySet<string> = withoutRowidTables;
