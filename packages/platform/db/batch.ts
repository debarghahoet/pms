// One batch per write (08 §5.0, §2.4, LL-01). D1 runs a batch as one SQLite transaction, so a
// failing statement rolls back all of them; the guard runs first, so a stale or invalid request
// changes nothing. A retry with the same Idempotency-Key that fails because the first attempt
// committed is answered as a replay, found through the audit row's dedupe key (LL-04, §7.1).
import { AppError } from '../errors/index.ts';
import { isUuid } from '../ids/index.ts';
import type { Budget } from '../quota/index.ts';
import { classifyD1Error } from './classify.ts';
import { type Guard, guardError } from './guard.ts';

export type Stmt = D1PreparedStatement;

export interface VersionBump {
  /** `UPDATE <root> SET …, version = :expected + 1 WHERE id = :id`; the version trigger raises `stale` (§3.14). */
  readonly stmt: Stmt;
  readonly table: string;
  readonly id: string;
  readonly expected: number;
}

/** Statements in execution order: guard → version bump → changes → audit → outbox → reads (LL-01). */
export interface BatchPlan {
  readonly guard?: Guard;
  readonly versionBump?: VersionBump;
  readonly changes: readonly Stmt[];
  /** At least one for every audited write; it carries the Idempotency-Key as its dedupe key. */
  readonly audit: readonly Stmt[];
  readonly outbox: readonly Stmt[];
  /** SELECTs whose results the caller needs, run after the writes (content reads, AZ-40, LL-27). */
  readonly reads?: readonly Stmt[];
}

export interface Idempotency {
  /** The actor's person_ref (AZ-105). */
  readonly actorRef: string;
  /** The request's Idempotency-Key, a UUIDv4 (§7.1). */
  readonly key: string;
}

export interface BatchContext {
  /** The invocation's budget: the batch counts as one query (LL-13), and its rows are added. */
  readonly budget: Budget;
  /** Present on every audited write (§7.1). */
  readonly idem?: Idempotency;
}

export type BatchResult =
  | { readonly replayed: false; readonly results: readonly D1Result[]; readonly reads: readonly D1Result[] }
  | { readonly replayed: true };

/** The audit row's dedupe key for an audited write: `idem:<actorRef>:<key>` (§5.0, §7.1). */
export function idemDedupeKey(idem: Idempotency): string {
  return `idem:${idem.actorRef}:${idem.key}`;
}

function addRows(budget: Budget, results: readonly D1Result[]): void {
  let read = 0;
  let written = 0;
  for (const r of results) {
    read += r.meta.rows_read;
    written += r.meta.rows_written;
  }
  budget.addRows(read, written);
}

async function alreadyCommitted(db: D1Database, ctx: BatchContext, idem: Idempotency): Promise<boolean> {
  ctx.budget.countQuery();
  const found = await db.prepare('SELECT 1 AS hit FROM audit_event WHERE dedupe_key = ?1 LIMIT 1').bind(idemDedupeKey(idem)).all();
  addRows(ctx.budget, [found]);
  return found.results.length > 0;
}

/**
 * Runs a plan as one batch. On failure: a guard → CONFLICT_STATE (or WINDOW_CLOSED) naming it;
 * `stale` → CONFLICT_STALE; a natural key → CONFLICT_DUPLICATE; D1's daily limit → QUOTA_EXHAUSTED;
 * anything else → INTERNAL. With an Idempotency-Key, a guard, stale or UNIQUE failure first looks
 * for the key's audit row: if the first attempt committed, the result is `{ replayed: true }`.
 */
export async function runBatch(db: D1Database, plan: BatchPlan, ctx: BatchContext): Promise<BatchResult> {
  const bug = (reason: string) => new AppError('INTERNAL', { reason });
  const reads = plan.reads ?? [];
  const writes = [...(plan.guard ? [plan.guard.stmt] : []), ...(plan.versionBump ? [plan.versionBump.stmt] : []), ...plan.changes, ...plan.audit, ...plan.outbox];
  if (writes.length === 0) throw bug('batch_without_writes');
  if (ctx.idem) {
    if (!isUuid(ctx.idem.key)) throw new AppError('VALIDATION_FAILED', { details: { header: 'Idempotency-Key' }, reason: 'idempotency_key_invalid' });
    if (ctx.idem.actorRef === '') throw bug('idempotency_actor_missing');
    if (plan.audit.length === 0) throw bug('idempotent_write_without_audit');
  }

  ctx.budget.countQuery(); // LL-13: a batch is one query; throws before running when the budget is spent
  let results: D1Result[];
  try {
    results = await db.batch([...writes, ...reads]);
  } catch (e) {
    const { kind, reason } = classifyD1Error(e);
    const replayable = kind === 'guard_failed' || kind === 'stale' || kind === 'idempotent_replay' || kind === 'duplicate';
    if (ctx.idem && replayable && (await alreadyCommitted(db, ctx, ctx.idem))) return { replayed: true };
    switch (kind) {
      case 'guard_failed':
        // A guard_failed with no guard in the plan means a guard was hidden among the changes (LL-01).
        throw plan.guard ? guardError(plan.guard.code) : new AppError('INTERNAL', { reason: 'guard_outside_plan', cause: e });
      case 'stale':
        throw new AppError('CONFLICT_STALE', { reason, cause: e });
      case 'idempotent_replay':
      case 'duplicate':
        throw new AppError('CONFLICT_DUPLICATE', { reason, cause: e });
      case 'quota':
        throw new AppError('QUOTA_EXHAUSTED', { reason, cause: e });
      default:
        throw new AppError('INTERNAL', { reason, cause: e });
    }
  }
  addRows(ctx.budget, results);

  // An UPDATE that matches no row passes the version trigger silently. The batch has committed, so
  // this cannot be undone here: it is a bug in the plan (no guard proved the root exists) and fails loudly.
  if (plan.versionBump) {
    const bump = results[plan.guard ? 1 : 0];
    if (bump?.meta.changes !== 1) throw bug('version_bump_missed');
  }
  return { replayed: false, results, reads: results.slice(writes.length) };
}

/** SELECTs run together as one batch, counted as one query (§9.1 "batch read", §6.7). */
export async function readBatch(db: D1Database, stmts: readonly Stmt[], budget: Budget): Promise<readonly D1Result[]> {
  if (stmts.length === 0) return [];
  budget.countQuery();
  let results: D1Result[];
  try {
    results = await db.batch([...stmts]);
  } catch (e) {
    const { kind, reason } = classifyD1Error(e);
    throw new AppError(kind === 'quota' ? 'QUOTA_EXHAUSTED' : 'INTERNAL', { reason, cause: e });
  }
  addRows(budget, results);
  return results;
}
