// Months as `YYYY-MM`, by the IST date (decision P5): the current month and the one before can be written; older ones are read-only.
import type { IsoDate, IsoInstant } from '@pms/platform/time';
import { istDate } from '@pms/platform/time';

/** The month an IST date is in. */
export const monthOf = (date: IsoDate | string): string => date.slice(0, 7);

/** The month `n` months before `month` (n may be 0). */
export function monthsBefore(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const index = y * 12 + (m - 1) - n;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

export interface Window {
  readonly current: string;
  readonly previous: string;
}

/** The two months whose entries may be written, on this IST date. */
export function windowOn(today: IsoDate): Window {
  const current = monthOf(today);
  return { current, previous: monthsBefore(current, 1) };
}

/** The month a KPI was made in, by the IST date of its creation. */
export const monthMadeIn = (createdAt: IsoInstant | string): string => monthOf(istDate(createdAt as IsoInstant));
