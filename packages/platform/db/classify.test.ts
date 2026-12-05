import { describe, expect, it } from 'vitest';
import { classifyD1Error, QUOTA_TEXT } from './classify';

/** An error shaped as D1 throws it: prefixed message, inner text on the cause. */
function d1Error(inner: string): Error {
  return new Error(`D1_ERROR: ${inner}`, { cause: new Error(inner) });
}

describe('classifyD1Error on the texts the WI-LL-01 spike saw on remote D1', () => {
  it('U1: the version trigger’s stale', () => {
    expect(classifyD1Error(d1Error('stale: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_TRIGGER)'))).toEqual({ kind: 'stale', reason: 'd1:stale' });
  });

  it('U3: the batch_guard CHECK', () => {
    expect(classifyD1Error(d1Error('CHECK constraint failed: guard_failed: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_CHECK)')).kind).toBe('guard_failed');
  });

  it('U2: the audit dedupe key, and any other UNIQUE', () => {
    expect(classifyD1Error(d1Error('UNIQUE constraint failed: audit_event.dedupe_key: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_UNIQUE)'))).toEqual({
      kind: 'idempotent_replay',
      reason: 'unique:audit_event.dedupe_key',
    });
    expect(classifyD1Error(d1Error('UNIQUE constraint failed: notification.natural_key: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_UNIQUE)'))).toEqual({
      kind: 'duplicate',
      reason: 'unique:notification.natural_key',
    });
    expect(classifyD1Error(d1Error('UNIQUE constraint failed: other.dedupe_key: SQLITE_CONSTRAINT')).kind).toBe('duplicate');
  });

  it('matches inner text, not look-alikes', () => {
    expect(classifyD1Error(d1Error('CHECK constraint failed: guard_failed_other: SQLITE_CONSTRAINT')).kind).toBe('other');
    expect(classifyD1Error(d1Error("no such table: sync_stale: SQLITE_ERROR")).kind).toBe('other');
    expect(classifyD1Error(d1Error('UNIQUE constraint failed: stale_marker.id: SQLITE_CONSTRAINT')).kind).toBe('duplicate');
  });

  it('reports anything else as other, with the SQLite code as the reason', () => {
    expect(classifyD1Error(d1Error('near "SELEC": syntax error at offset 0: SQLITE_ERROR'))).toEqual({ kind: 'other', reason: 'd1:SQLITE_ERROR' });
    expect(classifyD1Error(new TypeError('x'))).toEqual({ kind: 'other', reason: 'd1:unknown' });
    expect(classifyD1Error('not an error')).toEqual({ kind: 'other', reason: 'd1:unknown' });
  });
});

// The texts below are D1's documented error messages (developers.cloudflare.com/d1/observability/debug-d1/,
// read 5 Dec 2026), plus SQLite's own limit errors seen on local D1. None has been seen on an exhausted account.
describe('U9 (documented text, not yet seen on an exhausted account): the quota pattern', () => {
  it('matches the documented daily row read and write limits', () => {
    for (const text of [
      "D1_ERROR: Your account has exceeded D1's free tier daily row read limit.",
      "D1_ERROR: Your account has exceeded D1's free tier daily row write limit.",
    ]) {
      expect(QUOTA_TEXT.test(text), text).toBe(true);
      expect(classifyD1Error(new Error(text)), text).toEqual({ kind: 'quota', reason: 'd1:quota' });
    }
  });

  it('leaves limits that do not reset at midnight, and SQL that mentions LIMIT, as other', () => {
    for (const text of [
      "D1_ERROR: Your account has exceeded D1's maximum account storage limit, please contact Cloudflare to raise your limit",
      'D1_ERROR: Exceeded maximum DB size.',
      'D1_ERROR: D1 query result exceeded the maximum response size limit of 50 MB',
      "D1_ERROR: D1 DB's isolate exceeded its memory limit and was reset.",
      'D1_ERROR: D1 DB exceeded its CPU time limit and was reset.',
      'D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window',
      'D1_ERROR: near "LIMIT": syntax error at offset 40: SQLITE_ERROR',
      'D1_ERROR: too many SQL variables: SQLITE_ERROR',
      'D1_ERROR: too many terms in compound SELECT: SQLITE_ERROR',
      'D1_ERROR: LIKE or GLOB pattern too complex: SQLITE_ERROR',
      'D1_ERROR: Too many API requests by single worker invocation',
    ]) {
      expect(classifyD1Error(new Error(text)).kind, text).toBe('other');
    }
  });
});
