// The goals chart's arithmetic: the weeks of a quarter, the mean progress at each week's end from the update history, and the
// approvals waiting by week. No database.
import { describe, expect, it } from 'vitest';
import { settleLastWeek, waitingByWeek, weeklyProgress, weeksOf } from './weekly.ts';

const Q4 = { from: '2026-10-01', to: '2026-12-31' };

describe('weeksOf', () => {
  it('counts back from today, a week apart, to the first day of the quarter', () => {
    const weeks = weeksOf(Q4, '2026-12-09');
    expect(weeks.at(-1)).toBe('2026-12-09');
    expect(weeks.at(-2)).toBe('2026-12-02');
    expect(weeks[0]).toBe('2026-10-07');
    expect(weeks.length).toBeLessThanOrEqual(14);
  });

  it('ends on the last day of a quarter that is over, and is empty for one that has not begun', () => {
    expect(weeksOf({ from: '2026-07-01', to: '2026-09-30' }, '2026-12-09').at(-1)).toBe('2026-09-30');
    expect(weeksOf({ from: '2027-01-01', to: '2027-03-31' }, '2026-12-09')).toEqual([]);
  });
});

const goal = (id: string, status: 'on_track' | 'at_risk' | 'off_track', createdAt = '2026-09-01T00:00:00.000Z') => ({ id, status, createdAt });
const kr = (id: string, objectiveId: string, weight = 1000, createdAt = '2026-09-01T00:00:00.000Z') => ({ id, objectiveId, metric: 'number', start: 0, target: 100_000, weight, createdAt });

describe('weeklyProgress', () => {
  const goals = [goal('g1', 'on_track'), goal('g2', 'at_risk')];
  const krs = [kr('k1', 'g1'), kr('k2', 'g2')];
  const updates = new Map([
    ['k1', [{ value: 20_000, createdAt: '2026-10-05T04:00:00.000Z' }, { value: 60_000, createdAt: '2026-11-20T04:00:00.000Z' }]],
    ['k2', [{ value: 10_000, createdAt: '2026-11-02T04:00:00.000Z' }]],
  ]);
  const weeks = ['2026-10-01', '2026-10-08', '2026-11-05', '2026-11-26'];

  it('reads each key result at the end of each week: its latest update by then, else where it started', () => {
    expect(weeklyProgress(goals, krs, updates, weeks)).toEqual([0, 10, 15, 35]);
  });

  it('draws one line for the goals that pass the filter, and none before they existed', () => {
    expect(weeklyProgress(goals, krs, updates, weeks, (g) => g.status === 'on_track')).toEqual([0, 20, 20, 60]);
    expect(weeklyProgress([goal('late', 'on_track', '2026-11-10T00:00:00.000Z')], [kr('kl', 'late', 1000, '2026-11-10T00:00:00.000Z')], new Map(), weeks)).toEqual([null, null, null, 0]);
  });

  it('weights the key results of a goal', () => {
    const two = [kr('a', 'g1', 3000), kr('b', 'g1', 1000)];
    const up = new Map([['a', [{ value: 100_000, createdAt: '2026-10-02T00:00:00.000Z' }]]]);
    expect(weeklyProgress([goal('g1', 'on_track')], two, up, ['2026-10-08'])).toEqual([75]);
  });
});

describe('waitingByWeek', () => {
  it('counts the goals submitted by the end of each week and not yet decided', () => {
    const sent = [
      { submittedAt: '2026-10-05T04:00:00.000Z', decidedAt: '2026-10-20T04:00:00.000Z' },
      { submittedAt: '2026-10-12T04:00:00.000Z', decidedAt: null },
    ];
    expect(waitingByWeek(sent, ['2026-10-08', '2026-10-15', '2026-10-25'])).toEqual([1, 2, 1]);
  });
});

describe('settleLastWeek', () => {
  const series = () => ({ all: [10, 20, 30] as (number | null)[], onTrack: [10, 20, 30] as (number | null)[], atRisk: [null, 5, 8] as (number | null)[], offTrack: [null, null, null] as (number | null)[] });
  const goals = [
    { status: 'on_track', progress: 80 },
    { status: 'on_track', progress: 60 },
    { status: 'at_risk', progress: 40 },
  ];

  it('makes the last week, when it is today, the mean of the listed goals as they stand, in every series', () => {
    const s = series();
    settleLastWeek(s, ['2026-12-01', '2026-12-08', '2026-12-10'], '2026-12-10', goals);
    expect(s.all).toEqual([10, 20, 60]); // (80 + 60 + 40) / 3, as the figures above the chart say
    expect(s.onTrack).toEqual([10, 20, 70]);
    expect(s.atRisk).toEqual([null, 5, 40]);
    expect(s.offTrack).toEqual([null, null, null]); // none off track: no point, as before
  });

  it('leaves a quarter that is over, or a chart with no weeks, as the key results say', () => {
    const over = series();
    settleLastWeek(over, ['2026-12-01', '2026-12-08', '2026-12-31'], '2027-01-05', goals);
    expect(over.all).toEqual([10, 20, 30]);
    const none = series();
    settleLastWeek(none, [], '2026-12-10', goals);
    expect(none.all).toEqual([10, 20, 30]);
  });
});
