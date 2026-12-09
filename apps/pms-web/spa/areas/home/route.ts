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
  readonly title: string;
  readonly detail: string | null;
  /** When it is due, in words; null for an item with no date. */
  readonly due: string | null;
  readonly overdue: boolean;
}
