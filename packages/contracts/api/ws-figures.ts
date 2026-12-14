// The arithmetic of the figures every screen shows together: an average of whole percentages and its change, and a set of shares that
// adds up to 100. One place, so Home, Goals, My team and the reviews cannot round the same goals two ways (a figure and its change are what
// the person can check by hand on the screen: the mean of the whole percentages shown, rounded half up, and one whole number minus another).

/** A percentage as a whole number from 0 to 100 (half rounds up). */
export const wholePercentOf = (value: number): number => (Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : 0);

/**
 * The average of whole percentages, as a whole percentage; null with none. Callers pass what is shown, each already whole
 * (a goal's 78 and 97 average 88, on Home as on Goals), never the unrounded values behind them.
 */
export function meanOfPercents(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

/** How an average changed: the difference of the two whole figures as shown; null when either is missing (a change against nothing is not shown). */
export function figureChange(now: number | null | undefined, before: number | null | undefined): number | null {
  return now === null || now === undefined || before === null || before === undefined ? null : now - before;
}

/**
 * Whole-number shares of `total` (100 for a percentage) for each part, adding to exactly `total` when any part is above zero: the
 * largest remainder gets the leftover units, ties going to the earlier part. All zero parts give all zeros.
 */
export function sharesOf(parts: readonly number[], total = 100): number[] {
  const whole = parts.reduce((sum, part) => sum + Math.max(0, part), 0);
  if (whole <= 0) return parts.map(() => 0);
  // remainders are compared as whole numbers over `whole` (part * total mod whole), so equal shares tie exactly and the earlier part wins, with no float noise
  const scaled = parts.map((part) => Math.max(0, part) * total);
  const out = scaled.map((value) => Math.floor(value / whole));
  let left = total - out.reduce((sum, value) => sum + value, 0);
  const order = scaled.map((value, index) => ({ index, rest: value - Math.floor(value / whole) * whole })).filter(({ index }) => (parts[index] ?? 0) > 0).sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (const { index } of order) {
    if (left <= 0) break;
    out[index] = (out[index] ?? 0) + 1;
    left -= 1;
  }
  return out;
}
