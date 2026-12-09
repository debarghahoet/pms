// Home's read (API-340): the signed-in person in the organisation. In memory only, and read on every arrival.
import { WS_ORG_ENDPOINTS } from '@pms/contracts/api';
import { type QueryClient, queryOptions } from '@tanstack/react-query';
import type { ApiClient } from '../../apiClient.ts';
import { loadQuery } from '../../shared/load.ts';

export function orgMeQuery(api: ApiClient) {
  return queryOptions({
    queryKey: ['org', 'me'] as const,
    queryFn: async ({ signal }) => (await api.request(WS_ORG_ENDPOINTS['API-340'], { signal })).data,
  });
}

/** The route's load: `{ data, outOfDate }`, never a throw for an API failure (shared/load.ts). */
export const loadHome = (queryClient: QueryClient, api: ApiClient) => loadQuery(queryClient, orgMeQuery(api));
