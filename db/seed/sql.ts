// The seed as SQL (WI-LL-07): one statement per line, for `wrangler d1 execute --file` (08 §13.2, D70) and for the
// Worker tests, which run the same lines. Idempotent: each row is inserted only if its primary key is absent, so
// a second run writes nothing, and rows that staging users have since changed are left alone. A row that clashes
// with another unique key fails loudly instead of being skipped. The pointer links are guarded updates.
// Staging-only: the first statement aborts the file on any database holding a person outside the seed's domain.
import { is } from 'drizzle-orm';
import { getTableConfig, SQLiteTable } from 'drizzle-orm/sqlite-core';
import * as schema from '../schema/index.ts';
import { SEED_EMAIL_DOMAIN } from './personas.ts';
import { isSealed, type Cell, type Op, type Sealed, type Tier } from './writer.ts';

interface TableInfo {
  readonly pk: readonly string[];
  readonly columns: ReadonlySet<string>;
}

const TABLES: ReadonlyMap<string, TableInfo> = (() => {
  const map = new Map<string, TableInfo>();
  for (const value of Object.values(schema)) {
    if (!is(value, SQLiteTable)) continue;
    const cfg = getTableConfig(value);
    const single = cfg.columns.filter((c) => c.primary).map((c) => c.name);
    const pk = single.length > 0 ? single : (cfg.primaryKeys[0]?.columns.map((c) => c.name) ?? []);
    map.set(cfg.name, { pk, columns: new Set(cfg.columns.map((c) => c.name)) });
  }
  return map;
})();

const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;

/** A SQL literal. Strings are quoted with '' for '; line breaks and other control characters are refused, so every
 * statement stays on one line. */
export function literal(value: string | number | null): string {
  if (value === null) return 'NULL';
  if (typeof value === 'number') {
    const text = String(value);
    if (!Number.isFinite(value) || !PLAIN_NUMBER.test(text)) throw new Error(`seed: not a plain number: ${text}`);
    return text;
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) throw new Error(`seed: control character in ${JSON.stringify(value.slice(0, 40))}`);
  return `'${value.replaceAll("'", "''")}'`;
}

function info(table: string): TableInfo {
  const t = TABLES.get(table);
  if (!t) throw new Error(`seed: no table ${table}`);
  return t;
}

export type SealFn = (cell: Sealed) => Promise<string>;

async function cellLiteral(cell: Cell, seal: SealFn | undefined, where: string): Promise<string> {
  if (!isSealed(cell)) return literal(cell);
  if (!seal) throw new Error(`seed: ${where} needs the content key`);
  return literal(await seal(cell));
}

/** The guard every tier starts with: synthetic databases only (08 §13.3; AZ-88). */
export const SYNTHETIC_ONLY_GUARD =
  `INSERT INTO batch_guard SELECT 'seed_synthetic_only' WHERE EXISTS ` +
  `(SELECT 1 FROM person WHERE work_email NOT LIKE ${literal(`%@${SEED_EMAIL_DOMAIN}`)});`;

/** A tier's whole file, one statement a line: the synthetic-only guard, any `header` statements, then the rows. */
export async function seedSql(seed: { readonly ops: readonly Op[] }, tier: Tier, seal?: SealFn, header: readonly string[] = []): Promise<string[]> {
  return [SYNTHETIC_ONLY_GUARD, ...header, ...(await tierStatements(seed.ops, tier, seal))];
}

/** The statements of one tier, in order. `seal` is required exactly when the tier holds encrypted cells. */
export async function tierStatements(ops: readonly Op[], tier: Tier, seal?: SealFn): Promise<string[]> {
  const out: string[] = [];
  for (const op of ops) {
    if (op.tier !== tier) continue;
    const t = info(op.table);
    if (op.op === 'link') {
      if (!t.columns.has(op.column) || !t.columns.has('version')) throw new Error(`seed: cannot link ${op.table}.${op.column}`);
      out.push(
        `UPDATE ${op.table} SET ${op.column} = ${literal(op.value)}, updated_at = ${literal(op.at)}, version = version + 1 ` +
          `WHERE id = ${literal(op.id)} AND ${op.column} IS NULL;`,
      );
      continue;
    }
    if (op.op === 'fill') {
      if (!t.columns.has(op.column)) throw new Error(`seed: ${op.table} has no column ${op.column}`);
      out.push(`UPDATE ${op.table} SET ${op.column} = ${await cellLiteral(op.value, seal, `${op.table}.${op.column}`)} WHERE id = ${literal(op.id)} AND ${op.column} IS NULL;`);
      continue;
    }
    const columns = Object.keys(op.row);
    for (const c of columns) if (!t.columns.has(c)) throw new Error(`seed: ${op.table} has no column ${c}`);
    const key = t.pk.map((c) => {
      const v = op.row[c];
      if (v === undefined || v === null || isSealed(v)) throw new Error(`seed: ${op.table} row without its key ${c}`);
      return `${c} = ${literal(v)}`;
    });
    const values: string[] = [];
    for (const c of columns) values.push(await cellLiteral(op.row[c] ?? null, seal, `${op.table}.${c}`));
    out.push(
      `INSERT INTO ${op.table} (${columns.join(', ')}) SELECT ${values.join(', ')} ` +
        `WHERE NOT EXISTS (SELECT 1 FROM ${op.table} WHERE ${key.join(' AND ')})${op.when === undefined ? '' : ` AND (${op.when})`};`,
    );
  }
  return out;
}
