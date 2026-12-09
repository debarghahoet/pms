// The dashboard's windows, from today's IST date: the calendar month, quarter or year that holds it, and the one just
// before. Pure, over business dates (`YYYY-MM-DD`).
import type { WsHomePeriod, WsHomePeriodKey } from '@pms/contracts/api';

const pad = (n: number): string => String(n).padStart(2, '0');

/** The last day of a month (`month` 1 to 12). */
function lastDay(year: number, month: number): number {
  if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** Months counted from year 0, so a window moves back by plain subtraction. */
interface Span {
  readonly startIndex: number;
  readonly months: number;
}

const dateAt = (index: number, last: boolean): string => {
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${year}-${pad(month)}-${last ? pad(lastDay(year, month)) : '01'}`;
};

function spanOf(key: WsHomePeriodKey, today: string): Span {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  if (key === 'month') return { startIndex: year * 12 + month - 1, months: 1 };
  if (key === 'quarter') return { startIndex: year * 12 + Math.floor((month - 1) / 3) * 3, months: 3 };
  return { startIndex: year * 12, months: 12 };
}

/** The window of `key` that holds `today`, and the window of the same length before it. */
export function periodOf(key: WsHomePeriodKey, today: string): WsHomePeriod {
  const span = spanOf(key, today);
  return {
    key,
    from: dateAt(span.startIndex, false),
    to: dateAt(span.startIndex + span.months - 1, true),
    previousFrom: dateAt(span.startIndex - span.months, false),
    previousTo: dateAt(span.startIndex - 1, true),
  };
}
