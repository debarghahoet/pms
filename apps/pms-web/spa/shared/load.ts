// A route loader's read (docs/dev/workspace-ui.md), as My tasks does it: fetched on every arrival, in memory only, and
// a failure is the page's to show in its own place, never the router's error page.
import type { FetchQueryOptions, QueryClient, QueryKey } from '@tanstack/react-query';
import { notFound } from '@tanstack/react-router';
import { ApiError } from '../apiClient.ts';

export interface Loaded<T> {
  /** This arrival's data or, when it couldn't be read, the last this visit read; null when there is none. */
  data: T | null;
  /** `data` is the last one read, not this arrival's: show it with `<PageError variant="warning" />` above it. */
  outOfDate: boolean;
}

export interface LoadOptions {
  /**
   * `page` for a read by id (one objective, one review): the API's NOT_FOUND or FORBIDDEN becomes "Page not found" in
   * the route's place, so a refusal never says the thing exists. Lists and dashboards leave it out.
   */
  missing?: 'page';
}

/**
 * Reads `query` afresh for a route's loader. An API failure keeps the last data this visit read, from the query
 * cache, which sign-out and a 401 empty; with none, `data` is null and the page shows `<PageError />`. Why it failed
 * is the shell's to say: the notice bar for a pause or no answer, the sign-in flow for a 401.
 */
export async function loadQuery<TQueryFnData, TData = TQueryFnData, TQueryKey extends QueryKey = QueryKey>(
  queryClient: QueryClient,
  query: FetchQueryOptions<TQueryFnData, Error, TData, TQueryKey>,
  { missing }: LoadOptions = {},
): Promise<Loaded<TData>> {
  try {
    return { data: await queryClient.fetchQuery(query), outOfDate: false };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (missing === 'page' && error.kind === 'rejected' && (error.code === 'NOT_FOUND' || error.code === 'FORBIDDEN')) {
      throw notFound();
    }
    const last = queryClient.getQueryData<TData>(query.queryKey);
    return last === undefined ? { data: null, outOfDate: false } : { data: last, outOfDate: true };
  }
}
