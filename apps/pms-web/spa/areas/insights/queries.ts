// The insights area's read (API-350) for the route's loader: one answer holds the figures and every person's row, and
// the tabs and drawers filter it, so nothing is read again when one opens. In memory only, and read on every arrival.
// The key starts with `insights`.
import { WS_INSIGHTS_ENDPOINTS } from '@pms/contracts/api';
import { type QueryClient, queryOptions } from '@tanstack/react-query';
import type { ApiClient } from '../../apiClient.ts';
import { loadQuery } from '../../shared/load.ts';

export const overviewQuery = (api: ApiClient, department: string | undefined) =>
  queryOptions({
    queryKey: ['insights', 'overview', department ?? ''] as const,
    queryFn: async ({ signal }) =>
      (await api.request(WS_INSIGHTS_ENDPOINTS['API-350'], { query: department === undefined ? {} : { department }, signal })).data,
  });

/** The route's load. A person with nobody to look at has no basis to know the page: its NOT_FOUND is "Page not found". */
export const loadInsights = (queryClient: QueryClient, api: ApiClient, department: string | undefined) =>
  loadQuery(queryClient, overviewQuery(api, department), { missing: 'page' });
