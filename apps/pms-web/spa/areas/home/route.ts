// Home's route facts: the periods, the page's query string and the one type its rows share. Everything the eager
// route files (./area.ts, ./queries.ts, ./skeleton.tsx) need, and nothing else: no copy, no helpers, no other area.
import type { WsHomeAttention, WsHomePeriodKey } from '@pms/contracts/api';

export const PERIODS: readonly WsHomePeriodKey[] = ['month', 'quarter', 'year'];
export const DEFAULT_PERIOD: WsHomePeriodKey = 'quarter';

/** The page's query string. Every key is returned, set or undefined (exactOptionalPropertyTypes). The default is left out. */
export interface HomeSearch {
  period?: WsHomePeriodKey | undefined;
}

export function homeSearch(search: Record<string, unknown>): HomeSearch {
  const period = PERIODS.find((p) => p === search.period);
  return { period: period === DEFAULT_PERIOD ? undefined : period };
}

export const periodOf = (search: HomeSearch): WsHomePeriodKey => search.period ?? DEFAULT_PERIOD;

/** One row of the attention list: a dashboard item or a check-in task, in the one shape the list draws. */
export interface AttentionRow {
  readonly key: string;
  readonly kind: WsHomeAttention['kind'] | 'checkin';
  readonly href: string;
  /** What to do, said once: "Give feedback on Tech Engineer 07". */
  readonly title: string;
  /** The line under it: the kind and when, "Feedback · Due Sat 12 Dec". */
  readonly meta: string;
  /** How soon, in a few words at the row's end ("in 2 days", "3 days late"); null for an item with no date. */
  readonly relative: string | null;
  /** `overdue` past its date; `soon` within two days; null otherwise. It only tints `relative`; the words say it. */
  readonly urgency: 'overdue' | 'soon' | null;
}
