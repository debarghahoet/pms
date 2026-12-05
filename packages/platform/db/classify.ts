// Reading D1's error text (08 §2.4, §5.0). D1 wraps SQLite's message as
// `D1_ERROR: <inner text>: SQLITE_CONSTRAINT (extended: …)`, on the error and on its cause, so the
// patterns match the inner text only. The WI-LL-01 spike confirmed the guard, stale and UNIQUE texts
// on remote D1 (U1–U3). The daily-limit text (U9) is not yet known: QUOTA_TEXT is a guess to replace.

export type D1ErrorKind = 'guard_failed' | 'stale' | 'idempotent_replay' | 'duplicate' | 'quota' | 'other';

export interface D1ErrorClass {
  readonly kind: D1ErrorKind;
  /** An identifier for the log (LL-25): a constraint or SQLite code, never values. */
  readonly reason: string;
}

const GUARD_TEXT = /CHECK constraint failed: guard_failed\b/;
const STALE_TEXT = /(?:^|:\s)stale(?::|\s|$)/; // RAISE(ABORT, 'stale') from the version trigger (§3.14)
const UNIQUE_TEXT = /UNIQUE constraint failed: ([a-z0-9_.]+(?:, [a-z0-9_.]+)*)/;
const DEDUPE_TARGET = 'audit_event.dedupe_key'; // ux_audit_dedupe (§3.12): an Idempotency-Key seen before
/** U9, unverified: D1's wording when a daily limit is exhausted. Excludes SQL that merely says LIMIT. */
export const QUOTA_TEXT =
  /\b(?:exceeded|reached)\b[^:]{0,60}\b(?:limit|quota)\b|\b(?:limit|quota)\b[^:]{0,60}\b(?:exceeded|reached)\b|\b(?:daily|day's)\s+(?:limit|quota)\b/i;
const SQLITE_CODE = /SQLITE_[A-Z_]+/;

function textOf(e: unknown): string {
  if (!(e instanceof Error)) return '';
  return e.cause instanceof Error ? `${e.message}\n${e.cause.message}` : e.message;
}

export function classifyD1Error(e: unknown): D1ErrorClass {
  const text = textOf(e);
  if (GUARD_TEXT.test(text)) return { kind: 'guard_failed', reason: 'd1:guard_failed' };
  const unique = UNIQUE_TEXT.exec(text);
  if (unique) {
    const target = unique[1] ?? '';
    return { kind: target === DEDUPE_TARGET ? 'idempotent_replay' : 'duplicate', reason: `unique:${target}` };
  }
  if (STALE_TEXT.test(text)) return { kind: 'stale', reason: 'd1:stale' };
  if (QUOTA_TEXT.test(text)) return { kind: 'quota', reason: 'd1:quota' };
  return { kind: 'other', reason: `d1:${SQLITE_CODE.exec(text)?.[0] ?? 'unknown'}` };
}
