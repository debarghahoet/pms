// The dashboard's windows: a calendar quarter (`2026-Q4`), the one just before it, and the quarters the picker offers.
// Pure, over business dates (`YYYY-MM-DD`) and quarter keys: nothing here reads a clock or a table.
import { WS_HOME_QUARTERS_MAX, type WsHomePeriod, type WsHomePeriods } from '@pms/contracts/api';

const pad = (n: number): string => String(n).padStart(2, '0');
const year4 = (year: number): string => String(year).padStart(4, '0');

/** Quarters counted from year 0, so a window moves back by plain subtraction. */
const indexOf = (key: string): number => Number(key.slice(0, 4)) * 4 + Number(key.slice(6)) - 1;

const keyAt = (index: number): string => `${year4(Math.floor(index / 4))}-Q${(index % 4) + 1}`;

/** A quarter's first and last day: the quarters end on 31 Mar, 30 Jun, 30 Sep and 31 Dec, so no leap year matters. */
function daysOf(index: number): { from: string; to: string } {
  const year = year4(Math.floor(index / 4));
  const first = (index % 4) * 3 + 1;
  const last = first + 2;
  return { from: `${year}-${pad(first)}-01`, to: `${year}-${pad(last)}-${last === 6 || last === 9 ? '30' : '31'}` };
}

/** The quarter that holds a business date. */
export const quarterOf = (date: string): string => keyAt(Number(date.slice(0, 4)) * 4 + Math.floor((Number(date.slice(5, 7)) - 1) / 3));

/** True for a quarter after the one that holds `today`. Keys have four-digit years, so they order as text. */
export const isFuture = (key: string, today: string): boolean => key > quarterOf(today);

/** The window of quarter `key`, both ends included, and the quarter just before it. `key` is a valid quarter key. */
export function periodOf(key: string): WsHomePeriod {
  const index = indexOf(key);
  const now = daysOf(index);
  const before = daysOf(index - 1);
  return { key, from: now.from, to: now.to, previousFrom: before.from, previousTo: before.to };
}

/**
 * The quarters to offer, oldest first, ending at the one that holds `today`: from the quarter of `firstDay` (the earliest
 * `person.joined_on`, else the day the record was made; null when no one is on record), but never more than `WS_HOME_QUARTERS_MAX`.
 */
export function offeredQuarters(firstDay: string | null, today: string): WsHomePeriods {
  const current = quarterOf(today);
  const last = indexOf(current);
  const first = firstDay === null || firstDay > today ? last : Math.max(indexOf(quarterOf(firstDay)), last - WS_HOME_QUARTERS_MAX + 1);
  return { current, quarters: Array.from({ length: last - first + 1 }, (_, i) => keyAt(first + i)) };
}
