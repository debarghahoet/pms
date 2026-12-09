// What a tab of the Reviews page reads from its route: the data its loader read for it, the query string, the tabs the
// person has and whether they are an admin. Each tab is its own lazy chunk (./tabs.ts), so it reads its data here instead of
// taking props from the page that picks it.
import { getRouteApi } from '@tanstack/react-router';
import { useWorkspace } from '../../shared/workspace.ts';
import { tabsFor, type ReviewsSearch, type ReviewsTab } from './model.ts';
import type { ReviewsLoad } from './queries.ts';

const reviewsApi = getRouteApi('/signed-in/reviews');

export type TabLoad<T extends ReviewsTab> = Extract<ReviewsLoad, { tab: T }>;

export interface TabView<T extends ReviewsTab> {
  /** The loader's answer for this tab, with `data` read. */
  loaded: TabLoad<T> & { data: NonNullable<TabLoad<T>['data']> };
  tabs: readonly ReviewsTab[];
  search: ReviewsSearch;
  admin: boolean;
}

/** The tab's own loaded data. The page draws a tab only for its own data and handles a failed read itself, so a mismatch is a bug. */
export function useReviewsTab<T extends ReviewsTab>(tab: T): TabView<T> {
  const loaded = reviewsApi.useLoaderData();
  const search = reviewsApi.useSearch();
  const { session } = useWorkspace();
  if (loaded.tab !== tab || loaded.data === null) throw new Error(`The ${tab} tab was drawn without its own data`);
  return {
    loaded: loaded as TabView<T>['loaded'],
    tabs: tabsFor(session.capabilities),
    search,
    admin: session.capabilities.includes('workspace.admin'),
  };
}
