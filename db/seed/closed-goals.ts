// How a closed goal ended and when it was closed, for the seed's goals of earlier quarters. A quarter's goals do not all end "on track": by the share of its
// target a goal reached it was achieved, partly met or missed, and the people closed them over the days after the quarter, not in one minute. Pure.
import { hashOf, weekdayOnOrAfter } from './meeting-plan.ts';
import { type DayNumber } from './time.ts';

export type EndStatus = 'on_track' | 'at_risk' | 'off_track';

/** A closed goal's final status from the percent of its target reached (the status chips' words: on track is achieved, at risk partly, off track missed). */
export function endStatus(percentReached: number): EndStatus {
  return percentReached >= 80 ? 'on_track' : percentReached >= 50 ? 'at_risk' : 'off_track';
}

/** A key result's percent of the way from its start to its target, 0 to 100 (a boolean is 0 or 100). */
export function reachedPercent(metric: string, start: number, target: number, value: number): number {
  if (metric === 'boolean') return value >= 1 ? 100 : 0;
  if (target === start) return value >= target ? 100 : 0;
  return Math.min(100, Math.max(0, ((value - start) / (target - start)) * 100));
}

/** The day a goal of a quarter that ended on `quarterEnd` was closed: one to eight days after it, on a weekday, never after the day before the as-of day. */
export function closedOn(key: string, quarterEnd: DayNumber, A: DayNumber): DayNumber {
  return Math.min(weekdayOnOrAfter(quarterEnd + 1 + (hashOf(`closed-day|${key}`) % 8)), A - 1);
}

/** The hour and minute of the day it was closed or made, spread across the working day by the key. */
export function clockOf(key: string): { hh: number; mm: number } {
  const h = hashOf(`clock|${key}`);
  return { hh: 9 + (h % 8), mm: Math.floor(h / 8) % 60 };
}
