// The dashboard's pure rules: its windows, and how a key result and a target stand. No database.
import { describe, expect, it } from 'vitest';
import type { IsoDate } from '@pms/platform/time';
import { asTrend, goalProgress, type GoalFacts, keyResultProgress, meanAchievement, standingOf, statsAsOf, type TargetFacts, trendDates } from './measure.ts';
import { periodOf } from './period.ts';

describe('periodOf', () => {
  it('is the calendar month, quarter or year that holds today, and the one before', () => {
    expect(periodOf('month', '2026-03-31')).toEqual({ key: 'month', from: '2026-03-01', to: '2026-03-31', previousFrom: '2026-02-01', previousTo: '2026-02-28' });
    expect(periodOf('quarter', '2026-01-01')).toEqual({ key: 'quarter', from: '2026-01-01', to: '2026-03-31', previousFrom: '2025-10-01', previousTo: '2025-12-31' });
    expect(periodOf('quarter', '2026-12-09')).toMatchObject({ from: '2026-10-01', to: '2026-12-31', previousFrom: '2026-07-01', previousTo: '2026-09-30' });
    expect(periodOf('year', '2028-06-15')).toMatchObject({ from: '2028-01-01', to: '2028-12-31', previousFrom: '2027-01-01', previousTo: '2027-12-31' });
  });

  it('knows a leap year', () => {
    expect(periodOf('month', '2028-03-10').previousTo).toBe('2028-02-29');
    expect(periodOf('month', '2100-03-10').previousTo).toBe('2100-02-28');
    expect(periodOf('month', '2000-03-10').previousTo).toBe('2000-02-29');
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
