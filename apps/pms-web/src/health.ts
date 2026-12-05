// API-006, the health check JOB-24 calls (08 §7.3, §9.7; 07 §12.1): whether this Worker reaches D1, today's quota use
// and the jobs heartbeat. Public and person-free. One read, kept 30 seconds by the route that asked, so a burst of
// checks costs one query. A probe of the Worker shell rather than any module's data: no module owns these rows yet.
import { type Health, Instant } from '@pms/contracts/api';
import { prepare, readBatch } from '@pms/platform/db';
import { log } from '@pms/platform/log';
import type { Budget } from '@pms/platform/quota';
import type { IsoInstant } from '@pms/platform/time';

/** The free plan's daily limits (08 §15.4): Worker requests, D1 rows read and D1 rows written. */
const DAILY = { requests: 100_000, rowsRead: 5_000_000, rowsWritten: 100_000 } as const;
export const HEALTH_CACHE_MS = 30_000;

/** JOB-01's heartbeat (§9.1) and the highest share of a daily limit JOB-11 has measured today (UTC), in percent. */
const READ = `SELECT (SELECT s.last_slot FROM job_schedule s WHERE s.job = 'JOB-01') AS last_tick,
  (SELECT max(q.requests * 100.0 / ${DAILY.requests}, q.rows_read * 100.0 / ${DAILY.rowsRead},
              q.rows_written * 100.0 / ${DAILY.rowsWritten})
     FROM quota_status q WHERE q.day_utc = :day) AS quota_pct`;

/**
 * `ok` says the Worker reached D1. JOB-24 judges the tick's age and the quota against its own limits (§9.7), so neither
 * is folded in, and the answer is 200 either way so a deploy's smoke test can reach it before the first tick.
 */
async function read(db: D1Database | undefined, now: IsoInstant, budget: Budget): Promise<Health> {
  if (db === undefined) return { ok: false, db: false, quotaPct: 0, lastTickAt: null };
  try {
    const [found] = await readBatch(db, [prepare(db, READ, { day: now.slice(0, 10) })], budget);
    const row = found?.results[0] as Record<string, unknown> | undefined;
    const tick = row?.last_tick;
    const pct = row?.quota_pct;
    return {
      ok: true,
      db: true,
      quotaPct: typeof pct === 'number' && Number.isFinite(pct) && pct > 0 ? Math.round(pct * 10) / 10 : 0,
      // The contract's instant, or nothing: JOB-24 then reports the heartbeat as missing.
      lastTickAt: Instant.safeParse(tick).success ? (tick as string) : null,
    };
  } catch (e) {
    log.failure('health.db', e);
    return { ok: false, db: false, quotaPct: 0, lastTickAt: null };
  }
}

/** A reader with its own 30-second memory: one per route table, so one per isolate in a deploy. */
export function healthReader(): (db: D1Database | undefined, now: IsoInstant, budget: Budget) => Promise<Health> {
  let kept: { readonly at: number; readonly body: Health } | null = null;
  return async (db, now, budget) => {
    const at = Date.parse(now);
    if (kept !== null && at >= kept.at && at - kept.at < HEALTH_CACHE_MS) return kept.body;
    const body = await read(db, now, budget);
    kept = { at, body };
    return body;
  };
}
