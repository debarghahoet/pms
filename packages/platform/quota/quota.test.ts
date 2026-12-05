import { describe, expect, it } from 'vitest';
import { AppError } from '../errors/index.ts';
import { Budget, JOB_CHUNK_LIMITS, REQUEST_LIMITS, TICK_LIMITS } from './index';

function reasonOf(fn: () => void): string | undefined {
  try {
    fn();
  } catch (e) {
    return e instanceof AppError ? `${e.code}:${e.reason}` : 'other';
  }
  return undefined;
}

describe('platform/quota budgets', () => {
  it('uses the LL-13, LL-23 and §9.1 limits', () => {
    expect(REQUEST_LIMITS).toEqual({ queries: 20, subrequests: 40 });
    expect(TICK_LIMITS).toEqual({ queries: 45, subrequests: 50 });
    expect(JOB_CHUNK_LIMITS).toEqual({ queries: 20, subrequests: 8 });
  });

  it('allows exactly the limit, then refuses without counting the refusal', () => {
    const b = new Budget(REQUEST_LIMITS);
    for (let i = 0; i < 20; i++) b.countQuery();
    expect(reasonOf(() => b.countQuery())).toBe('INTERNAL:query_budget_exceeded');
    for (let i = 0; i < 40; i++) b.countSubrequest();
    expect(reasonOf(() => b.countSubrequest())).toBe('INTERNAL:subrequest_budget_exceeded');
    expect(b.usage()).toEqual({ q: 20, sr: 40, rr: 0, rw: 0 });
    expect(b.left()).toEqual({ queries: 0, subrequests: 0 });
  });

  it('counts a job chunk against the tick, and stops at whichever runs out first', () => {
    const tick = new Budget(TICK_LIMITS);
    for (let i = 0; i < 30; i++) tick.countQuery();
    const chunk = tick.child(JOB_CHUNK_LIMITS);
    expect(chunk.left()).toEqual({ queries: 15, subrequests: 8 });
    for (let i = 0; i < 15; i++) chunk.countQuery();
    expect(reasonOf(() => chunk.countQuery())).toBe('INTERNAL:query_budget_exceeded');
    expect(tick.usage().q).toBe(45);
    for (let i = 0; i < 8; i++) chunk.countSubrequest();
    expect(reasonOf(() => chunk.countSubrequest())).toBe('INTERNAL:subrequest_budget_exceeded');
    expect(tick.left().subrequests).toBe(42);
  });

  it('adds rows as D1 reports them, up the chain', () => {
    const tick = new Budget(TICK_LIMITS);
    const chunk = tick.child(JOB_CHUNK_LIMITS);
    chunk.addRows(31, 3);
    tick.addRows(5, 0);
    expect(chunk.usage()).toEqual({ q: 0, sr: 0, rr: 31, rw: 3 });
    expect(tick.usage()).toEqual({ q: 0, sr: 0, rr: 36, rw: 3 });
  });
});
