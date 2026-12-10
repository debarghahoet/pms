import { istDateOf } from '../../../../format.ts';

/** Eight weeks of nothing: the trend lines' values while they load, so a line has its final size. */
export const SKELETON_WEEKS = [0, 0, 0, 0, 0, 0, 0, 0] as const;

export const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);

const DAY_MS = 86_400_000;

/** The last day of each of the trend's weeks, the newest last and today: a week is the 7 days up to its date (the server counts from today back in sevens). */
export function weekEnds(today: string, weeks = SKELETON_WEEKS.length): string[] {
  const base = Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10)), 12); // noon UTC is the same day in IST
  return Array.from({ length: weeks }, (_, index) => istDateOf(base - (weeks - 1 - index) * 7 * DAY_MS));
}
