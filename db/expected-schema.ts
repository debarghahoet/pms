// db/expected-schema.json's shape and the comparison that reads it (08 §3.14, §13.1). JOB-10's integrity
// check and a restore drill (U8) compare a database's sqlite_master with the file; `npm run db:check`
// and db/schema.worker.test.ts compare a fresh apply of db/migrations with it.
// D1 stores each object's CREATE statement as written, so equal text means an equal object.

/** One row of `SCHEMA_QUERY`. */
export interface SchemaRow {
  readonly type: string;
  readonly name: string;
  readonly tbl_name: string;
  readonly sql: string | null;
}

export interface SchemaEntry {
  readonly name: string;
  readonly table: string;
  readonly sql: string;
}

export interface TableEntry extends SchemaEntry {
  readonly withoutRowid: boolean;
}

export interface ExpectedSchema {
  readonly counts: {
    readonly tables: number;
    readonly withoutRowid: number;
    /** Every CREATE INDEX: 08's named indexes (`ix_`, `ux_`) and drizzle-kit's for UNIQUE constraints (`uq_`). */
    readonly indexes: number;
    readonly namedIndexes: number;
    readonly uniqueConstraintIndexes: number;
    readonly triggers: number;
    readonly versionTriggers: number;
    readonly ruleTriggers: number;
  };
  readonly tables: readonly TableEntry[];
  readonly indexes: readonly SchemaEntry[];
  readonly triggers: readonly SchemaEntry[];
}

/** Every schema object with SQL. Internal objects are dropped by `isInternal`, not here. */
export const SCHEMA_QUERY = 'SELECT type, name, tbl_name, sql FROM sqlite_master WHERE sql IS NOT NULL';

/** SQLite's own objects, D1's (`_cf_`) and the migrations table that wrangler and the test pool add. */
export function isInternal(row: SchemaRow): boolean {
  return row.name.startsWith('sqlite_') || row.name.startsWith('_cf_') || row.tbl_name === 'd1_migrations';
}

const byName = (a: SchemaEntry, b: SchemaEntry) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const WITHOUT_ROWID = /\)\s*WITHOUT\s+ROWID\s*$/i;

export function buildExpected(rows: readonly SchemaRow[]): ExpectedSchema {
  const tables: TableEntry[] = [];
  const indexes: SchemaEntry[] = [];
  const triggers: SchemaEntry[] = [];
  for (const r of rows) {
    if (r.sql === null || isInternal(r)) continue;
    const entry = { name: r.name, table: r.tbl_name, sql: r.sql };
    if (r.type === 'table') tables.push({ ...entry, withoutRowid: WITHOUT_ROWID.test(r.sql) });
    else if (r.type === 'index') indexes.push(entry);
    else if (r.type === 'trigger') triggers.push(entry);
    else throw new Error(`unexpected schema object ${r.type} ${r.name}: 08 §3.13 has no views`);
  }
  tables.sort(byName);
  indexes.sort(byName);
  triggers.sort(byName);
  const versionTriggers = triggers.filter((t) => t.name === `trg_${t.table}_version`).length;
  const uniqueConstraintIndexes = indexes.filter((i) => i.name.startsWith('uq_')).length;
  return {
    counts: {
      tables: tables.length,
      withoutRowid: tables.filter((t) => t.withoutRowid).length,
      indexes: indexes.length,
      namedIndexes: indexes.length - uniqueConstraintIndexes,
      uniqueConstraintIndexes,
      triggers: triggers.length,
      versionTriggers,
      ruleTriggers: triggers.length - versionTriggers,
    },
    tables,
    indexes,
    triggers,
  };
}

/** One line per difference, naming objects only (LL-25); empty when the schemas match. */
export function diffSchema(expected: ExpectedSchema, actual: ExpectedSchema): string[] {
  const out: string[] = [];
  const kinds = [
    ['table', expected.tables, actual.tables],
    ['index', expected.indexes, actual.indexes],
    ['trigger', expected.triggers, actual.triggers],
  ] as const;
  for (const [kind, exp, act] of kinds) {
    const actualByName = new Map<string, SchemaEntry>(act.map((e) => [e.name, e]));
    const expectedNames = new Set(exp.map((e) => e.name));
    for (const e of exp) {
      const a = actualByName.get(e.name);
      if (!a) out.push(`missing ${kind} ${e.name}`);
      else if (a.sql !== e.sql || a.table !== e.table) out.push(`changed ${kind} ${e.name}`);
    }
    for (const a of act) if (!expectedNames.has(a.name)) out.push(`extra ${kind} ${a.name}`);
  }
  return out;
}
