// Home's period is a calendar quarter key, `YYYY-Qn`, and nothing else.
import { describe, expect, it } from 'vitest';
import { WS_HOME_QUARTERS_MAX, WsHomePeriods, WsHomeQuarter, WsHomeQuery } from './ws-home.ts';

describe('the home read\'s quarter', () => {
  it('is a four-digit year, "-Q" and 1 to 4', () => {
    for (const key of ['2026-Q1', '2026-Q4', '1999-Q3']) expect(WsHomeQuarter.safeParse(key).success).toBe(true);
    for (const key of ['2026-Q0', '2026-Q5', '26-Q1', '2026-q1', '2026-Q1 ', ' 2026-Q1', '2026-Q12', '2026-01', '2026', 'quarter', 'month', 'year', '']) {
      expect(WsHomeQuarter.safeParse(key).success, key).toBe(false);
    }
  });

  it('is optional in the query, and the old windows are refused', () => {
    expect(WsHomeQuery.safeParse({}).success).toBe(true);
    expect(WsHomeQuery.safeParse({ period: '2026-Q4' }).success).toBe(true);
    for (const period of ['month', 'quarter', 'year', '2026-Q5']) expect(WsHomeQuery.safeParse({ period }).success, period).toBe(false);
    expect(WsHomeQuery.safeParse({ period: '2026-Q4', extra: 1 }).success).toBe(false);
  });

  it('offers at least one quarter and at most 40', () => {
    const quarters = (n: number) => Array.from({ length: n }, (_, i) => `${2000 + Math.floor(i / 4)}-Q${(i % 4) + 1}`);
    expect(WsHomePeriods.safeParse({ current: '2026-Q4', quarters: [] }).success).toBe(false);
    expect(WsHomePeriods.safeParse({ current: '2026-Q4', quarters: ['2026-Q4'] }).success).toBe(true);
    expect(WsHomePeriods.safeParse({ current: '2026-Q4', quarters: quarters(WS_HOME_QUARTERS_MAX) }).success).toBe(true);
    expect(WsHomePeriods.safeParse({ current: '2026-Q4', quarters: quarters(WS_HOME_QUARTERS_MAX + 1) }).success).toBe(false);
  });
});
