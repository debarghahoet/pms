import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { AppError } from '../errors/index.ts';
import { chunkInsert } from './chunk';
import { compileNamed, MAX_BINDS } from './sql';

/** A stand-in for D1 that records each statement's SQL and bound values. */
function recordingDb() {
  const prepared: { sql: string; values: unknown[] }[] = [];
  const db = {
    prepare(sql: string) {
      const entry = { sql, values: [] as unknown[] };
      prepared.push(entry);
      const stmt = {
        bind(...values: unknown[]) {
          entry.values = values;
          return stmt;
        },
      };
      return stmt;
    },
  } as unknown as D1Database;
  return { db, prepared };
}

function reasonOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return e instanceof AppError ? e.reason : 'other';
  }
  return undefined;
}

describe('platform/db chunkInsert (LL-14)', () => {
  it('never binds more than 100 values a statement, and keeps every row in order', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100 }), fc.integer({ min: 0, max: 400 }), (width, count) => {
        const { db, prepared } = recordingDb();
        const cols = Array.from({ length: width }, (_, i) => `c${i}`);
        const rows = Array.from({ length: count }, (_, r) => cols.map((_, c) => r * 1000 + c));
        const stmts = chunkInsert(db, 'some_table', cols, rows);
        expect(stmts).toHaveLength(Math.ceil(count / Math.floor(MAX_BINDS / width)));
        for (const p of prepared) {
          expect(p.values.length).toBeLessThanOrEqual(MAX_BINDS);
          expect(p.values.length % width).toBe(0);
        }
        expect(prepared.flatMap((p) => p.values)).toEqual(rows.flat());
      }),
    );
  });

  it('writes numbered parameters in row order, with an optional ON CONFLICT DO NOTHING', () => {
    const { db, prepared } = recordingDb();
    chunkInsert(db, 'item', ['a', 'b'], [[1, 'x'], [2, null]], { onConflictDoNothing: true });
    expect(prepared[0]).toEqual({ sql: 'INSERT INTO item (a, b) VALUES (?1, ?2), (?3, ?4) ON CONFLICT DO NOTHING', values: [1, 'x', 2, null] });
    expect(compileNamed(prepared[0]?.sql.replace(/\?\d+/g, '0') ?? '').names).toEqual([]);
  });

  it('returns no statements for no rows', () => {
    expect(chunkInsert(recordingDb().db, 'item', ['a'], [])).toEqual([]);
  });

  it('refuses identifiers that are not lower snake case, bad widths and bad values', () => {
    const { db } = recordingDb();
    expect(reasonOf(() => chunkInsert(db, 'item; DROP TABLE x', ['a'], [[1]]))).toBe('chunk_insert_identifier');
    expect(reasonOf(() => chunkInsert(db, 'item', ['A'], [[1]]))).toBe('chunk_insert_identifier');
    expect(reasonOf(() => chunkInsert(db, 'item', [], []))).toBe('chunk_insert_identifier');
    expect(reasonOf(() => chunkInsert(db, 'item', ['a', 'a'], [[1, 2]]))).toBe('chunk_insert_columns');
    const wide = Array.from({ length: 101 }, (_, i) => `c${i}`);
    expect(reasonOf(() => chunkInsert(db, 'item', wide, []))).toBe('chunk_insert_columns');
    expect(reasonOf(() => chunkInsert(db, 'item', ['a', 'b'], [[1]]))).toBe('chunk_insert_row_width');
    expect(reasonOf(() => chunkInsert(db, 'item', ['a'], [[undefined as unknown as null]]))).toBe('chunk_insert_value');
    expect(reasonOf(() => chunkInsert(db, 'item', ['a'], [[Number.POSITIVE_INFINITY]]))).toBe('chunk_insert_value');
  });
});
