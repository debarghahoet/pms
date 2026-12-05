// IST ⇄ UTC, business dates and working days (08 §2.4, LL-05). The only module that uses `Date`.
// IST is UTC+05:30 all year with no daylight saving, so a fixed offset is exact and no date library
// is needed (08 §2.3). Instants are UTC ISO 8601 with milliseconds; business dates are IST `YYYY-MM-DD` (§1.1).

export const IST_OFFSET_MIN = 330; // UTC+05:30, no daylight saving
export type IsoInstant = string & { readonly __brand: 'IsoInstant' }; // 2027-01-04T03:30:00.000Z
export type IsoDate = string & { readonly __brand: 'IsoDate' }; // 2027-01-04 (IST)

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const IST_OFFSET_MS = IST_OFFSET_MIN * MINUTE_MS;
const INSTANT_SHAPE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const DATE_SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_SHAPE = /^(\d{4})-(0[1-9]|1[0-2])$/;

function instantAt(ms: number): IsoInstant {
  const s = new Date(ms).toISOString();
  if (!INSTANT_SHAPE.test(s)) throw new RangeError('instant out of range');
  return s as IsoInstant;
}

function msOf(at: IsoInstant): number {
  const ms = Date.parse(at);
  if (Number.isNaN(ms)) throw new RangeError('not an instant');
  return ms;
}

/** Days since 1970-01-01 for a real calendar date, or null (2027-02-30 and 2027-13-01 are not dates). */
function dayOrNull(s: string): number | null {
  const m = DATE_SHAPE.exec(s);
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(ms).toISOString().slice(0, 10) === s ? ms / DAY_MS : null;
}

function dayNumber(d: IsoDate): number {
  const day = dayOrNull(d);
  if (day === null) throw new RangeError('not a date');
  return day;
}

function dateOfDay(day: number): IsoDate {
  return instantAt(day * DAY_MS).slice(0, 10) as IsoDate;
}

/** ISO weekday of a calendar date: Monday 1 … Sunday 7 (1970-01-01 was a Thursday). */
function weekdayOfDay(day: number): number {
  return ((((day + 3) % 7) + 7) % 7) + 1;
}

export function isIsoInstant(s: string): s is IsoInstant {
  const ms = Date.parse(s);
  return INSTANT_SHAPE.test(s) && !Number.isNaN(ms) && new Date(ms).toISOString() === s;
}

export function isIsoDate(s: string): s is IsoDate {
  return dayOrNull(s) !== null;
}

export function nowUtc(clock: () => number = Date.now): IsoInstant {
  return instantAt(clock());
}

/** The IST business date an instant falls on. */
export function istDate(at: IsoInstant): IsoDate {
  return instantAt(msOf(at) + IST_OFFSET_MS).slice(0, 10) as IsoDate;
}

/** 00:00 IST on a business date, as a UTC instant (the previous day, 18:30Z). */
export function istStartUtc(d: IsoDate): IsoInstant {
  return instantAt(dayNumber(d) * DAY_MS - IST_OFFSET_MS);
}

/** 23:59:59.999 IST on a business date, as a UTC instant. */
export function istEndUtc(d: IsoDate): IsoInstant {
  return instantAt((dayNumber(d) + 1) * DAY_MS - IST_OFFSET_MS - 1);
}

export function addDays(d: IsoDate, n: number): IsoDate {
  if (!Number.isInteger(n)) throw new RangeError('days must be an integer');
  return dateOfDay(dayNumber(d) + n);
}

/** b − a in days. */
export function daysBetween(a: IsoDate, b: IsoDate): number {
  return dayNumber(b) - dayNumber(a);
}

function isWorkingDay(day: number, holidays: ReadonlySet<string>): boolean {
  return weekdayOfDay(day) <= 5 && !holidays.has(dateOfDay(day));
}

/** The last Monday-to-Friday of a month (`YYYY-MM`) that is not a holiday. */
export function lastWorkingDay(month: string, holidays: readonly IsoDate[]): IsoDate {
  const m = MONTH_SHAPE.exec(month);
  if (!m) throw new RangeError('not a month');
  const first = Date.UTC(Number(m[1]), Number(m[2]) - 1, 1) / DAY_MS;
  const off = new Set<string>(holidays);
  for (let day = Date.UTC(Number(m[1]), Number(m[2]), 1) / DAY_MS - 1; day >= first; day--) {
    if (isWorkingDay(day, off)) return dateOfDay(day);
  }
  throw new RangeError('no working day in the month');
}

/**
 * Moves n working days (Monday to Friday, not a holiday) forward, or back when n is negative.
 * n = 0 returns the date unchanged, working day or not.
 */
export function addWorkingDays(d: IsoDate, n: number, holidays: readonly IsoDate[]): IsoDate {
  if (!Number.isInteger(n)) throw new RangeError('days must be an integer');
  const off = new Set<string>(holidays);
  const step = Math.sign(n);
  let day = dayNumber(d);
  for (let left = Math.abs(n); left > 0; ) {
    day += step;
    if (isWorkingDay(day, off)) left--;
  }
  return dateOfDay(day);
}

/** The next 00:00 UTC strictly after an instant: when D1's daily quotas reset (05:30 IST, 08 §3.3). */
export function nextUtcMidnight(at: IsoInstant): IsoInstant {
  return instantAt((Math.floor(msOf(at) / DAY_MS) + 1) * DAY_MS);
}

/** An instant moved by a number of milliseconds: session expiry (§8.2), job leases (§9.1). */
export function addMs(at: IsoInstant, ms: number): IsoInstant {
  if (!Number.isInteger(ms)) throw new RangeError('milliseconds must be an integer');
  return instantAt(msOf(at) + ms);
}

export interface IstClock {
  readonly date: IsoDate;
  /** Minutes since 00:00 IST, 0–1439. */
  readonly minuteOfDay: number;
  /** ISO weekday in IST: Monday 1 … Sunday 7. */
  readonly weekday: number;
}

/** The IST wall clock at an instant, for schedules and the 03:25–03:45 quiet period (§9.1). */
export function istClock(at: IsoInstant): IstClock {
  const local = msOf(at) + IST_OFFSET_MS;
  const day = Math.floor(local / DAY_MS);
  return {
    date: dateOfDay(day),
    minuteOfDay: Math.floor((local - day * DAY_MS) / MINUTE_MS),
    weekday: weekdayOfDay(day),
  };
}
