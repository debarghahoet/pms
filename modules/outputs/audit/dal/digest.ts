// JOB-19's statements (08 §9.6, §3.12). Reads use the primary keys only: audit_digest's day_ist and
// audit_event's seq (the rowid), so a tick reads its page and a handful of digest rows.
import { type Guard, guardExists, prepare, type Stmt } from '@pms/platform/db';
import { addDays, type IsoDate, type IsoInstant } from '@pms/platform/time';
import { CANONICAL_COLUMNS } from '../engine/chain.ts';
import type { DigestRow } from '../engine/digest.ts';

const DIGEST_COLUMNS = 'day_ist, first_seq, last_seq, event_count, prev_chain_sha256, chain_sha256';
const EVENT_COLUMNS = CANONICAL_COLUMNS.join(', ');

/** The chain's latest day. */
export const chainTipRead = (db: D1Database): Stmt => prepare(db, `SELECT ${DIGEST_COLUMNS} FROM audit_digest ORDER BY day_ist DESC LIMIT 1`);

/** The chain's first day. */
export const chainHeadRead = (db: D1Database): Stmt => prepare(db, `SELECT ${DIGEST_COLUMNS} FROM audit_digest ORDER BY day_ist LIMIT 1`);

/** The first event, where the chain begins. */
export const firstEventRead = (db: D1Database): Stmt => prepare(db, 'SELECT seq, occurred_at FROM audit_event ORDER BY seq LIMIT 1');

/** The digest rows from one day to another, inclusive. */
export const digestRangeRead = (db: D1Database, from: IsoDate, to: IsoDate): Stmt =>
  prepare(db, `SELECT ${DIGEST_COLUMNS} FROM audit_digest WHERE day_ist BETWEEN :from AND :to ORDER BY day_ist`, { from, to });

/** Up to `limit` events after `after` in `seq` order, up to `last` when given. */
export function eventPage(db: D1Database, after: number, limit: number, last?: number): Stmt {
  if (last === undefined) return prepare(db, `SELECT ${EVENT_COLUMNS} FROM audit_event WHERE seq > :after ORDER BY seq LIMIT :limit`, { after, limit });
  return prepare(db, `SELECT ${EVENT_COLUMNS} FROM audit_event WHERE seq > :after AND seq <= :last ORDER BY seq LIMIT :limit`, { after, last, limit });
}

/**
 * Fails the batch (`audit_chain_moved`) unless the chain still ends where the tick found it: the
 * day before holds the previous value and the `seq` before this day's first, and no later day exists.
 * For the chain's first day, audit_digest must be empty.
 */
export function digestGuard(db: D1Database, row: DigestRow, startsChain: boolean): Guard {
  if (startsChain) return guardExists(db, 'audit_chain_moved', 'SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM audit_digest)');
  return guardExists(
    db,
    'audit_chain_moved',
    `SELECT 1 FROM audit_digest
     WHERE day_ist = :prevDay AND last_seq = :prevLast AND chain_sha256 = :prevChain
       AND NOT EXISTS (SELECT 1 FROM audit_digest WHERE day_ist >= :day)`,
    { prevDay: addDays(row.dayIst, -1), prevLast: row.firstSeq - 1, prevChain: row.prevChainSha256, day: row.dayIst },
  );
}

export const digestInsert = (db: D1Database, row: DigestRow, at: IsoInstant): Stmt =>
  prepare(
    db,
    `INSERT INTO audit_digest (day_ist, first_seq, last_seq, event_count, prev_chain_sha256, chain_sha256, computed_at)
     VALUES (:day, :firstSeq, :lastSeq, :count, :prev, :chain, :at)`,
    { day: row.dayIst, firstSeq: row.firstSeq, lastSeq: row.lastSeq, count: row.eventCount, prev: row.prevChainSha256, chain: row.chainSha256, at },
  );

export const recomputeUpdate = (db: D1Database, day: IsoDate, ok: boolean, at: IsoInstant): Stmt =>
  prepare(db, 'UPDATE audit_digest SET recomputed_at = :at, recompute_ok = :ok WHERE day_ist = :day', { at, ok: ok ? 1 : 0, day });
