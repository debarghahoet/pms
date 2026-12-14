import { describe, expect, it } from 'vitest';
import { figureChange, meanOfPercents, sharesOf, wholePercentOf } from './ws-figures.ts';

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
