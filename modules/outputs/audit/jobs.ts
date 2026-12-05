// JOB-19 audit-digest (08 §9.2, §9.6, AZ-104): the daily digest chain, 500 events a tick, and on
// Mondays a recomputation of the previous week. One call is one chunk of §9.1: it reads (two
// queries at most) and returns its writes without running them. The dispatcher commits them in one
// batch with the run's cursor and the notifications below, so the stored value, the emailed value
// and the cursor commit together or not at all.
import { type Guard, readBatch, type Stmt } from '@pms/platform/db';
import { AppError } from '@pms/platform/errors';
import type { Budget } from '@pms/platform/quota';
import { addDays, type IsoDate, type IsoInstant } from '@pms/platform/time';
import { chainHeadRead, chainTipRead, digestGuard, digestInsert, digestRangeRead, eventPage, firstEventRead, recomputeUpdate } from './dal/digest.ts';
import { DIGEST_CHUNK, digestRow, type EventRow, foldDigest, foldVerify, parseCursor, planTick, type TickOutcome } from './engine/digest.ts';

export const AUDIT_DIGEST_JOB = 'JOB-19';

/** One chunk's result, for the dispatcher's batch: guard, writes, then the job_run update. */
export interface AuditDigestChunk {
  /** First in the batch (BatchPlan.guard). It fails the batch when the chain moved since this chunk read it. */
  readonly guard?: Guard;
  readonly writes: readonly Stmt[];
  /** The next job_run.cursor_json. */
  readonly cursor: string;
  readonly done: boolean;
  /** A day digested: NTF-17 to the HR sponsor carries this value, in the same batch. */
  readonly digested?: { readonly dayIst: IsoDate; readonly chainSha256: string; readonly eventCount: number };
  /** A day recomputed on Monday: `ok: false` raises NTF-13 (audit-chain mismatch, §15.2), in the same batch. */
  readonly verified?: { readonly dayIst: IsoDate; readonly ok: boolean; readonly chainSha256: string | null };
}

function chunkOf(db: D1Database, outcome: TickOutcome, now: IsoInstant): AuditDigestChunk {
  const { digest, recompute } = outcome;
  const base = { cursor: outcome.cursor, done: outcome.done };
  if (digest !== undefined) {
    const { row, startsChain } = digest;
    return {
      ...base,
      guard: digestGuard(db, row, startsChain),
      writes: [digestInsert(db, row, now)],
      digested: { dayIst: row.dayIst, chainSha256: row.chainSha256, eventCount: row.eventCount },
    };
  }
  if (recompute !== undefined) {
    const { dayIst, ok, chainSha256, stored } = recompute;
    return { ...base, writes: stored ? [recomputeUpdate(db, dayIst, ok, now)] : [], verified: { dayIst, ok, chainSha256 } };
  }
  return { ...base, writes: [] };
}

/**
 * One JOB-19 chunk at `now`, continuing from the run's cursor_json. `chunk` is the page size, at most
 * 500 (§9.2). It is the dispatcher's lever on CPU (LL-23): in Node, 500 events (about 330 KB to hash)
 * took about 4 ms warm and 24 ms on a cold first run, against a 6 ms chunk budget.
 */
export async function auditDigestChunk(db: D1Database, cursorJson: string, now: IsoInstant, budget: Budget, chunk: number = DIGEST_CHUNK): Promise<AuditDigestChunk> {
  if (!Number.isSafeInteger(chunk) || chunk < 1 || chunk > DIGEST_CHUNK) throw new AppError('INTERNAL', { reason: 'audit_digest_chunk' });
  const cursor = parseCursor(cursorJson);
  const reads = [chainTipRead(db), chainHeadRead(db), firstEventRead(db)];
  if (cursor.phase === 'verify') reads.push(digestRangeRead(db, addDays(cursor.from, -1), cursor.to));
  const [tip, head, first, range] = await readBatch(db, reads, budget);
  const firstRow = first?.results[0] as EventRow | undefined;
  const plan = planTick(
    cursor,
    {
      tip: tip?.results[0] === undefined ? null : digestRow(tip.results[0]),
      head: head?.results[0] === undefined ? null : digestRow(head.results[0]),
      firstEvent: firstRow ? { seq: Number(firstRow.seq), occurredAt: String(firstRow.occurred_at) } : null,
      window: (range?.results ?? []).map(digestRow),
    },
    now,
  );
  if (plan.kind === 'none') return chunkOf(db, plan.outcome, now);

  const pageRead = plan.kind === 'digest' ? eventPage(db, plan.cursor.after, chunk) : eventPage(db, plan.after, chunk, plan.row.lastSeq);
  const [page] = await readBatch(db, [pageRead], budget);
  const events = (page?.results ?? []) as EventRow[];
  const outcome = plan.kind === 'digest' ? foldDigest(plan, events, chunk, now) : foldVerify(plan, events, chunk);
  return chunkOf(db, outcome, now);
}
