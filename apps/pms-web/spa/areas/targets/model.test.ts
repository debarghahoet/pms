// The pure parts of the targets screens: the query string, values written for their unit, period presets and the figures.
import type { WsTarget } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { formatValue, headline, matchesPace, paceChip, periodEnded, periodIsValid, periodPresets, takesEntries, targetsHref, targetsSearch } from './model.ts';

const target = (more: Partial<WsTarget>): WsTarget => ({
  id: '00000000-0000-4000-8000-000000000001',
  subject: { id: '00000000-0000-4000-8000-000000000002', displayName: 'Report A1', designation: null, department: null },
  setBy: { id: '00000000-0000-4000-8000-000000000003', displayName: 'Manager A' },
  metricName: 'Leads',
  unit: 'number',
  direction: 'higher',
  aggregation: 'sum',
  cadence: 'daily',
  periodLabel: 'December 2026',
  periodFrom: '2026-12-01',
  periodTo: '2026-12-31',
  targetValue: 1_000_000,
  state: 'active',
  actualValue: 400_000,
  achievementPercent: 40,
  elapsedPercent: 29,
  pace: 'ahead',
  entryCount: 2,
  lastEntryOn: '2026-12-08',
  entryDue: false,
  trend: [],
  ...more,
});

describe('the query string', () => {
  it('keeps only the keys it knows, and a drawer mode only with a target', () => {
    expect(targetsSearch({ view: 'team', scope: 'past', dept: 'x', pace: 'behind', target: 't1', do: 'edit', extra: 1 })).toEqual({ view: 'team', scope: 'past', dept: 'x', pace: 'behind', target: 't1', do: 'edit' });
    expect(targetsSearch({ view: 'other', scope: 'current', pace: 'nope', do: 'edit' })).toEqual({ view: undefined, scope: undefined, dept: undefined, pace: undefined, target: undefined, do: undefined });
  });
  it('writes an address with the keys that are set, and none when none are', () => {
    expect(targetsHref({})).toBe('/targets');
    expect(targetsHref({ view: 'team', scope: 'past' }, { pace: 'behind', scope: undefined })).toBe('/targets?view=team&pace=behind');
  });
});

describe('formatValue', () => {
  it('writes a value for its unit in the Indian format', () => {
    expect(formatValue('number', 12_345_678_000)).toBe('1,23,45,678');
    expect(formatValue('currency', 125_000_000)).toBe('₹1,25,000');
    expect(formatValue('currency', 12_500)).toBe('₹12.5');
    expect(formatValue('percent', 42_500)).toBe('42.5%');
  });
});

describe('periodPresets', () => {
  it('names this month, next month and this quarter, with their first and last days', () => {
    expect(periodPresets('2026-12-09')).toEqual([
      { key: 'month', label: 'December 2026', from: '2026-12-01', to: '2026-12-31' },
      { key: 'nextMonth', label: 'January 2027', from: '2027-01-01', to: '2027-01-31' },
      { key: 'quarter', label: 'October to December 2026', from: '2026-10-01', to: '2026-12-31' },
    ]);
    expect(periodPresets('2027-02-10')[0]).toMatchObject({ to: '2027-02-28' });
    expect(periodPresets('2028-02-10')[0]).toMatchObject({ to: '2028-02-29' });
  });
  it('accepts a period in order of at most 400 days', () => {
    expect(periodIsValid('2026-12-01', '2026-12-31')).toBe(true);
    expect(periodIsValid('2026-12-31', '2026-12-01')).toBe(false);
    expect(periodIsValid('2026-01-01', '2027-12-31')).toBe(false);
    expect(periodIsValid('2026-02-30', '2026-03-01')).toBe(false);
  });
});

describe('status and figures', () => {
  it('gives each pace a word, and a status filter picks on track, behind or due', () => {
    expect(paceChip('behind').label).toBe('Behind');
    expect(paceChip(null).label).toBe('Not started');
    expect(matchesPace(target({ pace: 'on_pace' }), 'on_track')).toBe(true);
    expect(matchesPace(target({ pace: 'behind' }), 'on_track')).toBe(false);
    expect(matchesPace(target({ entryDue: true }), 'due')).toBe(true);
    expect(matchesPace(target({}), undefined)).toBe(true);
  });
  it('counts the headline figures and caps each achievement at 100 for the average', () => {
    const figures = headline([target({ pace: 'ahead', achievementPercent: 300, elapsedPercent: 50 }), target({ pace: 'behind', achievementPercent: 20, elapsedPercent: 50, entryDue: true }), target({ pace: 'on_pace', achievementPercent: 60, elapsedPercent: 20 })]);
    expect(figures).toEqual({ total: 3, onTrack: 2, behind: 1, due: 1, averageAchievement: 60, averageElapsed: 40 });
    expect(headline([]).averageAchievement).toBe(0);
  });
});

describe('what a target takes today', () => {
  it('takes an entry once its period has started, until it is archived, and late entries after it ends', () => {
    expect(takesEntries({ state: 'active', periodFrom: '2026-12-01' }, '2026-12-09')).toBe(true);
    expect(takesEntries({ state: 'active', periodFrom: '2026-12-09' }, '2026-12-09')).toBe(true);
    expect(takesEntries({ state: 'active', periodFrom: '2027-01-01' }, '2026-12-09')).toBe(false);
    expect(takesEntries({ state: 'archived', periodFrom: '2026-12-01' }, '2026-12-09')).toBe(false);
  });

  it('calls a period ended only after its last day', () => {
    expect(periodEnded({ periodTo: '2026-12-09' }, '2026-12-09')).toBe(false);
    expect(periodEnded({ periodTo: '2026-12-08' }, '2026-12-09')).toBe(true);
  });
});
