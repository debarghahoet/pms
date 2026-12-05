// Formatters shared by every screen, the print views and the email templates (08 §2.6; 09 §9.4). Layer 1, and it
// imports nothing.

/** An exact value as the scoring engine keeps it: a whole numerator over a positive whole denominator (PM-16). */
export interface Exact {
  readonly num: number | bigint;
  readonly den: number | bigint;
}

function whole(n: number | bigint, name: string): bigint {
  if (typeof n === 'bigint') return n;
  if (!Number.isSafeInteger(n)) throw new RangeError(`formatScore: ${name} is not a safe integer`);
  return BigInt(n);
}

/**
 * A score, ROAS or achievement to 2 decimals, truncated toward zero: 08 §A6 question 14, option (a), decided by the
 * build lead on 5 Dec 2026. A shown value is at or above a band edge of at most 2 decimals exactly when the value is,
 * so an achievement of 0.7999 shows 0.79 beside band point 1, never 0.80. It takes the exact value, never a float,
 * because a float can sit just under an edge it equals (0.7 + 0.1 is 0.7999999999999999). 04 §5.1's half-up figures
 * stay illustrative, and the suggestion's half-up rounding (D74) is the engine's. Achievement's "×" is the caller's.
 */
export function formatScore(value: Exact): string {
  const num = whole(value.num, 'num');
  const den = whole(value.den, 'den');
  if (den <= 0n) throw new RangeError('formatScore: den must be positive');
  const negative = num < 0n;
  const hundredths = ((negative ? -num : num) * 100n) / den; // BigInt division truncates
  const text = `${hundredths / 100n}.${(hundredths % 100n).toString().padStart(2, '0')}`;
  return negative && hundredths !== 0n ? `-${text}` : text;
}
