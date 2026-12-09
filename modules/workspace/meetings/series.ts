// A repeating meeting's dates (no `Date`: business dates are `YYYY-MM-DD` strings, added to by day numbers and by
// calendar months). A series keeps one scheduled meeting at a time; completing it, or cancelling or moving it for
// this one only, makes the next from the rhythm below.
import type { WsMeetingCadence } from '@pms/contracts/api';
import { addDays, type IsoDate } from '@pms/platform/time';

const isLeap = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeap(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** `date` moved by whole calendar months, the day of the month kept or, in a shorter month, its last day. */
export function addMonths(date: IsoDate, months: number): IsoDate {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  const index = year * 12 + (month - 1) + months;
  const nextYear = Math.floor(index / 12);
  const nextMonth = (index % 12) + 1;
  const nextDay = Math.min(day, daysInMonth(nextYear, nextMonth));
  return `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}-${String(nextDay).padStart(2, '0')}` as IsoDate;
}

/** The date of occurrence `step` after `anchor`: weekly, fortnightly or monthly. */
function occurrence(anchor: IsoDate, cadence: Exclude<WsMeetingCadence, 'none'>, step: number): IsoDate {
  if (cadence === 'weekly') return addDays(anchor, 7 * step);
  if (cadence === 'fortnightly') return addDays(anchor, 14 * step);
  return addMonths(anchor, step);
}

/**
 * The first date of the rhythm that starts at `anchor` and falls after `after`. Every step counts from the anchor alone, so
 * one meeting's next is never off by a clamped day of its own; the next meeting then anchors on its own date, so a monthly
 * meeting on the 31st goes to the 28th in February and stays on the 28th. At most 1,200 steps; `anchor` itself never.
 */
export function nextOccurrence(anchor: IsoDate, cadence: Exclude<WsMeetingCadence, 'none'>, after: IsoDate): IsoDate {
  for (let step = 1; step <= 1200; step += 1) {
    const date = occurrence(anchor, cadence, step);
    if (date > after) return date;
  }
  return occurrence(anchor, cadence, 1200);
}
