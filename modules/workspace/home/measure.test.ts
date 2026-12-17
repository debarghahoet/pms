// The dashboard's pure rules: its windows, and how a key result and a target stand. No database.
import { describe, expect, it } from 'vitest';
import type { IsoDate } from '@pms/platform/time';
import { asTrend, goalProgress, type GoalFacts, keyResultProgress, meanAchievement, standingOf, statsAsOf, type TargetFacts, trendDates } from './measure.ts';
import { WS_HOME_QUARTERS_MAX } from '@pms/contracts/api';
import { isFuture, offeredQuarters, periodOf, quarterOf } from './period.ts';

describe('periodOf', () => {
  it('is the calendar quarter, both ends included, and the quarter before it', () => {
    expect(periodOf('2026-Q4')).toEqual({ key: '2026-Q4', from: '2026-10-01', to: '2026-12-31', previousFrom: '2026-07-01', previousTo: '2026-09-30' });
    expect(periodOf('2026-Q2')).toEqual({ key: '2026-Q2', from: '2026-04-01', to: '2026-06-30', previousFrom: '2026-01-01', previousTo: '2026-03-31' });
    expect(periodOf('2026-Q3')).toMatchObject({ from: '2026-07-01', to: '2026-09-30' });
  });

  it("makes Q1's previous window the prior year's Q4", () => {
    expect(periodOf('2027-Q1')).toEqual({ key: '2027-Q1', from: '2027-01-01', to: '2027-03-31', previousFrom: '2026-10-01', previousTo: '2026-12-31' });
    expect(periodOf('0001-Q1')).toMatchObject({ previousFrom: '0000-10-01', previousTo: '0000-12-31' });
  });

  it('names the quarter that holds a date, and knows a later one', () => {
    expect(quarterOf('2026-03-31')).toBe('2026-Q1');
    expect(quarterOf('2026-04-01')).toBe('2026-Q2');
    expect(quarterOf('2026-12-09')).toBe('2026-Q4');
    expect(isFuture('2027-Q1', '2026-12-31')).toBe(true);
    expect(isFuture('2026-Q4', '2026-12-31')).toBe(false);
    expect(isFuture('2026-Q3', '2026-12-31')).toBe(false);
  });
});

describe('offeredQuarters', () => {
  it('runs from the first joiner\'s quarter to the current one, oldest first', () => {
    expect(offeredQuarters('2025-11-03', '2026-12-09')).toEqual({ current: '2026-Q4', quarters: ['2025-Q4', '2026-Q1', '2026-Q2', '2026-Q3', '2026-Q4'] });
    expect(offeredQuarters('2026-10-01', '2026-12-09').quarters).toEqual(['2026-Q4']);
  });

  it('is the current quarter alone with nobody joined, or a first day that is yet to come', () => {
    expect(offeredQuarters(null, '2026-12-09').quarters).toEqual(['2026-Q4']);
    expect(offeredQuarters('2027-02-01', '2026-12-09').quarters).toEqual(['2026-Q4']);
  });

  it('holds at most 40 quarters, the newest, and always ends at the current one', () => {
    const { quarters, current } = offeredQuarters('2001-01-02', '2027-02-10');
    expect(current).toBe('2027-Q1');
    expect(quarters).toHaveLength(WS_HOME_QUARTERS_MAX);
    expect(quarters[0]).toBe('2017-Q2');
    expect(quarters.at(-1)).toBe('2027-Q1');
    expect(new Set(quarters).size).toBe(quarters.length);
  });
});

describe('progress', () => {
  it('is where a value sits between its start and its target, and a milestone is all or nothing', () => {
    expect(keyResultProgress('number', 0, 100000, 25000)).toBe(25);
    expect(keyResultProgress('number', 100000, 0, 75000)).toBe(25); // a target below the start
    expect(keyResultProgress('number', 0, 100000, 250000)).toBe(100);
    expect(keyResultProgress('boolean', 0, 1000, 1000)).toBe(100);
    expect(keyResultProgress('number', 5000, 5000, 4000)).toBe(0);
  });

  const goal: GoalFacts = {
    id: 'g', title: 'Goal', status: 'on_track', closed: false, weight: 0, createdAt: '2026-08-01T00:00:00.000Z',
    keyResults: [
      { id: 'a', metric: 'number', start: 0, target: 100000, current: 80000, weight: 3000, createdAt: '2026-08-01T00:00:00.000Z' },
      { id: 'b', metric: 'number', start: 0, target: 100000, current: 0, weight: 1000, createdAt: '2026-08-01T00:00:00.000Z' },
    ],
  };

  it('is the weighted mean of its key results, now and at a date, and not there before it was made', () => {
    expect(goalProgress(goal, new Map(), null)).toBe(60);
    const updates = new Map([['a', [{ value: 40000, createdAt: '2026-08-10T00:00:00.000Z' }, { value: 80000, createdAt: '2026-11-01T00:00:00.000Z' }]]]);
    expect(goalProgress(goal, updates, '2026-09-30' as IsoDate)).toBe(30);
    expect(goalProgress(goal, updates, '2026-07-31' as IsoDate)).toBeNull();
  });

  it('counts the targets attached to it with its key results, now and at a date, by the goals module’s one formula', () => {
    const target = { id: 't', createdAt: '2026-08-01T00:00:00.000Z', direction: 'higher' as const, aggregation: 'sum' as const, targetValue: 100000, entries: [{ on: '2026-09-10', value: 50000 }, { on: '2026-11-10', value: 150000 }] };
    const withTarget: GoalFacts = { ...goal, targets: [target] };
    // key results at 3 and 1 weight (80 and 0), a target at weight 1 reaching 200 now (counted as 100): (80 * 3 + 0 + 100) / 5
    expect(goalProgress(withTarget, new Map(), null)).toBe(68);
    // at the end of September the target has 50 of 100 (the key results are at their start): (0 + 0 + 50) / 5
    expect(goalProgress(withTarget, new Map(), '2026-09-30' as IsoDate)).toBe(10);
  });

  it('reads a goal now from the quarter’s rolled-up figures when they hold it', () => {
    expect(goalProgress(goal, new Map(), null, new Map([['g', 42.5]]))).toBe(42.5);
    expect(goalProgress(goal, new Map(), null, new Map([['other', 1]]))).toBe(60);
    // a past date is read from the history (no update yet: the key results are at their start), whatever the figures say
    expect(goalProgress(goal, new Map(), '2026-09-30' as IsoDate, new Map([['g', 42.5]]))).toBe(0);
  });

  it('draws a trend only from two points', () => {
    expect(trendDates('2026-12-09' as IsoDate)).toHaveLength(6);
    expect(trendDates('2026-12-09' as IsoDate).at(-1)).toBe('2026-12-09');
    expect(asTrend([null, null, 10, null])).toEqual([]);
    expect(asTrend([null, 10, 20])).toEqual([10, 20]);
  });
});

describe('targets', () => {
  const sum: TargetFacts = { id: 't', metricName: 'Calls', periodLabel: 'Q4', periodFrom: '2026-10-01', periodTo: '2026-12-31', targetValue: 100000, direction: 'higher', aggregation: 'sum' };

  it('adds entries up to a date', () => {
    const entries = [{ on: '2026-10-10', value: 1000 }, { on: '2026-11-10', value: 2000 }];
    expect(statsAsOf(entries, '2026-11-01')).toEqual({ count: 1, total: 1000, latest: 1000 });
    expect(statsAsOf(entries, '2026-09-01')).toEqual({ count: 0, total: 0, latest: null });
  });

  it('judges an accumulating target against the share of the period gone, with 10 points of margin', () => {
    expect(standingOf(sum, { count: 1, total: 30000, latest: 30000 }, '2026-12-09')).toEqual({ achievement: 30, pace: 'behind' });
    expect(standingOf(sum, { count: 1, total: 70000, latest: 70000 }, '2026-12-09').pace).toBe('on_pace');
    expect(standingOf(sum, { count: 1, total: 95000, latest: 95000 }, '2026-12-09').pace).toBe('ahead');
    expect(standingOf(sum, { count: 0, total: 0, latest: null }, '2026-10-05').pace).toBe('on_pace'); // the first tenth
    expect(standingOf(sum, { count: 0, total: 0, latest: null }, '2026-12-09').pace).toBe('behind');
    expect(standingOf(sum, { count: 0, total: 0, latest: null }, '2026-09-01').pace).toBeNull(); // not started
  });

  it('judges a level against 100, and inverts a target where lower is better', () => {
    const level: TargetFacts = { ...sum, aggregation: 'latest', direction: 'lower', targetValue: 2000 };
    expect(standingOf(level, { count: 1, total: 4000, latest: 4000 }, '2026-10-20')).toEqual({ achievement: 50, pace: 'behind' });
    expect(standingOf(level, { count: 1, total: 1800, latest: 1800 }, '2026-10-20').pace).toBe('ahead');
  });

  it('takes the mean of achievements, each counted up to 100', () => {
    expect(meanAchievement([])).toBeNull();
    expect(meanAchievement([{ achievement: 250, pace: 'ahead' }, { achievement: 50, pace: 'behind' }])).toBe(75);
  });
});
