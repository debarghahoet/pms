// The arithmetic of the figures every screen shows together: an average of whole percentages and its change, and a set of shares that
// adds up to 100. One place, so Home, Goals, My team and the reviews cannot round the same goals two ways (a figure and its change are what
// the person can check by hand on the screen: the mean of the whole percentages shown, rounded half up, and one whole number minus another).

/** The most week-ends a quarter's chart holds: a quarter is at most 92 days, so 14 week-ends. */
export const WS_SERIES_WEEKS_MAX = 14;

// Days are counted from 1970-01-01 by the civil-calendar rule, with no `Date` (the contract package makes none).
const dayOf = (date: string): number => {
  const year = Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) <= 2 ? 1 : 0);
  const month = Number(date.slice(5, 7));
  const era = Math.floor(year / 400);
  const yearOfEra = year - era * 400;
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + Number(date.slice(8, 10)) - 1;
  const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146097 + dayOfEra - 719468;
};
const dateOf = (day: number): string => {
  const z = day + 719468;
  const era = Math.floor(z / 146097);
  const dayOfEra = z - era * 146097;
  const yearOfEra = Math.floor((dayOfEra - Math.floor(dayOfEra / 1460) + Math.floor(dayOfEra / 36524) - Math.floor(dayOfEra / 146096)) / 365);
  const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const shifted = Math.floor((5 * dayOfYear + 2) / 153);
  const date = dayOfYear - Math.floor((153 * shifted + 2) / 5) + 1;
  const month = shifted < 10 ? shifted + 3 : shifted - 9;
  const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}`;
};

/**
 * The week-ends of a quarter's chart, oldest first: the quarter's last day once it is over, else today, and each week before it back to the quarter's
 * first day; none for a quarter that has not begun. The one list every screen draws a quarter's weekly line on (Home, Goals, My team, a person), so
 * the same goals read the same points from the same start, and "since 7 Oct" is the same date everywhere.
 */
export function quarterWeeks(period: { readonly from: string; readonly to: string }, today: string): string[] {
  if (period.from > today) return [];
  const last = today < period.to ? today : period.to;
  const weeks: string[] = [];
  for (let day = dayOf(last); weeks.length < WS_SERIES_WEEKS_MAX; day -= 7) {
    const date = dateOf(day);
    if (date < period.from) break;
    weeks.unshift(date);
  }
  return weeks;
}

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
