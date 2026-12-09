import { describe, expect, it } from 'vitest';
import { ONE_DECIMAL, clampPercent } from './format.ts';

describe('clampPercent', () => {
  it('keeps 0 to 100 as it is, and brings anything else in', () => {
    expect([clampPercent(0), clampPercent(42.5), clampPercent(100)]).toEqual([0, 42.5, 100]);
    expect([clampPercent(-5), clampPercent(140)]).toEqual([0, 100]);
  });

  it('reads a value that is not a finite number as 0', () => {
    expect([clampPercent(Number.NaN), clampPercent(Number.POSITIVE_INFINITY), clampPercent(Number.NEGATIVE_INFINITY)]).toEqual([0, 0, 0]);
  });
});

describe('ONE_DECIMAL', () => {
  it('writes at most one decimal place, grouped the Indian way', () => {
    expect(ONE_DECIMAL.format(1234567.891)).toBe('12,34,567.9');
    expect(ONE_DECIMAL.format(4)).toBe('4');
  });
});
