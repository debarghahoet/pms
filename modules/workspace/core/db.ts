// Reads and writes for workspace handlers, over platform/db's batches: every call counts against the request's
// budget (one query a call, however many statements), and D1's failures become the app's errors (a UNIQUE clash is
// CONFLICT_DUPLICATE). SQL uses `:name` parameters: `prepare(ctx.db, 'SELECT … WHERE id = :id', { id })`.
import { guardExists, prepare, readBatch, runBatch, type SqlParams, type Stmt } from '@pms/platform/db';
import { AppError } from '@pms/platform/errors';
import type { WsContext } from './context.ts';

export { prepare, type SqlParams, type Stmt };

/**
 * A condition an INSERT waits on (`audit()`, `activity()`): the row is made only when `sql` holds as the batch runs.
 * Parameter names must not clash with the statement's own (`:id`, `:at`, ...): give them a prefix.
 */
export interface WsWhen {
  readonly sql: string;
  readonly params?: SqlParams;
}

/**
 * True straight after an UPDATE or DELETE that matched a row, and the statements between were single-row INSERTs
 * written with this same condition (SQLite's `changes()` is the last statement's count, and a conditional INSERT that
 * wrote nothing counts 0, so the condition carries down a chain). Put the UPDATE first, then the `activity()` and
 * `audit()` lines `when: CHANGED`: a write that matched no row leaves no history behind.
 */
export const CHANGED: WsWhen = { sql: 'changes() > 0' };

/**
 * A rule the database holds the write to: `ok` is a SQL condition (a boolean expression, `:name` parameters bound from
 * `params`) that must be true when the batch runs, tested in the same transaction as the write, so two requests at the
 * same moment cannot both pass. When it is false nothing is written and the write fails with `error()`, the refusal
 * the endpoint always gave. Parameter names across one write's guards must not clash unless they hold the same value.
 */
export interface WsGuard {
  readonly ok: string;
  readonly params?: SqlParams;
  readonly error: () => AppError;
}

const GUARD_CODE = 'write_guard';

function mergedParams(guards: readonly WsGuard[]): SqlParams {
  const out: Record<string, SqlParams[string]> = {};
  for (const guard of guards) {
    for (const [name, value] of Object.entries(guard.params ?? {})) {
      if (Object.hasOwn(out, name) && out[name] !== value) throw new AppError('INTERNAL', { reason: 'guard_param_clash' });
      out[name] = value;
    }
  }
  return out;
}

/** The refusal for a failed guard batch: the first guard that no longer holds (they are tested again, since the batch only says one failed). */
async function failedGuard(ctx: WsContext, guards: readonly WsGuard[]): Promise<AppError> {
  const first = guards[0] as WsGuard;
  if (guards.length === 1) return first.error();
  const [row] = await wsRead(ctx, [prepare(ctx.db, `SELECT ${guards.map((g, i) => `CASE WHEN (${g.ok}) THEN 1 ELSE 0 END AS g${i}`).join(', ')}`, mergedParams(guards))]);
  const holds = row?.[0];
  const failed = guards.find((_, i) => holds?.[`g${i}`] === 0);
  return (failed ?? first).error();
}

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
 * `guards` hold the write to rules the database tests first, in the same transaction (see `WsGuard`).
 */
export async function wsWrite(
  ctx: WsContext,
  changes: readonly Stmt[],
  options: { readonly audit?: readonly Stmt[]; readonly reads?: readonly Stmt[]; readonly guards?: readonly WsGuard[] } = {},
): Promise<readonly (readonly WsRow[])[]> {
  const guards = options.guards ?? [];
  const guard = guards.length === 0 ? undefined : guardExists(ctx.db, GUARD_CODE, `SELECT 1 WHERE ${guards.map((g) => `(${g.ok})`).join(' AND ')}`, mergedParams(guards));
  try {
    const out = await runBatch(
      ctx.db,
      { ...(guard === undefined ? {} : { guard }), changes, audit: options.audit ?? [], outbox: [], reads: options.reads ?? [] },
      { budget: ctx.budget },
    );
    return out.replayed ? [] : out.reads.map((r) => r.results as WsRow[]);
  } catch (e) {
    if (guard !== undefined && e instanceof AppError && e.reason === `guard:${GUARD_CODE}`) throw await failedGuard(ctx, guards);
    throw e;
  }
}
