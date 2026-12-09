// The insights page's URL: the search keys (the tab, the department, the sort and the two overlays all live in the
// query string, so a view can be bookmarked and Back closes an overlay), and the links that change them. Eager with the
// route, so it holds nothing else: the sort, the figures and the CSV are in their own files, which load with the page.
import { WsInsightsQuery } from '@pms/contracts/api';
import type { InsightsFigure, InsightsSort, InsightsTab } from './copy.ts';

export const TABS: readonly InsightsTab[] = ['overview', 'people'];
export const SORTS: readonly InsightsSort[] = ['name', 'goals', 'updated', 'offTrack', 'atRisk', 'aligned', 'target', 'lastOneOnOne', 'given', 'received', 'review'];
export const FIGURES: readonly InsightsFigure[] = [
  'goals_on_track',
  'goals_at_risk',
  'goals_off_track',
  'goals_stale',
  'goals_unaligned',
  'goals_awaiting_approval',
  'targets_behind',
  'meetings_held',
  'meetings_none',
  'feedback_pending',
  'review_awaiting_self',
  'review_awaiting_manager',
  'review_in_calibration',
  'review_published',
  'review_acknowledged',
];

/** The page's query string. Every key is returned, set or undefined (exactOptionalPropertyTypes). */
export interface InsightsSearch {
  tab?: InsightsTab | undefined;
  /** A department id: the only key that is read again from the server. */
  department?: string | undefined;
  sort?: InsightsSort | undefined;
  dir?: 'asc' | 'desc' | undefined;
  /** The figure whose people are open in the drawer. */
  figure?: InsightsFigure | undefined;
  /** The person whose figures are open in the drawer. */
  person?: string | undefined;
}

const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);

/** Opening one overlay closes the other: never two deep (rule 19). */
export function insightsSearch(search: Record<string, unknown>): InsightsSearch {
  const figure = FIGURES.find((key) => key === search.figure);
  return {
    tab: TABS.find((tab) => tab === search.tab),
    // an id the API would refuse (a typed or damaged link) is dropped, since a read that can only fail has no way out
    department: WsInsightsQuery.shape.department.safeParse(text(search.department)).data,
    sort: SORTS.find((sort) => sort === search.sort),
    dir: search.dir === 'asc' || search.dir === 'desc' ? search.dir : undefined,
    figure,
    person: figure === undefined ? text(search.person) : undefined,
  };
}

/** A link to the page with `change` applied to `search`; keys set to undefined are dropped. */
export function insightsHref(search: InsightsSearch, change: Partial<InsightsSearch> = {}): string {
  const next = { ...search, ...change };
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(next)) if (typeof value === 'string' && value !== '') params.set(key, value);
  const query = params.toString();
  return query === '' ? '/insights' : `/insights?${query}`;
}
