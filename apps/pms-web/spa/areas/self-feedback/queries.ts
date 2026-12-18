// Self feedback's reads. Every key starts with 'pilot' (shared/pilotKpis.ts PILOT_READS), so one invalidation after any pilot write reads them all again.
import { PILOT_SELF_FEEDBACK_ENDPOINTS, WS_ORG_ENDPOINTS } from '@pms/contracts/api';
import { type QueryClient, queryOptions, useQuery } from '@tanstack/react-query';
import type { ApiClient } from '../../apiClient.ts';
import { loadQuery } from '../../shared/load.ts';
import { useWorkspace } from '../../shared/workspace.ts';

/** What is open for me and what I have given (API-380). */
export const mineQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: ['pilot', 'self-feedback', 'mine'] as const,
    queryFn: async ({ signal }) => (await api.request(PILOT_SELF_FEEDBACK_ENDPOINTS['API-380'], { signal })).data,
  });

/** A person's self feedback as the viewer may see it (API-382): a refusal is the same as an unknown person. */
export const personQuery = (api: ApiClient, personId: string) =>
  queryOptions({
    queryKey: ['pilot', 'self-feedback', 'person', personId] as const,
    queryFn: async ({ signal }) => (await api.request(PILOT_SELF_FEEDBACK_ENDPOINTS['API-382'], { params: { personId }, signal })).data,
  });

/** My direct reports (API-340), for the team tab. */
export const reportsQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: ['pilot', 'self-feedback', 'reports'] as const,
    queryFn: async ({ signal }) => (await api.request(WS_ORG_ENDPOINTS['API-340'], { signal })).data.directReports,
  });

export const loadMine = (queryClient: QueryClient, api: ApiClient) => loadQuery(queryClient, mineQuery(api));

/** My own self feedback for a component outside the page (the banner on My KPIs). */
export function useMine() {
  const { api } = useWorkspace();
  return useQuery(mineQuery(api));
}

/** A person's self feedback for the section on their page. */
export function usePersonSelfFeedback(personId: string) {
  const { api } = useWorkspace();
  return useQuery({ ...personQuery(api, personId), retry: false });
}
