// The feedback area's reads. The overview is the main page's (read on every arrival, in memory only); a request's
// detail and results are read by the drawer and by the results and response pages. Keys start with 'feedback', so one
// invalidation of ['feedback'] after a write reads all of them again.
import { WS_FEEDBACK_ENDPOINTS, type WsFeedbackSettings, type WsFeedbackToGive } from '@pms/contracts/api';
import { type QueryClient, queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiClient } from '../../apiClient.ts';
import { type Loaded, loadQuery } from '../../shared/load.ts';
import { useWorkspace } from '../../shared/workspace.ts';

export const overviewQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: ['feedback', 'overview'] as const,
    queryFn: async ({ signal }) => (await api.request(WS_FEEDBACK_ENDPOINTS['API-260'], { signal })).data,
  });

export const detailQuery = (api: ApiClient, id: string) =>
  queryOptions({
    queryKey: ['feedback', 'request', id] as const,
    queryFn: async ({ signal }) => (await api.request(WS_FEEDBACK_ENDPOINTS['API-262'], { params: { id }, signal })).data,
  });

export const resultsQuery = (api: ApiClient, id: string) =>
  queryOptions({
    queryKey: ['feedback', 'results', id] as const,
    queryFn: async ({ signal }) => (await api.request(WS_FEEDBACK_ENDPOINTS['API-263'], { params: { id }, signal })).data,
  });

export const settingsQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: ['feedback', 'settings'] as const,
    queryFn: async ({ signal }) => (await api.request(WS_FEEDBACK_ENDPOINTS['API-269'], { signal })).data,
  });

export const loadOverview = (queryClient: QueryClient, api: ApiClient) => loadQuery(queryClient, overviewQuery(api));
// a read by id: NOT_FOUND or FORBIDDEN becomes "Page not found", so a refusal never says the thing exists
export const loadDetail = (queryClient: QueryClient, api: ApiClient, id: string) => loadQuery(queryClient, detailQuery(api, id), { missing: 'page' });
export const loadResults = (queryClient: QueryClient, api: ApiClient, id: string) => loadQuery(queryClient, resultsQuery(api, id), { missing: 'page' });

/** The settings page is the admin's: anyone else reads nothing (the page says who can) rather than a refused call. */
export function loadSettings(queryClient: QueryClient, api: ApiClient, isAdmin: boolean): Promise<Loaded<WsFeedbackSettings>> {
  if (!isAdmin) return Promise.resolve({ data: null, outOfDate: false });
  return loadQuery(queryClient, settingsQuery(api));
}

/** A request's detail for the drawer: read only while a request is open, and not with the lists. */
export function useRequestDetail(id: string | undefined) {
  const { api } = useWorkspace();
  return useQuery({ ...detailQuery(api, id ?? ''), enabled: id !== undefined });
}

/** A request's results, for given feedback's text: read only for those who may read them. */
export function useRequestResults(id: string, enabled: boolean) {
  const { api } = useWorkspace();
  return useQuery({ ...resultsQuery(api, id), enabled });
}

/** The signed-in person's To-give row for a request, if the lists are already read (the cache only: nothing is fetched). */
export function useToGiveRow(id: string): WsFeedbackToGive | undefined {
  const { api } = useWorkspace();
  const queryClient = useQueryClient();
  return queryClient.getQueryData(overviewQuery(api).queryKey)?.toGive.find((row) => row.requestId === id);
}
