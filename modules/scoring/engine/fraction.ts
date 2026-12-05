// Exact rationals for scoring (D74, D61, PM-16; 08 §5.6). Numerator and denominator are BigInt, kept in lowest terms
// with a positive denominator, so two equal values are equal field by field. Nothing here is a float, and only two
// functions leave the exact world: roundHalfUp, which the suggestion calls once (D33), and displayFixed, which formats.
import { Decimal, decimalUnits } from '@pms/contracts';
import { AppError } from '@pms/platform/errors';

export interface Fraction {
  readonly num: bigint;
  /** Always > 0. */
  readonly den: bigint;
}

function bug(reason: string): AppError {
  return new AppError('INTERNAL', { reason });
}

function gcd(a: bigint, b: bigint): bigint {
  let [x, y] = [a < 0n ? -a : a, b < 0n ? -b : b];
  while (y !== 0n) [x, y] = [y, x % y];
  return x;
}

/** Floor division for a positive divisor (BigInt `/` truncates toward zero). */
function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a % b !== 0n && a < 0n ? q - 1n : q;
}

export function fraction(num: bigint, den: bigint): Fraction {
  if (den === 0n) throw bug('scoring_zero_denominator');
  const sign = den < 0n ? -1n : 1n;
  const g = gcd(num, den);
  return { num: (sign * num) / g, den: (sign * den) / g };
}

function toBigInt(n: number | bigint): bigint {
  if (typeof n === 'bigint') return n;
  if (!Number.isSafeInteger(n)) throw bug('scoring_not_a_safe_integer');
  return BigInt(n);
}

/** A whole number: a count, a scale point or a weight. */
export function integer(n: number | bigint): Fraction {
  return fraction(toBigInt(n), 1n);
}

/** Money and ratios stored as integer milli-units (08 §3.10: target.value_milli, cycle_parameter.value_milli). */
export function fromMilli(milli: number | bigint): Fraction {
  return fraction(toBigInt(milli), 1000n);
}

/** A configuration decimal (the contracts' Decimal: up to 10 integer digits and 4 decimals), parsed exactly. */
export function fromDecimal(value: string): Fraction {
  if (!Decimal.safeParse(value).success) throw bug('scoring_not_a_decimal');
  return fraction(BigInt(decimalUnits(value)), 10_000n);
}

export function add(a: Fraction, b: Fraction): Fraction {
  return fraction(a.num * b.den + b.num * a.den, a.den * b.den);
}

export function mul(a: Fraction, b: Fraction): Fraction {
  return fraction(a.num * b.num, a.den * b.den);
}

export function div(a: Fraction, b: Fraction): Fraction {
  if (b.num === 0n) throw bug('scoring_divide_by_zero');
  return fraction(a.num * b.den, a.den * b.num);
}

export function sum(values: readonly Fraction[]): Fraction {
  return values.reduce(add, integer(0));
}

/** -1, 0 or 1, by cross-multiplication (both denominators are positive). */
export function compare(a: Fraction, b: Fraction): -1 | 0 | 1 {
  const l = a.num * b.den;
  const r = b.num * a.den;
  return l < r ? -1 : l > r ? 1 : 0;
}

export function isZero(a: Fraction): boolean {
  return a.num === 0n;
}

/** Half up to a whole number: floor(a + 1/2). The suggestion's one rounding (PM-05, D33, CFG-032); nothing else rounds. */
export function roundHalfUp(a: Fraction): bigint {
  return floorDiv(2n * a.num + a.den, 2n * a.den);
}

/**
 * Display only (PM-16; CFG-179's displayDecimals), and engine-internal: screens format in the SPA (09 §9.4), and which
 * rounding their 2 decimals use is open. This one truncates toward zero, by integer division, so a shown value is at or
 * above any edge of at most `places` decimals exactly when the value is (an achievement of 0.7999 shows 0.79 beside
 * band point 1, never 0.80). 04 §5.1's illustrative figures round half up instead (0.77, 3.53).
 */
export function displayFixed(a: Fraction, places: number): string {
  if (!Number.isInteger(places) || places < 0 || places > 12) throw bug('scoring_display_places');
  const scale = 10n ** BigInt(places);
  const negative = a.num < 0n;
  const scaled = ((negative ? -a.num : a.num) * scale) / a.den;
  const whole = (scaled / scale).toString();
  const decimals = places === 0 ? '' : `.${(scaled % scale).toString().padStart(places, '0')}`;
  return `${negative && scaled !== 0n ? '-' : ''}${whole}${decimals}`;
}
