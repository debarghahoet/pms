// The date rules of the reminders (P12, decision 10), as plain functions of IST dates so the run, the settling and the tests agree:
// - Reminders are made on working days (Monday to Friday) only. A weekend trigger date is not moved: the issue rule (reminders.ts) makes a
//   reminder on ANY working day on or after its trigger date while its condition is unmet and the deadline has not passed, which carries
//   a weekend date to Monday and survives a missed run.
// - Check-in due: the 25th of the due month. Rating due: the 1st of the month after the period ends.
// - Last call: 5 days before the deadline; a last-call date on a weekend moves to the Friday before.
import { addDays, type IsoDate, istClock, istStartUtc } from '@pms/platform/time';
import { addMonths, periodOf } from '@pms/contracts/api';

/** Days before a deadline that its last call goes out. */
export const LAST_CALL_DAYS = 5;

/** The IST weekday of a date: Monday 1 to Sunday 7. */
export const weekdayOf = (date: string): number => istClock(istStartUtc(date as IsoDate)).weekday;

/** Monday to Friday. (No holiday calendar: the pilot has none.) */
export const isWorkingDay = (date: string): boolean => weekdayOf(date) <= 5;

/** The day a last call for `deadline` goes out: 5 days before, and the Friday before when that is a Saturday or a Sunday. */
export function lastCallOn(deadline: string): IsoDate {
  const day = addDays(deadline as IsoDate, -LAST_CALL_DAYS);
  const weekday = weekdayOf(day);
  return weekday === 6 ? addDays(day, -1) : weekday === 7 ? addDays(day, -2) : day;
}

/** The day a check-in reminder starts for a block whose due month is `dueMonth` (`YYYY-MM`): its 25th. */
export const checkinDueOn = (dueMonth: string): IsoDate => `${dueMonth}-25` as IsoDate;

/** The day a rating reminder starts for a period: the 1st of the month after it ends. Null for an id that is no period. */
export function ratingDueOn(periodId: string): IsoDate | null {
  const period = periodOf(periodId);
  return period === null ? null : (`${addMonths(period.last, 1)}-01` as IsoDate);
}
