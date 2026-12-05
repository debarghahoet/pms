// JOB-19's decisions (08 §9.6, AZ-104), pure so that every rule is tested without D1. jobs.ts reads
// the chain's state and a page of events, calls these, and turns the outcome into statements.
//
// The chain covers every event exactly once. A day is a contiguous run of `seq`. It starts after the
// previous day's last event and ends before the first event stamped on a later IST day, or at the end
// of the table once the day has settled at 00:15 IST the next day, when JOB-19 runs. An event stamped
// just before midnight but committed after a later one therefore belongs to the later day. A day with
// no events still gets a row, so every day has a value to email. At most one day completes in a tick.
// The cursor holds the running hash between ticks; everything else is re-derived from audit_digest
// each tick, so a stale or unreadable cursor costs a restart, never a wrong digest.
//
// On Mondays the run then recomputes the previous week (§9.6) from the events, one day at a time.
// The window is fixed in the cursor when the digest phase ends, so a run that crosses midnight still
// checks the same seven days.
import { AppError } from '@pms/platform/errors';
import { addDays, addMs, type IsoDate, type IsoInstant, isIsoDate, isIsoInstant, istClock, istDate } from '@pms/platform/time';
import { canonicalLine, chainLink, GENESIS_CHAIN } from './chain.ts';
import { Sha256, type Sha256State } from './sha256.ts';

/** 08 §9.2: 500 events a tick. */
export const DIGEST_CHUNK = 500;
/** JOB-19's day starts at 00:15 IST: until then the previous IST day may still be receiving events. */
const SETTLE_MS = 15 * 60_000;
/** 08 §9.6: Mondays recompute the previous week. */
const VERIFY_DAYS = 7;
const MONDAY = 1;
const SHA256_HEX = /^[0-9a-f]{64}$/;

/** A row of audit_digest. */
export interface DigestRow {
  readonly dayIst: IsoDate;
  readonly firstSeq: number;
  readonly lastSeq: number;
  readonly eventCount: number;
  readonly prevChainSha256: string;
  readonly chainSha256: string;
}

/** An audit_event row as D1 returns it. */
export type EventRow = Readonly<Record<string, unknown>>;

/** What a tick reads before deciding. */
export interface ChainState {
  /** The latest audit_digest row. */
  readonly tip: DigestRow | null;
  /** The earliest audit_digest row: where the chain begins. */
  readonly head: DigestRow | null;
  /** The first audit_event, where the chain begins when no day has been digested. */
  readonly firstEvent: { readonly seq: number; readonly occurredAt: string } | null;
  /** audit_digest rows from the day before the verify window to its last day; empty outside verification. */
  readonly window: readonly DigestRow[];
}

interface DigestCursor {
  readonly phase: 'digest';
  readonly day: IsoDate;
  readonly prevChain: string;
  readonly firstSeq: number;
  /** The last `seq` hashed, or firstSeq − 1. */
  readonly after: number;
  readonly count: number;
  readonly sha: Sha256State;
}

interface VerifyCursor {
  readonly phase: 'verify';
  readonly from: IsoDate;
  readonly to: IsoDate;
  readonly day: IsoDate;
  /** The last `seq` hashed, or null before the day's first page. */
  readonly after: number | null;
  readonly count: number;
  readonly sha: Sha256State;
}

export type JobCursor = DigestCursor | VerifyCursor | { readonly phase: 'start' };

/** job_run.cursor_json's default (08 §9.1): a run starts from audit_digest. */
export const START_CURSOR = '{}';
const START: JobCursor = { phase: 'start' };
const EMPTY_SHA: Sha256State = new Sha256().state();

/** A tick's outcome: the next cursor, and at most one digested or recomputed day. */
export interface TickOutcome {
  readonly cursor: string;
  readonly done: boolean;
  /** Inserted behind a guard that the chain still ends where this tick found it. */
  readonly digest?: { readonly row: DigestRow; readonly startsChain: boolean };
  /** `stored` is false when the day's row is missing, so there is no row to mark. */
  readonly recompute?: { readonly dayIst: IsoDate; readonly ok: boolean; readonly chainSha256: string | null; readonly stored: boolean };
}

export type TickPlan =
  | { readonly kind: 'none'; readonly outcome: TickOutcome }
  /** Read events with `seq > cursor.after`. */
  | { readonly kind: 'digest'; readonly cursor: DigestCursor; readonly startsChain: boolean }
  /** Read events with `after < seq ≤ row.lastSeq`. */
  | {
      readonly kind: 'verify';
      readonly cursor: VerifyCursor;
      readonly after: number;
      readonly row: DigestRow;
      readonly prev: DigestRow | undefined;
      readonly startsChain: boolean;
    };

const unreadable = () => new AppError('INTERNAL', { reason: 'audit_event_unreadable' });
const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const isDay = (v: unknown): v is IsoDate => typeof v === 'string' && isIsoDate(v);

function isSha(v: unknown): v is Sha256State {
  try {
    Sha256.restore(v);
    return true;
  } catch {
    return false;
  }
}

/** job_run.cursor_json as this job wrote it; anything else starts again from audit_digest. */
export function parseCursor(json: string): JobCursor {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return START;
  }
  if (typeof parsed !== 'object' || parsed === null) return START;
  const c = parsed as Record<string, unknown>;
  const { day, after, count, sha } = c;
  if (!isDay(day) || !isCount(count) || !isSha(sha)) return START;
  if (c.phase === 'digest') {
    const { prevChain, firstSeq } = c;
    if (typeof prevChain !== 'string' || !SHA256_HEX.test(prevChain) || !isCount(firstSeq) || firstSeq < 1) return START;
    if (!isCount(after) || after < firstSeq - 1 || count > after - firstSeq + 1) return START;
    return { phase: 'digest', day, prevChain, firstSeq, after, count, sha };
  }
  if (c.phase === 'verify') {
    const { from, to } = c;
    if (!isDay(from) || !isDay(to) || from > to || day < from || day > to) return START;
    if (after !== null && !isCount(after)) return START;
    return { phase: 'verify', from, to, day, after, count, sha };
  }
  return START;
}

/** The latest IST day that can be digested at `now`: yesterday, from 00:15 IST. */
export function lastSettledDay(now: IsoInstant): IsoDate {
  return addDays(istClock(addMs(now, -SETTLE_MS)).date, -1);
}

const digestAt = (day: IsoDate, prevChain: string, firstSeq: number): DigestCursor => ({
  phase: 'digest',
  day,
  prevChain,
  firstSeq,
  after: firstSeq - 1,
  count: 0,
  sha: EMPTY_SHA,
});

const verifyAt = (from: IsoDate, to: IsoDate, day: IsoDate): VerifyCursor => ({ phase: 'verify', from, to, day, after: null, count: 0, sha: EMPTY_SHA });

/** The day after the chain's end, or the first event's day when nothing has been digested. */
function freshDigest({ tip, firstEvent }: ChainState): DigestCursor | null {
  if (tip !== null) return digestAt(addDays(tip.dayIst, 1), tip.chainSha256, tip.lastSeq + 1);
  if (firstEvent === null) return null;
  if (!isIsoInstant(firstEvent.occurredAt)) throw unreadable();
  return digestAt(istDate(firstEvent.occurredAt), GENESIS_CHAIN, firstEvent.seq);
}

/** Nothing left to digest: the run ends, or on Monday's job day moves on to recompute the week. */
function endOfDigest(now: IsoInstant): Pick<TickOutcome, 'cursor' | 'done'> {
  const clock = istClock(addMs(now, -SETTLE_MS));
  if (clock.weekday !== MONDAY) return { cursor: START_CURSOR, done: true };
  const to = addDays(clock.date, -1);
  const from = addDays(to, 1 - VERIFY_DAYS);
  return { cursor: JSON.stringify(verifyAt(from, to, from)), done: false };
}

function nextVerify(cursor: VerifyCursor): Pick<TickOutcome, 'cursor' | 'done'> {
  const next = addDays(cursor.day, 1);
  if (next > cursor.to) return { cursor: START_CURSOR, done: true };
  return { cursor: JSON.stringify(verifyAt(cursor.from, cursor.to, next)), done: false };
}

function planVerify(cursor: VerifyCursor, { head, window }: ChainState): TickPlan {
  // Days before the chain's first day have nothing to check.
  const day = head !== null && cursor.day < head.dayIst ? head.dayIst : cursor.day;
  if (head === null || day > cursor.to) return { kind: 'none', outcome: { cursor: START_CURSOR, done: true } };
  const at = day === cursor.day ? cursor : verifyAt(cursor.from, cursor.to, day);
  const row = window.find((r) => r.dayIst === day);
  if (row === undefined) {
    // A day inside the chain has lost its row.
    return { kind: 'none', outcome: { ...nextVerify(at), recompute: { dayIst: day, ok: false, chainSha256: null, stored: false } } };
  }
  const startsChain = day === head.dayIst;
  const prev = startsChain ? undefined : window.find((r) => r.dayIst === addDays(day, -1));
  return { kind: 'verify', cursor: at, after: at.after ?? row.firstSeq - 1, row, prev, startsChain };
}

/** Where this tick works: continuing the cursor when it still fits the chain, else from audit_digest. */
export function planTick(cursor: JobCursor, state: ChainState, now: IsoInstant): TickPlan {
  if (cursor.phase === 'verify') return planVerify(cursor, state);
  const fresh = freshDigest(state);
  if (fresh === null || fresh.day > lastSettledDay(now)) return { kind: 'none', outcome: endOfDigest(now) };
  const same = cursor.phase === 'digest' && cursor.day === fresh.day && cursor.prevChain === fresh.prevChain && cursor.firstSeq === fresh.firstSeq;
  return { kind: 'digest', cursor: same ? cursor : fresh, startsChain: state.tip === null };
}

function line(row: EventRow): string {
  try {
    return canonicalLine(row);
  } catch (e) {
    if (e instanceof RangeError) throw unreadable();
    throw e;
  }
}

/**
 * Hashes a page of events (`seq > cursor.after`, in order, at most `chunk`) into the day. The day
 * completes at the first event of a later day, or at a short page: the end of the table.
 */
export function foldDigest(plan: Extract<TickPlan, { kind: 'digest' }>, page: readonly EventRow[], chunk: number, now: IsoInstant): TickOutcome {
  const { cursor } = plan;
  const hash = Sha256.restore(cursor.sha);
  let { after, count } = cursor;
  let ended = page.length < chunk;
  for (const event of page) {
    const at = event.occurred_at;
    if (typeof at !== 'string' || !isIsoInstant(at)) throw unreadable();
    if (istDate(at) > cursor.day) {
      ended = true;
      break;
    }
    hash.update(line(event));
    count++;
    after = event.seq as number; // checked by canonicalLine
  }
  if (!ended) return { cursor: JSON.stringify({ ...cursor, after, count, sha: hash.state() }), done: false };
  const row: DigestRow = {
    dayIst: cursor.day,
    firstSeq: cursor.firstSeq,
    lastSeq: after,
    eventCount: count,
    prevChainSha256: cursor.prevChain,
    chainSha256: chainLink(cursor.prevChain, hash.hex()),
  };
  const next = addDays(cursor.day, 1) <= lastSettledDay(now) ? { cursor: START_CURSOR, done: false } : endOfDigest(now);
  return { ...next, digest: { row, startsChain: plan.startsChain } };
}

/**
 * Hashes a page of a stored day's events again (`after < seq ≤ row.lastSeq`, at most `chunk`). The
 * day is ok when its count matches, its stored previous value and recomputed day hash give its stored
 * value, and it links to the day before: that day's value and next `seq`, or the 32 zero bytes for
 * the chain's first day. An unreadable event fails the day instead of stopping the job.
 */
export function foldVerify(plan: Extract<TickPlan, { kind: 'verify' }>, page: readonly EventRow[], chunk: number): TickOutcome {
  const { cursor, row, prev, startsChain } = plan;
  const hash = Sha256.restore(cursor.sha);
  let { after } = plan;
  let { count } = cursor;
  let readable = true;
  for (const event of page) {
    let text: string;
    try {
      text = canonicalLine(event);
    } catch (e) {
      if (!(e instanceof RangeError)) throw e;
      readable = false;
      break;
    }
    hash.update(text);
    count++;
    after = event.seq as number; // checked by canonicalLine
  }
  if (readable && page.length === chunk && after < row.lastSeq) {
    return { cursor: JSON.stringify({ ...cursor, after, count, sha: hash.state() }), done: false };
  }
  const chainSha256 = readable ? chainLink(row.prevChainSha256, hash.hex()) : null;
  const linked = startsChain
    ? row.prevChainSha256 === GENESIS_CHAIN
    : prev !== undefined && prev.chainSha256 === row.prevChainSha256 && prev.lastSeq + 1 === row.firstSeq;
  const ok = chainSha256 === row.chainSha256 && count === row.eventCount && linked;
  return { ...nextVerify(cursor), recompute: { dayIst: row.dayIst, ok, chainSha256, stored: true } };
}

/** An audit_digest row as D1 returns it, checked; a row this job could not have written stops it. */
export function digestRow(raw: unknown): DigestRow {
  const unreadableRow = () => new AppError('INTERNAL', { reason: 'audit_digest_unreadable' });
  if (typeof raw !== 'object' || raw === null) throw unreadableRow();
  const { day_ist, first_seq, last_seq, event_count, prev_chain_sha256, chain_sha256 } = raw as Record<string, unknown>;
  if (
    !isDay(day_ist) ||
    !isCount(first_seq) ||
    !isCount(last_seq) ||
    !isCount(event_count) ||
    typeof prev_chain_sha256 !== 'string' ||
    !SHA256_HEX.test(prev_chain_sha256) ||
    typeof chain_sha256 !== 'string' ||
    !SHA256_HEX.test(chain_sha256)
  ) {
    throw unreadableRow();
  }
  return { dayIst: day_ist, firstSeq: first_seq, lastSeq: last_seq, eventCount: event_count, prevChainSha256: prev_chain_sha256, chainSha256: chain_sha256 };
}
