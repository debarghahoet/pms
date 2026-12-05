// Business dates and instants for the seed, as integer arithmetic (no Date object; LL-05). Dates are IST calendar
// days (08 §7.1); instants are UTC with milliseconds. IST is UTC+05:30 all year.
import { isoDate, isoWeekday, parseIsoDate, type DayNumber } from '@pms/contracts/config';

export type { DayNumber };
export { isoDate, isoWeekday, parseIsoDate };

const IST_OFFSET_MIN = 5 * 60 + 30;
const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** The UTC instant of `hh:mm` IST on a business day (08 §7.1's `istStartUtc` is `ist(day, 0, 0)`). */
export function ist(day: DayNumber, hh: number, mm: number, ms = 0): string {
  let minutes = day * 1440 + hh * 60 + mm - IST_OFFSET_MIN;
  const d = Math.floor(minutes / 1440);
  minutes -= d * 1440;
  return `${isoDate(d)}T${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:${ms === 999 ? '59.999' : '00.000'}Z`;
}

/** 00:00 IST on `day` (08 §5.2's istStartUtc). */
export const istStart = (day: DayNumber) => ist(day, 0, 0);
/** 23:59:59.999 IST on `day` (08 §5.2's istEndUtc). */
export const istEnd = (day: DayNumber) => ist(day, 23, 59, 999);

/** ISO 8601 week key of the week holding `monday`, e.g. '2026-W49' (08 §5.2). */
export function isoWeekKey(monday: DayNumber): string {
  const thursday = monday + (4 - isoWeekday(monday));
  const year = Number.parseInt(isoDate(thursday).slice(0, 4), 10);
  const week = Math.floor((thursday - parseIsoDate(`${year}-01-01`)) / 7) + 1;
  return `${year}-W${pad(week)}`;
}

/** The Monday on or before `day`. */
export const mondayOf = (day: DayNumber) => day - (isoWeekday(day) - 1);

/** 'YYYY-MM' of a day. */
export const monthKey = (day: DayNumber) => isoDate(day).slice(0, 7);
