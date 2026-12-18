import { describe, expect, it } from 'vitest';
import {
  addMonths,
  isRatingOpen,
  openRatingPeriods,
  PILOT_PERIOD,
  PILOT_YEAR_START_MONTH,
  periodIdOf,
  periodLabel,
  periodOf,
  ratingWindow,
} from './pilot-periods.ts';

describe('the pilot periods', () => {
  it('count from January: the year starts in month 1', () => {
    expect(PILOT_YEAR_START_MONTH).toBe(1);
  });

  it('place a month in its period', () => {
    expect(periodIdOf('monthly', '2026-12')).toBe('2026-12');
    expect([1, 3, 4, 6, 7, 9, 10, 12].map((m) => periodIdOf('quarterly', `2026-${String(m).padStart(2, '0')}`))).toEqual(['2026-Q1', '2026-Q1', '2026-Q2', '2026-Q2', '2026-Q3', '2026-Q3', '2026-Q4', '2026-Q4']);
    expect([1, 6, 7, 12].map((m) => periodIdOf('half_yearly', `2026-${String(m).padStart(2, '0')}`))).toEqual(['2026-H1', '2026-H1', '2026-H2', '2026-H2']);
    expect(periodIdOf('yearly', '2026-12')).toBe('2026');
    expect(periodIdOf('yearly', '2027-01')).toBe('2027');
  });

  it('read an id back into its kind and its first and last month', () => {
    expect(periodOf('2026-Q4')).toEqual({ kind: 'quarterly', id: '2026-Q4', first: '2026-10', last: '2026-12' });
    expect(periodOf('2026-H1')).toEqual({ kind: 'half_yearly', id: '2026-H1', first: '2026-01', last: '2026-06' });
    expect(periodOf('2026')).toEqual({ kind: 'yearly', id: '2026', first: '2026-01', last: '2026-12' });
    expect(periodOf('2026-02')).toEqual({ kind: 'monthly', id: '2026-02', first: '2026-02', last: '2026-02' });
    for (const bad of ['2026-13', '2026-00', '2026-Q5', '2026-Q0', '2026-H3', '26-Q1', '2026-q1', '2026-', '', 'Q1 2026']) expect(periodOf(bad), bad).toBeNull();
  });

  it('round-trip: the period of every month names that month', () => {
    for (const kind of PILOT_PERIOD) {
      for (let i = 0; i < 36; i += 1) {
        const month = addMonths('2025-01', i);
        const parts = periodOf(periodIdOf(kind, month));
        expect(parts !== null && parts.first <= month && month <= parts.last, `${kind} ${month}`).toBe(true);
      }
    }
  });

  it('open a rating window on the first day of the last month and shut it at the end of the next month', () => {
    expect(ratingWindow(periodOf('2026-Q4')!)).toEqual({ opensOn: '2026-12-01', closesOn: '2027-01-31' }); // crosses the year end
    expect(ratingWindow(periodOf('2026-H1')!)).toEqual({ opensOn: '2026-06-01', closesOn: '2026-07-31' });
    expect(ratingWindow(periodOf('2026')!)).toEqual({ opensOn: '2026-12-01', closesOn: '2027-01-31' });
    expect(ratingWindow(periodOf('2026-12')!)).toEqual({ opensOn: '2026-12-01', closesOn: '2027-01-31' });
    expect(ratingWindow(periodOf('2026-01')!)).toEqual({ opensOn: '2026-01-01', closesOn: '2026-02-28' }); // a short month
    expect(ratingWindow(periodOf('2028-01')!).closesOn).toBe('2028-02-29'); // a leap year
  });

  it('tell whether a window is open on a date, edges included', () => {
    expect(isRatingOpen('2026-Q4', '2026-11-30')).toBe(false);
    expect(isRatingOpen('2026-Q4', '2026-12-01')).toBe(true);
    expect(isRatingOpen('2026-Q4', '2027-01-31')).toBe(true);
    expect(isRatingOpen('2026-Q4', '2027-02-01')).toBe(false);
    expect(isRatingOpen('2026-Q5', '2026-12-09')).toBe(false);
  });

  it('list what can be rated on a date, by kind', () => {
    expect(openRatingPeriods('monthly', '2026-12-09')).toEqual(['2026-11', '2026-12']);
    expect(openRatingPeriods('monthly', '2027-01-01')).toEqual(['2026-12', '2027-01']); // across the year end
    expect(openRatingPeriods('quarterly', '2026-12-09')).toEqual(['2026-Q4']);
    expect(openRatingPeriods('quarterly', '2027-01-20')).toEqual(['2026-Q4']);
    expect(openRatingPeriods('quarterly', '2027-02-10')).toEqual([]);
    expect(openRatingPeriods('quarterly', '2026-10-31')).toEqual(['2026-Q3']);
    expect(openRatingPeriods('quarterly', '2026-11-01')).toEqual([]);
    expect(openRatingPeriods('half_yearly', '2026-07-15')).toEqual(['2026-H1']);
    expect(openRatingPeriods('half_yearly', '2026-08-01')).toEqual([]);
    expect(openRatingPeriods('half_yearly', '2026-12-31')).toEqual(['2026-H2']);
    expect(openRatingPeriods('yearly', '2026-12-09')).toEqual(['2026']);
    expect(openRatingPeriods('yearly', '2027-01-31')).toEqual(['2026']);
    expect(openRatingPeriods('yearly', '2027-03-01')).toEqual([]);
  });

  it('name a period in words', () => {
    expect([periodLabel('2026-12'), periodLabel('2026-Q4'), periodLabel('2026-H1'), periodLabel('2026'), periodLabel('nonsense')]).toEqual(['December 2026', 'Q4 2026', 'H1 2026', '2026', 'nonsense']);
  });
});
