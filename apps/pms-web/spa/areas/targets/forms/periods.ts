// The period a target covers: the presets a new target starts from, and what the server accepts as a period. Pure, so it is
// tested alone.
import { WS_TARGET_MAX_PERIOD_DAYS } from '@pms/contracts/api';
import { daysBetween, formatPeriod, isBusinessDate, istDateOf } from '../../../format.ts';

export interface PeriodPreset {
  readonly key: 'month' | 'nextMonth' | 'quarter';
  readonly label: string;
  readonly from: string;
  readonly to: string;
}

const pad = (n: number): string => String(n).padStart(2, '0');
/** The last day of a month, from the milliseconds of its first day: `Date.UTC` with day 0 of the next month. */
const lastDayOf = (year: number, month: number): string => istDateOf(Date.UTC(year, month, 0));

/** This month, next month and this quarter (calendar quarters) around `today`, with the labels a target is named by. */
export function periodPresets(today: string): readonly PeriodPreset[] {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const monthOf = (key: PeriodPreset['key'], y: number, m: number): PeriodPreset => ({ key, label: formatPeriod(`${y}-${pad(m)}`), from: `${y}-${pad(m)}-01`, to: lastDayOf(y, m) });
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const firstOfQuarter = Math.floor((month - 1) / 3) * 3 + 1;
  const quarter: PeriodPreset = {
    key: 'quarter',
    label: `${formatPeriod(`${year}-${pad(firstOfQuarter)}`).split(' ')[0] ?? ''} to ${formatPeriod(`${year}-${pad(firstOfQuarter + 2)}`)}`,
    from: `${year}-${pad(firstOfQuarter)}-01`,
    to: lastDayOf(year, firstOfQuarter + 2),
  };
  return [monthOf('month', year, month), monthOf('nextMonth', nextYear, nextMonth), quarter];
}

/** Whether `from` to `to` is a period the server accepts: two real dates in order, at most 400 days. */
export function periodIsValid(from: string, to: string): boolean {
  return isBusinessDate(from) && isBusinessDate(to) && to >= from && daysBetween(from, to) + 1 <= WS_TARGET_MAX_PERIOD_DAYS;
}
