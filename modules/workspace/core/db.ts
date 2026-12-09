// Reads and writes for workspace handlers, over platform/db's batches: every call counts against the request's
// budget (one query a call, however many statements), and D1's failures become the app's errors (a UNIQUE clash is
// CONFLICT_DUPLICATE). SQL uses `:name` parameters: `prepare(ctx.db, 'SELECT … WHERE id = :id', { id })`.
import { prepare, readBatch, runBatch, type SqlParams, type Stmt } from '@pms/platform/db';
import type { WsContext } from './context.ts';

export { prepare, type SqlParams, type Stmt };

/** A row as D1 returns it. Cast it to the columns the statement selects. */
export type WsRow = Readonly<Record<string, unknown>>;

/** Several SELECTs as one query: the rows of each, in order. */
export async function wsRead(ctx: WsContext, stmts: readonly Stmt[]): Promise<readonly (readonly WsRow[])[]> {
  const results = await readBatch(ctx.db, stmts, ctx.budget);
  return results.map((r) => r.results as WsRow[]);
}

/** One SELECT's rows. */
export async function wsAll<T>(ctx: WsContext, sql: string, params: SqlParams = {}): Promise<T[]> {
  const [rows] = await wsRead(ctx, [prepare(ctx.db, sql, params)]);
  return (rows ?? []) as unknown as T[];
}

/** One SELECT's first row, or null. */
export async function wsFirst<T>(ctx: WsContext, sql: string, params: SqlParams = {}): Promise<T | null> {
  return (await wsAll<T>(ctx, sql, params))[0] ?? null;
}

/**
 * Writes as one transaction: every statement commits or none does. Put the audit statements from `audit()` in
 * `audit`, and any SELECT whose result is needed after the write in `reads` (their rows are returned, in order).
 */
export async function wsWrite(
  ctx: WsContext,
  changes: readonly Stmt[],
  options: { readonly audit?: readonly Stmt[]; readonly reads?: readonly Stmt[] } = {},
): Promise<readonly (readonly WsRow[])[]> {
  const out = await runBatch(ctx.db, { changes, audit: options.audit ?? [], outbox: [], reads: options.reads ?? [] }, { budget: ctx.budget });
  return out.replayed ? [] : out.reads.map((r) => r.results as WsRow[]);
}
