import { describe, expect, it } from 'vitest';
import { figureChange, meanOfPercents, quarterWeeks, sharesOf, wholePercentOf } from './ws-figures.ts';

describe('the figures shown together', () => {
  it('averages the whole percentages shown, half up', () => {
    expect(meanOfPercents([78, 97])).toBe(88);
    expect(meanOfPercents([])).toBeNull();
    expect(meanOfPercents([0])).toBe(0);
  });

  it('changes by the difference of the two whole figures, or not at all against nothing', () => {
    expect(figureChange(88, 81)).toBe(7);
    expect(figureChange(60, 61)).toBe(-1);
    expect(figureChange(null, 5)).toBeNull();
    expect(figureChange(5, null)).toBeNull();
  });

  it('clamps and rounds a percentage', () => {
    expect([wholePercentOf(87.5), wholePercentOf(-3), wholePercentOf(140), wholePercentOf(Number.NaN)]).toEqual([88, 0, 100, 0]);
  });

  it('gives shares that add to 100 (largest remainder)', () => {
    expect(sharesOf([1, 1, 1])).toEqual([34, 33, 33]);
    // 25 + 25 + 50 over three quarters of weight: plain rounding gives 101
    const weights = [30, 40, 35, 45, 50, 17, 10];
    const shares = sharesOf(weights);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(100);
    expect(sharesOf([0, 0])).toEqual([0, 0]);
    expect(sharesOf([0, 5, 0])).toEqual([0, 100, 0]);
    for (let n = 1; n <= 12; n += 1) {
      const parts = Array.from({ length: n }, (_, i) => ((i * 7 + 3) % 11) + 1);
      expect(sharesOf(parts).reduce((a, b) => a + b, 0)).toBe(100);
    }
  });
});

describe('the weeks of a quarter\'s chart', () => {
  const Q4 = { from: '2026-10-01', to: '2026-12-31' };

  it('runs back from today in whole weeks and stops at the first day of the quarter, never before it', () => {
    const weeks = quarterWeeks(Q4, '2026-12-16');
    expect(weeks[0]).toBe('2026-10-07');
    expect(weeks.at(-1)).toBe('2026-12-16');
    expect(weeks).toHaveLength(11);
    expect(weeks.every((day) => day >= Q4.from)).toBe(true);
    for (let i = 1; i < weeks.length; i += 1) expect(Date.parse(`${weeks[i]}T00:00:00Z`) - Date.parse(`${weeks[i - 1]}T00:00:00Z`)).toBe(7 * 86_400_000);
  });

  it('ends on the last day of a quarter that is over, with every week-end back to its first day, and has none before it begins', () => {
    const q3 = quarterWeeks({ from: '2026-07-01', to: '2026-09-30' }, '2026-12-16');
    expect(q3.at(-1)).toBe('2026-09-30');
    expect(q3[0]).toBe('2026-07-01');
    expect(q3).toHaveLength(14);
    expect(quarterWeeks({ from: '2027-01-01', to: '2027-03-31' }, '2026-12-16')).toEqual([]);
    expect(quarterWeeks(Q4, '2026-10-01')).toEqual(['2026-10-01']);
  });

  it('counts days across month ends, years and leap days as the calendar does', () => {
    expect(quarterWeeks({ from: '2028-01-01', to: '2028-03-31' }, '2028-03-31').slice(-3)).toEqual(['2028-03-17', '2028-03-24', '2028-03-31']);
    expect(quarterWeeks({ from: '2028-01-01', to: '2028-03-31' }, '2028-03-08').slice(-2)).toEqual(['2028-03-01', '2028-03-08']);
    expect(quarterWeeks({ from: '2028-01-01', to: '2028-03-31' }, '2028-03-07').slice(-2)).toEqual(['2028-02-29', '2028-03-07']);
    expect(quarterWeeks({ from: '2026-10-01', to: '2026-12-31' }, '2026-12-31')[0]).toBe('2026-10-01');
    expect(quarterWeeks({ from: '2026-01-01', to: '2026-03-31' }, '2026-01-08')).toEqual(['2026-01-01', '2026-01-08']);
  });
});
