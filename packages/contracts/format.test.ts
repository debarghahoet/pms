import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatScore } from './format.ts';

/** The shown value back in hundredths, exactly. */
const hundredths = (shown: string) => BigInt(shown.replace('.', ''));

describe('formatScore (08 §2.6; §A6 question 14: truncate)', () => {
  it('never shows a value under a band edge as the edge', () => {
    expect(formatScore({ num: 7999, den: 10_000 })).toBe('0.79'); // beside band point 1, never 0.80
    expect(formatScore({ num: 4, den: 5 })).toBe('0.80');
    expect(formatScore({ num: 119_999, den: 100_000 })).toBe('1.19');
    expect(formatScore({ num: 6, den: 5 })).toBe('1.20');
  });

  it("truncates where 04 §5.1's illustrative figures round half up", () => {
    expect(formatScore({ num: 46, den: 60 })).toBe('0.76'); // 4.6 ÷ 6.0, shown there as 0.77
    expect(formatScore({ num: 2, den: 3 })).toBe('0.66');
  });

  it("shows 09 §9.4's examples to 2 decimals", () => {
    expect(formatScore({ num: 342, den: 100 })).toBe('3.42'); // a score
    expect(formatScore({ num: 235, den: 100 })).toBe('2.35'); // ROAS
    expect(formatScore({ num: 29, den: 25 })).toBe('1.16'); // achievement, before its ×
    expect(formatScore({ num: 4, den: 1 })).toBe('4.00');
    expect(formatScore({ num: 0, den: 7 })).toBe('0.00');
  });

  it("takes the engine's BigInt fractions and D1's integers alike", () => {
    expect(formatScore({ num: 7999n, den: 10_000n })).toBe('0.79');
    expect(formatScore({ num: 29, den: 25n })).toBe('1.16');
    expect(formatScore({ num: Number.MAX_SAFE_INTEGER, den: 1 })).toBe('9007199254740991.00');
  });

  it('truncates toward zero and never shows -0.00', () => {
    expect(formatScore({ num: -7999, den: 10_000 })).toBe('-0.79');
    expect(formatScore({ num: -1, den: 1000 })).toBe('0.00');
  });

  it('refuses what is not an exact value', () => {
    for (const bad of [
      { num: 1, den: 0 },
      { num: 1, den: -3 },
      { num: 0.5, den: 1 },
      { num: 1, den: 2 ** 53 },
      { num: Number.NaN, den: 1 },
    ]) {
      expect(() => formatScore(bad), JSON.stringify(bad)).toThrow(RangeError);
    }
  });

  it('shows the largest 2-decimal value at or below the value, so edges hold both ways', () => {
    fc.assert(
      fc.property(fc.bigInt({ min: 0n, max: 10n ** 12n }), fc.bigInt({ min: 1n, max: 10n ** 9n }), (num, den) => {
        const h = hundredths(formatScore({ num, den }));
        // h/100 ≤ num/den < (h+1)/100, in integers
        expect(h * den <= num * 100n).toBe(true);
        expect(num * 100n < (h + 1n) * den).toBe(true);
      }),
      { numRuns: 2000 },
    );
  });
});
