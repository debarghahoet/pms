// The pilot's KPI periods (decision P9; docs/dev/pilot.md): every KPI is rated once for each of its periods, monthly, quarterly,
// half-yearly or yearly. All the period arithmetic of the pilot is in this file, so the server, the screens and the tests agree.
// A period has an id: `YYYY-MM`, `YYYY-Qn`, `YYYY-Hn` or `YYYY`. Quarters and half-years count from PILOT_YEAR_START_MONTH, and the year
// of a period that starts in a year other than its own (a start month after January) is the year the period's year begins in.
// A period's rating window runs from the first day of its last month to the last day of the month after it ends.

/** The month a year of periods begins in: 1 is January, so Jan to Mar is Q1 and Jan to Jun is H1. The one place to change it. */
export const PILOT_YEAR_START_MONTH = 1;

export const PILOT_PERIOD = ['monthly', 'quarterly', 'half_yearly', 'yearly'] as const;
export type PilotPeriodKind = (typeof PILOT_PERIOD)[number];

/** The screens' words for a period ("Period: Monthly"). */
export const PILOT_PERIOD_LABELS: Readonly<Record<PilotPeriodKind, string>> = { monthly: 'Monthly', quarterly: 'Quarterly', half_yearly: 'Half-yearly', yearly: 'Yearly' };

/** A period id's shape; `periodOf` says which kind and whether it is a real period. */
export const PILOT_PERIOD_ID_PATTERN = /^\d{4}(-(0[1-9]|1[0-2]|Q[1-4]|H[12]))?$/;

const LENGTH: Readonly<Record<PilotPeriodKind, number>> = { monthly: 1, quarterly: 3, half_yearly: 6, yearly: 12 };
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;

const pad = (n: number): string => String(n).padStart(2, '0');
const monthIndex = (month: string): number => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
const monthAt = (index: number): string => `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;

/** The month `n` months after `month` (negative n goes back). */
export const addMonths = (month: string, n: number): string => monthAt(monthIndex(month) + n);

/** The month of an IST date, `YYYY-MM`. */
export const monthOfDate = (date: string): string => date.slice(0, 7);

/** The id of the period of `kind` that holds `month`. */
export function periodIdOf(kind: PilotPeriodKind, month: string): string {
  if (kind === 'monthly') return month;
  const year = Number(month.slice(0, 4));
  const number = Number(month.slice(5, 7));
  const shifted = (number - PILOT_YEAR_START_MONTH + 12) % 12;
  const yearOf = number >= PILOT_YEAR_START_MONTH ? year : year - 1;
  if (kind === 'yearly') return String(yearOf);
  const index = Math.floor(shifted / LENGTH[kind]) + 1;
  return `${yearOf}-${kind === 'quarterly' ? 'Q' : 'H'}${index}`;
}

export interface PeriodParts {
  readonly kind: PilotPeriodKind;
  readonly id: string;
  /** The first and the last month of the period, `YYYY-MM`. */
  readonly first: string;
  readonly last: string;
}

/** What a period id names, or null when it is no period (a month 13, a quarter 5, an id of the wrong shape). */
export function periodOf(id: string): PeriodParts | null {
  if (!PILOT_PERIOD_ID_PATTERN.test(id)) return null;
  const year = Number(id.slice(0, 4));
  const suffix = id.slice(5);
  const yearStart = `${id.slice(0, 4)}-${pad(PILOT_YEAR_START_MONTH)}`;
  if (suffix === '') return { kind: 'yearly', id, first: yearStart, last: addMonths(yearStart, 11) };
  if (/^\d\d$/.test(suffix)) return { kind: 'monthly', id, first: id, last: id };
  const kind = suffix.startsWith('Q') ? 'quarterly' : 'half_yearly';
  const n = Number(suffix.slice(1));
  if ((kind === 'half_yearly' && n > 2) || year < 1) return null;
  const first = addMonths(yearStart, (n - 1) * LENGTH[kind]);
  return { kind, id, first, last: addMonths(first, LENGTH[kind] - 1) };
}

const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

const lastDayOf = (month: string): string => {
  const year = Number(month.slice(0, 4));
  const number = Number(month.slice(5, 7));
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return `${month}-${pad(number === 2 && leap ? 29 : (DAYS[number - 1] ?? 31))}`;
};

/** The days between which a period can be rated: from the first day of its last month to the last day of the month after. */
export function ratingWindow(period: PeriodParts): { readonly opensOn: string; readonly closesOn: string } {
  return { opensOn: `${period.last}-01`, closesOn: lastDayOf(addMonths(period.last, 1)) };
}

/** Whether the period named by `id` can be rated on this IST date. */
export function isRatingOpen(id: string, today: string): boolean {
  const period = periodOf(id);
  if (period === null) return false;
  const { opensOn, closesOn } = ratingWindow(period);
  return today >= opensOn && today <= closesOn;
}

/** The ids of the periods of `kind` whose rating window holds this IST date, oldest first. Monthly has two; the others one or none. */
export function openRatingPeriods(kind: PilotPeriodKind, today: string): string[] {
  const month = monthOfDate(today);
  // a window lasts at most the period's last month and the next, so only the periods ending this month or last month can be open
  const candidates = [periodIdOf(kind, addMonths(month, -1)), periodIdOf(kind, month)];
  return [...new Set(candidates)].filter((id) => isRatingOpen(id, today));
}

/** A period in words: "December 2026", "Q4 2026", "H1 2026", "2026". */
export function periodLabel(id: string): string {
  const period = periodOf(id);
  if (period === null) return id;
  if (period.kind === 'monthly') return `${MONTH_NAMES[Number(id.slice(5, 7)) - 1] ?? id} ${id.slice(0, 4)}`;
  if (period.kind === 'yearly') return id;
  return `${id.slice(5)} ${id.slice(0, 4)}`;
}
