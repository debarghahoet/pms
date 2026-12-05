import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { AppError } from '@pms/platform/errors';
import { add, compare, displayFixed, div, fraction, fromDecimal, fromMilli, integer, mul, roundHalfUp, sum, type Fraction } from './fraction.ts';

const f = (num: number, den = 1) => fraction(BigInt(num), BigInt(den));

function reasonOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return e instanceof AppError ? `${e.code}:${e.reason ?? ''}` : 'other';
  }
  return undefined;
}

const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? (a < 0n ? -a : a) : gcd(b, a % b));
const anyFraction = fc
  .tuple(fc.bigInt({ min: -(10n ** 12n), max: 10n ** 12n }), fc.bigInt({ min: 1n, max: 10n ** 6n }), fc.boolean())
  .map(([n, d, negativeDen]) => ({ n, d: negativeDen ? -d : d }));
const nonNegative = fc
  .tuple(fc.bigInt({ min: 0n, max: 10n ** 9n }), fc.bigInt({ min: 1n, max: 10n ** 6n }))
  .map(([n, d]) => fraction(n, d));

describe('exact fractions (D74, D61)', () => {
  it('keeps lowest terms and a positive denominator, so equal values are equal objects', () => {
    expect(f(6, -4)).toEqual({ num: -3n, den: 2n });
    expect(f(0, 5)).toEqual({ num: 0n, den: 1n });
    expect(f(180, 100)).toEqual(f(9, 5));
    fc.assert(
      fc.property(anyFraction, ({ n, d }) => {
        const x = fraction(n, d);
        expect(x.den > 0n).toBe(true);
        expect(gcd(x.num, x.den)).toBe(1n);
        expect(x.num * d).toBe(n * x.den); // the same value
      }),
    );
  });

  it('refuses a zero denominator and unsafe integers as bugs, never as floats', () => {
    expect(reasonOf(() => f(1, 0))).toBe('INTERNAL:scoring_zero_denominator');
    expect(reasonOf(() => div(f(1), f(0)))).toBe('INTERNAL:scoring_divide_by_zero');
    expect(reasonOf(() => integer(2 ** 53))).toBe('INTERNAL:scoring_not_a_safe_integer');
    expect(reasonOf(() => fromMilli(1.5))).toBe('INTERNAL:scoring_not_a_safe_integer');
  });

  it('parses configuration decimals exactly, never through a float', () => {
    expect(fromDecimal('0.8')).toEqual(f(4, 5));
    expect(fromDecimal('1.0')).toEqual(f(1));
    expect(fromDecimal('1.2')).toEqual(f(6, 5));
    expect(fromDecimal('0.0001')).toEqual(f(1, 10_000));
    expect(fromDecimal('1000000000')).toEqual(f(1_000_000_000));
    expect(fromDecimal('9999999999.9999')).toEqual(fraction(99_999_999_999_999n, 10_000n));
    for (const bad of ['1e5', '-1', '0.12345', '.5', '', '0.1 ']) expect(reasonOf(() => fromDecimal(bad))).toBe('INTERNAL:scoring_not_a_decimal');
  });

  it('reads milli-units: ₹6.0 lakh, a ROAS of 2.0 and 10 ads as stored in value_milli', () => {
    expect(fromMilli(600_000_000)).toEqual(f(600_000));
    expect(fromMilli(2000)).toEqual(f(2));
    expect(fromMilli(10_000n)).toEqual(f(10));
    expect(fromMilli(1)).toEqual(f(1, 1000));
  });

  it('adds, multiplies and divides exactly', () => {
    fc.assert(
      fc.property(anyFraction, anyFraction, (p, q) => {
        const [a, b] = [fraction(p.n, p.d), fraction(q.n, q.d)];
        expect(add(a, b)).toEqual(add(b, a));
        expect(add(a, b)).toEqual(fraction(a.num * b.den + b.num * a.den, a.den * b.den));
        if (b.num !== 0n) expect(div(mul(a, b), b)).toEqual(a);
      }),
    );
    expect(sum([f(3), f(13, 5), f(13, 5), f(3)])).toEqual(f(56, 5)); // April in 04 §5.1: 11.20
    expect(sum([])).toEqual(f(0));
  });

  it('compares by cross-multiplication, agreeing with the order of the values', () => {
    fc.assert(
      fc.property(anyFraction, anyFraction, (p, q) => {
        const [a, b] = [fraction(p.n, p.d), fraction(q.n, q.d)];
        expect(compare(a, b) + compare(b, a)).toBe(0);
        expect(compare(a, b) === 0).toBe(a.num === b.num && a.den === b.den);
        const gap = Number(a.num) / Number(a.den) - Number(b.num) / Number(b.den);
        if (Math.abs(gap) > 1e-6) expect(compare(a, b)).toBe(gap > 0 ? 1 : -1);
      }),
    );
    expect(compare(fromDecimal('0.8'), f(4, 5))).toBe(0);
    expect(compare(f(7999, 10_000), fromDecimal('0.8'))).toBe(-1);
  });
});

describe('roundHalfUp: the suggestion’s one rounding (PM-05, D33, CFG-032)', () => {
  it('08 §5.6 boundary cases: 2.495 → 2, 2.5 → 3, 2.505 → 3', () => {
    expect(roundHalfUp(fromDecimal('2.495'))).toBe(2n);
    expect(roundHalfUp(fromDecimal('2.5'))).toBe(3n);
    expect(roundHalfUp(fromDecimal('2.505'))).toBe(3n);
    expect(roundHalfUp(f(81, 25))).toBe(3n); // 04 §5.1: 3.24
    expect(roundHalfUp(f(4999, 2000))).toBe(2n); // 2.4995
  });

  it('equals Math.round on every exact half, negatives included', () => {
    fc.assert(
      fc.property(fc.integer({ min: -100_000, max: 100_000 }), (k) => {
        expect(Number(roundHalfUp(f(2 * k + 1, 2)))).toBe(Math.round(k + 0.5) + 0); // + 0: Math.round(-0.5) is -0
      }),
    );
  });

  it('matches a decimal reference: the integer part plus one when the first decimal digit is 5 or more', () => {
    // An independent algorithm: truncated tenths by long division, then the half-up rule read off one digit.
    const reference = (x: Fraction): bigint => {
      const tenths = (x.num * 10n) / x.den;
      return tenths / 10n + (tenths % 10n >= 5n ? 1n : 0n);
    };
    fc.assert(
      fc.property(nonNegative, (x) => {
        expect(roundHalfUp(x)).toBe(reference(x));
      }),
      { numRuns: 20_000 },
    );
  });
});

describe('displayFixed: display only (PM-16, CFG-179)', () => {
  it('shows 2 decimals without rounding up across an edge', () => {
    expect(displayFixed(f(9, 5), 2)).toBe('1.80');
    expect(displayFixed(f(3), 2)).toBe('3.00');
    expect(displayFixed(f(24_987, 10_000), 2)).toBe('2.49'); // beside a suggestion of 2, never "2.50"
    expect(displayFixed(f(7999, 10_000), 2)).toBe('0.79'); // beside band point 1, never "0.80"
    expect(displayFixed(f(23, 30), 2)).toBe('0.76');
    expect(displayFixed(f(81, 25), 2)).toBe('3.24');
    expect(displayFixed(f(5), 0)).toBe('5');
    expect(displayFixed(f(-1, 200), 2)).toBe('0.00');
    expect(displayFixed(f(-7, 4), 1)).toBe('-1.7');
    expect(reasonOf(() => displayFixed(f(1), -1))).toBe('INTERNAL:scoring_display_places');
  });

  it('a shown value is at or above an edge of 2 decimals exactly when the value is, and within 0.01 below it', () => {
    fc.assert(
      fc.property(nonNegative, fc.integer({ min: 0, max: 100_000 }), (x, edgeCents) => {
        const shown = fromDecimal(displayFixed(x, 2));
        const edge = f(edgeCents, 100);
        expect(compare(shown, edge) >= 0).toBe(compare(x, edge) >= 0);
        expect(compare(shown, x) <= 0).toBe(true);
        expect(compare(x, add(shown, f(1, 100)))).toBe(-1);
      }),
    );
  });
});
