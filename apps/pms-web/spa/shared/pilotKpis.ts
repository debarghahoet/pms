// The pilot's KPI reads, in shared/ because the people area's person page and the KPI areas both use them. Every key starts with `pilot`, so a write invalidates them all at once (`invalidates: PILOT_READS`).
import { PILOT_KPI_ENDPOINTS } from '@pms/contracts/api';
import { type QueryClient, queryOptions } from '@tanstack/react-query';
import type { ApiClient } from '../apiClient.ts';
import { loadQuery } from './load.ts';

/** Every read of the pilot, by prefix, for a write to invalidate. */
export const PILOT_READS = [['pilot']] as const;

/** My KPIs (API-370). */
export const myKpisQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: ['pilot', 'kpis', 'mine'] as const,
    queryFn: async ({ signal }) => (await api.request(PILOT_KPI_ENDPOINTS['API-370'], { signal })).data,
  });

/** Someone's KPIs, as the viewer may see them (API-371): a refusal is the same as an unknown person. */
export const personKpisQuery = (api: ApiClient, personId: string) =>
  queryOptions({
    queryKey: ['pilot', 'kpis', 'person', personId] as const,
    queryFn: async ({ signal }) => (await api.request(PILOT_KPI_ENDPOINTS['API-371'], { params: { personId }, signal })).data,
  });

export const loadMyKpis = (queryClient: QueryClient, api: ApiClient) => loadQuery(queryClient, myKpisQuery(api));
