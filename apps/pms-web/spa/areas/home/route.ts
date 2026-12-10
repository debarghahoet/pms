// Home's route facts: the periods, the page's query string and the one type its rows share. Everything the eager
// route files (./area.ts, ./queries.ts, ./skeleton.tsx) need, and nothing else: no copy, no helpers, no other area.
import type { WsHomeAttention, WsHomePeriodKey } from '@pms/contracts/api';

export const PERIODS: readonly WsHomePeriodKey[] = ['month', 'quarter', 'year'];
export const DEFAULT_PERIOD: WsHomePeriodKey = 'quarter';

/** The page's query string. Every key is returned, set or undefined (exactOptionalPropertyTypes). The default is left out. */
export interface HomeSearch {
  period?: WsHomePeriodKey | undefined;
  /** The record a draft check-in is written in: opens its drawer over Home. Not a loader dependency. */
  write?: string | undefined;
}

export function homeSearch(search: Record<string, unknown>): HomeSearch {
  const period = PERIODS.find((p) => p === search.period);
  return { period: period === DEFAULT_PERIOD ? undefined : period, write: typeof search.write === 'string' && search.write !== '' ? search.write : undefined };
}

export const periodOf = (search: HomeSearch): WsHomePeriodKey => search.period ?? DEFAULT_PERIOD;

/** One row of the attention list: a dashboard item or a check-in task, in the one shape the list draws. */
export interface AttentionRow {
  readonly key: string;
  readonly kind: WsHomeAttention['kind'] | 'checkin';
  readonly href: string;
  /** What to do, said once: "Give feedback on Tech Engineer 07". */
  readonly title: string;
  /** The line under it: the kind and the date, said once, "Feedback · Due Sat 12 Dec". */
  readonly meta: string;
  /** `overdue` past its date; `soon` within two days; null otherwise. It colours the row's glyph (red, amber); the words give the date. */
  readonly urgency: 'overdue' | 'soon' | null;
}
