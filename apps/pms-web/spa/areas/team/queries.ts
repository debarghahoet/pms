// My team's API calls: the dashboard (API-360) and one person's page (API-361), each for a quarter, read afresh on every arrival
// and held in memory only.
import { WS_TEAM_ENDPOINTS } from '@pms/contracts/api';
import { type QueryClient, queryOptions } from '@tanstack/react-query';
import type { ApiClient } from '../../apiClient.ts';
import { loadQuery } from '../../shared/load.ts';

/** The team for a quarter (`2026-Q3`), or for the quarter that holds today when `period` is undefined. */
export function teamQuery(api: ApiClient, period: string | undefined) {
  return queryOptions({
    queryKey: ['team', 'overview', period ?? 'current'] as const,
    queryFn: async ({ signal }) => (await api.request(WS_TEAM_ENDPOINTS['API-360'], { signal, ...(period === undefined ? {} : { query: { period } }) })).data,
  });
}

/** One person of the team for a quarter. */
export function teamPersonQuery(api: ApiClient, id: string, period: string | undefined) {
  return queryOptions({
    queryKey: ['team', 'person', id, period ?? 'current'] as const,
    queryFn: async ({ signal }) => (await api.request(WS_TEAM_ENDPOINTS['API-361'], { signal, params: { id }, ...(period === undefined ? {} : { query: { period } }) })).data,
  });
}

/** The dashboard's load: never a throw for an API failure; the page shows its own error. */
export const loadTeam = (queryClient: QueryClient, api: ApiClient, period: string | undefined) => loadQuery(queryClient, teamQuery(api, period));

/** One person's load: a refusal, which the server makes the same as an unknown id, becomes "Page not found" in the route's place. */
export const loadTeamPerson = (queryClient: QueryClient, api: ApiClient, id: string, period: string | undefined) =>
  loadQuery(queryClient, teamPersonQuery(api, id, period), { missing: 'page' });
