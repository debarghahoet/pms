// The rules of measure.ts: aggregate, achievement (inverted when lower is better), the share of the period gone, the pace
// and when an entry is due. Numbers are integers in thousandths and dates are business dates.
import { describe, expect, it } from 'vitest';
import { achievementOf, actualOf, elapsedOf, entryDueOf, NO_ENTRIES, paceOf } from './measure.ts';

const stats = (values: readonly number[]) => ({ count: values.length, total: values.reduce((a, b) => a + b, 0), latest: values.at(-1) ?? null, lastOn: values.length > 0 ? '2026-12-08' : null });

describe('actualOf', () => {
  it('sums, takes the latest, or averages, and is null with no entries', () => {
    expect(actualOf('sum', stats([1000, 2000, 4000]))).toBe(7000);
    expect(actualOf('latest', stats([1000, 2000, 4000]))).toBe(4000);
    expect(actualOf('average', stats([1000, 2000, 4000]))).toBe(2333);
    expect(actualOf('sum', NO_ENTRIES)).toBeNull();
  });
});

describe('achievementOf', () => {
  it('is the actual against the target when higher is better', () => {
    expect(achievementOf('higher', 200_000, 150_000)).toBe(75);
    expect(achievementOf('higher', 200_000, 500_000)).toBe(250);
    expect(achievementOf('higher', 200_000, null)).toBe(0);
  });
  it('is inverted when lower is better, and stops at 999', () => {
    expect(achievementOf('lower', 100_000, 125_000)).toBe(80);
    expect(achievementOf('lower', 100_000, 50_000)).toBe(200);
    expect(achievementOf('lower', 100_000, 0)).toBe(999);
    expect(achievementOf('higher', 1, 1_000_000_000)).toBe(999);
  });
});

describe('elapsedOf', () => {
  it('counts the days gone, today included, as a whole percent of the period', () => {
    expect(elapsedOf('2026-12-01', '2026-12-31', '2026-11-30')).toBe(0);
    expect(elapsedOf('2026-12-01', '2026-12-31', '2026-12-01')).toBe(3);
    expect(elapsedOf('2026-12-01', '2026-12-30', '2026-12-15')).toBe(50);
    expect(elapsedOf('2026-12-01', '2026-12-31', '2026-12-31')).toBe(100);
    expect(elapsedOf('2026-12-01', '2026-12-31', '2027-02-01')).toBe(100);
  });
});

describe('paceOf', () => {
  const base = { cadence: 'daily', periodFrom: '2026-12-01', periodTo: '2026-12-30', targetValue: 100_000, state: 'active' } as const;
  it('compares an accumulating target with the share of the period gone', () => {
    const def = { ...base, direction: 'higher', aggregation: 'sum' } as const;
    expect(paceOf(def, 70_000, 70, 50, '2026-12-15')).toBe('ahead');
    expect(paceOf(def, 55_000, 55, 50, '2026-12-15')).toBe('on_pace');
    expect(paceOf(def, 30_000, 30, 50, '2026-12-15')).toBe('behind');
  });
  it('compares the share of a ceiling used with the share of the period gone', () => {
    const def = { ...base, direction: 'lower', aggregation: 'sum' } as const;
    expect(paceOf(def, 30_000, 333, 50, '2026-12-15')).toBe('ahead');
    expect(paceOf(def, 55_000, 182, 50, '2026-12-15')).toBe('on_pace');
    expect(paceOf(def, 80_000, 125, 50, '2026-12-15')).toBe('behind');
  });
  it('compares a level with the target itself, in either direction', () => {
    const def = { ...base, direction: 'lower', aggregation: 'average' } as const;
    expect(paceOf(def, 50_000, 200, 50, '2026-12-15')).toBe('ahead');
    expect(paceOf(def, 105_000, 95, 50, '2026-12-15')).toBe('on_pace');
    expect(paceOf(def, 200_000, 50, 50, '2026-12-15')).toBe('behind');
  });
  it('has none before the period starts, and is on pace with no entry only in its first tenth', () => {
    const def = { ...base, direction: 'higher', aggregation: 'sum' } as const;
    expect(paceOf(def, null, 0, 0, '2026-11-30')).toBeNull();
    expect(paceOf(def, null, 0, 7, '2026-12-03')).toBe('on_pace');
    expect(paceOf(def, null, 0, 50, '2026-12-15')).toBe('behind');
  });
});

describe('entryDueOf', () => {
  const def = { direction: 'higher', aggregation: 'sum', cadence: 'weekly', periodFrom: '2026-12-01', periodTo: '2026-12-31', targetValue: 1, state: 'active' } as const;
  it('is due once the last entry is as old as the cadence, counting from the period start with none', () => {
    expect(entryDueOf(def, '2026-12-03', '2026-12-09')).toBe(false);
    expect(entryDueOf(def, '2026-12-02', '2026-12-09')).toBe(true);
    expect(entryDueOf(def, null, '2026-12-05')).toBe(false);
    expect(entryDueOf(def, null, '2026-12-08')).toBe(true);
    expect(entryDueOf({ ...def, cadence: 'daily' }, '2026-12-08', '2026-12-09')).toBe(true);
    expect(entryDueOf({ ...def, cadence: 'monthly' }, '2026-12-01', '2026-12-31')).toBe(true);
  });
  it('is never due outside the period or for an archived target', () => {
    expect(entryDueOf(def, null, '2026-11-20')).toBe(false);
    expect(entryDueOf(def, '2026-12-01', '2027-01-20')).toBe(false);
    expect(entryDueOf({ ...def, state: 'archived' }, '2026-12-01', '2026-12-20')).toBe(false);
  });
});
