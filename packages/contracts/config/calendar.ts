// Calendar arithmetic for configuration: periods of a performance year from Company settings (CFG-001 to CFG-003)
// and window date rules resolved against a period (08 §4.1). Dates are IST calendar dates held as day numbers
// (days since 1970-01-01), so there is no Date object and no time zone in play (CFG-006). Pure integer maths.
import type { CompanySettings } from './companySettings.ts';
import { WORKING_WEEKDAYS } from './fixed.ts';

export type DayNumber = number;
export interface Period {
  start: DayNumber;
  end: DayNumber; // inclusive
}

/** Days since 1970-01-01 for a proleptic Gregorian date (H. Hinnant's days_from_civil). */
export function dayNumber(year: number, month: number, day: number): DayNumber {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const mp = (month + 9) % 12;
  const doy = Math.floor((153 * mp + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/** The inverse of dayNumber (civil_from_days). */
export function civil(dayNo: DayNumber): { year: number; month: number; day: number } {
  const z = dayNo + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  return { year: yoe + era * 400 + (month <= 2 ? 1 : 0), month, day };
}

export function isoDate(dayNo: DayNumber): string {
  const { year, month, day } = civil(dayNo);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** 'YYYY-MM-DD' → day number. The caller has validated the format. */
export function parseIsoDate(value: string): DayNumber {
  const [y = 0, m = 0, d = 0] = value.split('-').map((p) => Number.parseInt(p, 10));
  return dayNumber(y, m, d);
}

/** ISO weekday: 1 = Monday … 7 = Sunday. Day 0 (1970-01-01) was a Thursday. */
export function isoWeekday(dayNo: DayNumber): number {
  return (((dayNo % 7) + 7 + 3) % 7) + 1;
}

/** The first day of the month `offset` months after (year, month). */
function monthStart(year: number, month: number, offset: number): DayNumber {
  const index = year * 12 + (month - 1) + offset;
  return dayNumber(Math.floor(index / 12), (index % 12) + 1, 1);
}

export interface PerformanceYear {
  full: Period;
  h1: Period;
  quarters: Period[];
  months: Period[];
  weeks: Period[]; // Monday-to-Sunday weeks whose Monday falls in the year (CFG-170)
}

/** The periods of the performance year that starts in `startYear` (CFG-009 names it FY<startYear>). */
export function performanceYear(calendar: CompanySettings['calendar'], startYear: number): PerformanceYear {
  const m0 = calendar.performanceYearStartMonth;
  const start = monthStart(startYear, m0, 0);
  const months: Period[] = [];
  for (let i = 0; i < 12; i++) months.push({ start: monthStart(startYear, m0, i), end: monthStart(startYear, m0, i + 1) - 1 });
  const quarters: Period[] = [];
  for (let q = 0; q < 4; q++) quarters.push({ start: monthStart(startYear, m0, 3 * q), end: monthStart(startYear, m0, 3 * q + 3) - 1 });
  const full = { start, end: monthStart(startYear, m0, 12) - 1 };
  const h1 = { start, end: monthStart(startYear, m0, calendar.midYearEndMonth) - 1 };
  const weeks: Period[] = [];
  let monday = start + ((8 - isoWeekday(start)) % 7);
  for (; monday <= full.end; monday += 7) weeks.push({ start: monday, end: monday + 6 });
  return { full, h1, quarters, months, weeks };
}

export interface ResolvedDay {
  anchor: 'period' | 'release'; // 'release' days are offsets from the cycle's release date, set per cycle (CFG-036)
  day: DayNumber;
}

const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/** The last working day in the period (CFG-007: Monday to Friday, no holiday calendar in v1). */
export function lastWorkingDay(period: Period): DayNumber {
  let d = period.end;
  while (d > period.start && !WORKING_WEEKDAYS.includes(isoWeekday(d))) d--;
  return d;
}

/**
 * Resolves a DateRule (common.ts) against a period. Weekday rules ('mon'…'sun') name that weekday of a weekly
 * period, so they are valid only when `weekly` is true; otherwise this returns 'weekday_outside_weekly'.
 */
export function resolveDateRule(rule: string, period: Period, weekly: boolean): ResolvedDay | 'weekday_outside_weekly' {
  const match = /^([a-z_]+)(?:([+-])(\d{1,3})d)?$/.exec(rule);
  const base = match?.[1] ?? '';
  const offset = match?.[3] === undefined ? 0 : (match[2] === '-' ? -1 : 1) * Number.parseInt(match[3], 10);
  if (base === 'release_on') return { anchor: 'release', day: offset };
  const weekday = WEEKDAYS.indexOf(base);
  if (weekday >= 0) return weekly ? { anchor: 'period', day: period.start + weekday + offset } : 'weekday_outside_weekly';
  const anchorDay = base === 'period_start' ? period.start : base === 'period_end' ? period.end : lastWorkingDay(period);
  return { anchor: 'period', day: anchorDay + offset };
}
