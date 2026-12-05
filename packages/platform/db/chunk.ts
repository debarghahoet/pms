// Multi-row inserts within D1's 100 bound parameters per statement (LL-14). The one helper for it.
import { AppError } from '../errors/index.ts';
import { MAX_BINDS, type SqlValue } from './sql.ts';

const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

export interface ChunkInsertOptions {
  /** Append `ON CONFLICT DO NOTHING`, so a re-run skips rows whose natural key exists (LL-04). */
  readonly onConflictDoNothing?: boolean;
}

/**
 * One INSERT per chunk of rows, each binding at most 100 values. Table and column names are code,
 * never input: they must be lower snake case. The statements go into one batch (LL-01).
 */
export function chunkInsert(
  db: D1Database,
  table: string,
  cols: readonly string[],
  rows: readonly (readonly SqlValue[])[],
  options: ChunkInsertOptions = {},
): D1PreparedStatement[] {
  const bug = (reason: string) => new AppError('INTERNAL', { reason });
  if (!IDENTIFIER.test(table) || cols.length === 0 || !cols.every((c) => IDENTIFIER.test(c))) throw bug('chunk_insert_identifier');
  if (new Set(cols).size !== cols.length || cols.length > MAX_BINDS) throw bug('chunk_insert_columns');
  const perStatement = Math.floor(MAX_BINDS / cols.length);
  const head = `INSERT INTO ${table} (${cols.join(', ')}) VALUES `;
  const tail = options.onConflictDoNothing ? ' ON CONFLICT DO NOTHING' : '';
  const stmts: D1PreparedStatement[] = [];
  for (let start = 0; start < rows.length; start += perStatement) {
    const chunk = rows.slice(start, start + perStatement);
    const values: SqlValue[] = [];
    const tuples = chunk.map((row) => {
      if (row.length !== cols.length) throw bug('chunk_insert_row_width');
      const marks = row.map((v) => {
        if (v === undefined || (typeof v === 'number' && !Number.isFinite(v))) throw bug('chunk_insert_value');
        values.push(v);
        return `?${values.length}`;
      });
      return `(${marks.join(', ')})`;
    });
    stmts.push(db.prepare(head + tuples.join(', ') + tail).bind(...values));
  }
  return stmts;
}
