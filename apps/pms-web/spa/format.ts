// Dates and times as every screen shows them: in IST, whatever the device's zone (09 §9.4, NFR-23; 08 §7.1); and whole
// counts in the Indian number format.
// 08 §2.6 puts these formatters in @pms/contracts/format.ts, shared with the email templates; it has none yet, so
// the SPA keeps them here until AG-03 adopts them there (TODO(AG-03): `formatIstDate` and friends).
// Business dates are `YYYY-MM-DD` in IST; instants are ISO 8601 UTC. `Date` objects are never made (LL-05): Intl
// formats epoch milliseconds, and `Date.parse` and `Date.UTC` read them.

const IST = 'Asia/Kolkata';
const LOCALE = 'en-IN';
const DAY_MS = 86_400_000;

/** A business date's parts, or null for anything that isn't a real `YYYY-MM-DD` date. */
function dateParts(date: string): { year: number; month: number; day: number; ms: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const ms = Date.UTC(year, month - 1, day);
  // 2027-02-30 rolls over to 2 Mar: not a date
  return calendarDate.format(ms) === date ? { year, month, day, ms } : null;
}

function partsOf(format: Intl.DateTimeFormat, ms: number): Record<string, string> {
  return Object.fromEntries(format.formatToParts(ms).map((part) => [part.type, part.value]));
}

// en-CA writes the calendar date as yyyy-mm-dd; UTC, because a business date is a calendar date, not an instant
const calendarDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' });
const istCalendarDate = new Intl.DateTimeFormat('en-CA', { timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit' });
// 09 §9.4: en-IN alone gives "Sat, 12 Dec, 2026", so the parts are joined here
const longDate = new Intl.DateTimeFormat(LOCALE, { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
// the month is written from this table, never by Intl: newer en-IN data abbreviates September as "Sept", and the charts write "Sep", so one date reads
// one way on every screen
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const clock = new Intl.DateTimeFormat(LOCALE, { timeZone: IST, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** True for a real business date, `YYYY-MM-DD`. */
export function isBusinessDate(date: string): boolean {
  return dateParts(date) !== null;
}

/** The IST business date an instant falls on (an ISO string, or epoch milliseconds). */
export function istDateOf(instant: string | number): string {
  const ms = typeof instant === 'number' ? instant : Date.parse(instant);
  const { year, month, day } = partsOf(istCalendarDate, ms);
  return `${year}-${month}-${day}`;
}

/** Today in IST, `YYYY-MM-DD`: the date the person is living in, wherever their device thinks it is. */
export function istToday(now: number = Date.now()): string {
  return istDateOf(now);
}

/** Whole days from `from` to `to`, both business dates: negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  const a = dateParts(from);
  const b = dateParts(to);
  if (!a || !b) throw new RangeError(`daysBetween: not a date (${from}, ${to})`);
  return Math.round((b.ms - a.ms) / DAY_MS);
}

export interface DateFormatOptions {
  /** Today's business date, to tell the current year from another; IST today when left out. */
  today?: string;
}

/** A business date with its year always on: "Sat 12 Dec 2026". */
function formatDateWithYear(date: string): string {
  const parts = dateParts(date);
  if (!parts) throw new RangeError(`formatDate: not a date (${date})`);
  const { weekday, day, year } = partsOf(longDate, parts.ms);
  return `${weekday} ${day} ${MONTHS[parts.month - 1]} ${year}`;
}

const inThisYear = (date: string, today: string | undefined): boolean => date.slice(0, 4) === (today ?? istToday()).slice(0, 4);

/**
 * A business date, one form on every screen (09 §9.4): "Fri 26 Feb", and the year ("Fri 26 Feb 2027") only when it is not in the
 * current one.
 */
export function formatDate(date: string, { today }: DateFormatOptions = {}): string {
  const withYear = formatDateWithYear(date);
  return inThisYear(date, today) ? withYear.slice(0, -5) : withYear;
}

/**
 * The two ends of a range of business dates, written together: with the year on neither when both fall in the current year, and on
 * both otherwise, never on one end alone ("Wed 1 Jul", "Thu 31 Dec"; "Thu 1 Jan 2026", "Tue 30 Jun 2026").
 */
export function formatDateEnds(from: string, to: string, { today }: DateFormatOptions = {}): [string, string] {
  const now = today ?? istToday();
  const write = inThisYear(from, now) && inThisYear(to, now) ? (date: string) => formatDate(date, { today: now }) : formatDateWithYear;
  return [write(from), write(to)];
}

/** A range of business dates, such as a review cycle's period: "Wed 1 Jul to Thu 31 Dec", with the year on both ends or on neither. */
export function formatDateRange(from: string, to: string, options: DateFormatOptions = {}): string {
  const [start, end] = formatDateEnds(from, to, options);
  return `${start} to ${end}`;
}

const monthYear = new Intl.DateTimeFormat(LOCALE, { timeZone: 'UTC', month: 'long', year: 'numeric' });

/**
 * A cycle's period (`PeriodKey`): a month reads "February 2027" (09 W-03's "Tech growth check-ins · February 2027").
 * The other periods (FY2027-Q1, 2027-W06) have no format in 09 §9.4 yet, so they show as their key.
 */
export function formatPeriod(periodKey: string): string {
  const month = /^(\d{4})-(\d{2})$/.exec(periodKey);
  return month ? monthYear.format(Date.UTC(Number(month[1]), Number(month[2]) - 1, 1)) : periodKey;
}

/** An instant's time of day: "09:30 IST", 24-hour and always IST (09 §9.4). */
export function formatTime(instant: string): string {
  const { hour, minute } = partsOf(clock, Date.parse(instant));
  return `${hour}:${minute} IST`;
}

/** An instant as a date and a time: "Tue 2 Mar 16:40 IST", the date as every date is written (the year only outside the current one, 09 §9.1). */
export function formatDateTime(instant: string, options: DateFormatOptions = {}): string {
  return `${formatDate(istDateOf(instant), options)} ${formatTime(instant)}`;
}

/**
 * The day an event happened (a release, a submission, a feedback given), as every list and status line says it: "Fri 11 Dec", with the year only
 * outside the current one. No time and no zone; the activity timelines, which show the order within a day, keep `formatDateTime`.
 */
export function formatEventDate(instant: string, options: DateFormatOptions = {}): string {
  return formatDate(istDateOf(instant), options);
}

/**
 * A meeting's day and its start time, one form wherever a meeting is named: "Fri 25 Dec, 10:30 IST". `day` is the date as written (or
 * "Today" and "Tomorrow", where a screen says those); a meeting with no start time is only its day.
 */
export function formatMeetingWhen(day: string, startTime: string | null): string {
  return startTime === null ? day : `${day}, ${startTime} IST`;
}

const count = new Intl.NumberFormat(LOCALE);

/** A whole count in the Indian number format ("1,20,000"), as every screen writes one. */
export function formatCount(value: number): string {
  return count.format(value);
}
