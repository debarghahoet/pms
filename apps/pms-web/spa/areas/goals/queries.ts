// The goals area's reads: the list (API-200) and the form context (API-217) for the route's loader, and the drawer's
// own reads, which share their query options with the loader so one cache serves both. Keys start with `goals`.
import { WS_OKR_ENDPOINTS, type WsOkrList, type WsOkrStatus } from '@pms/contracts/api';
import { type QueryClient, queryOptions } from '@tanstack/react-query';
import type { ApiClient } from '../../apiClient.ts';
import { loadQuery } from '../../shared/load.ts';
import type { GoalsView } from './copy.ts';

export interface ListParams {
  view: 'mine' | 'drafts' | 'team' | 'approvals' | 'department' | 'company' | 'all';
  period: string | undefined;
  status?: WsOkrStatus | undefined;
  level?: 'individual' | 'department' | 'company' | undefined;
}

/** The page's tab as the API's view: the alignment tree reads everything that is live. */
export const viewOf = (view: GoalsView): ListParams['view'] => (view === 'alignment' ? 'all' : view);

export const listQuery = (api: ApiClient, params: ListParams) =>
  queryOptions({
    queryKey: ['goals', 'list', params.view, params.period ?? '', params.status ?? '', params.level ?? ''] as const,
    queryFn: async ({ signal }) =>
      (
        await api.request(WS_OKR_ENDPOINTS['API-200'], {
          query: {
            view: params.view,
            ...(params.period === undefined ? {} : { periodKey: params.period }),
            ...(params.status === undefined ? {} : { status: params.status }),
            ...(params.level === undefined ? {} : { level: params.level }),
          },
          signal,
        })
      ).data,
  });

export const contextQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: ['goals', 'context'] as const,
    queryFn: async ({ signal }) => (await api.request(WS_OKR_ENDPOINTS['API-217'], { signal })).data,
  });

export const objectiveQuery = (api: ApiClient, id: string) =>
  queryOptions({
    queryKey: ['goals', 'objective', id] as const,
    queryFn: async ({ signal }) => (await api.request(WS_OKR_ENDPOINTS['API-202'], { params: { id }, signal })).data,
    retry: false,
  });

export const updatesQuery = (api: ApiClient, id: string) =>
  queryOptions({
    queryKey: ['goals', 'updates', id] as const,
    queryFn: async ({ signal }) => (await api.request(WS_OKR_ENDPOINTS['API-211'], { params: { id }, signal })).data,
  });

export const commentsQuery = (api: ApiClient, id: string) =>
  queryOptions({
    queryKey: ['goals', 'comments', id] as const,
    queryFn: async ({ signal }) => (await api.request(WS_OKR_ENDPOINTS['API-212'], { params: { id }, signal })).data,
  });

export const activityQuery = (api: ApiClient, id: string) =>
  queryOptions({
    queryKey: ['goals', 'activity', id] as const,
    queryFn: async ({ signal }) => (await api.request(WS_OKR_ENDPOINTS['API-215'], { params: { id }, signal })).data,
  });

export const weightQuery = (api: ApiClient, personId: string, period: string, exceptId: string | undefined) =>
  queryOptions({
    queryKey: ['goals', 'weight', personId, period, exceptId ?? ''] as const,
    queryFn: async ({ signal }) =>
      (
        await api.request(WS_OKR_ENDPOINTS['API-216'], {
          query: { personId, periodKey: period, ...(exceptId === undefined ? {} : { exceptId }) },
          signal,
        })
      ).data,
  });

/** What the route loads: the list for the tab (and, on Team, the approvals waiting), and the form context. */
export async function loadGoals(
  queryClient: QueryClient,
  api: ApiClient,
  deps: { view: GoalsView; period: string | undefined; status: WsOkrStatus | undefined },
  /** A manager or an admin: what waits for their approval is read beside every list, for the figure above it. */
  approves = deps.view === 'team',
) {
  const [list, context, approvals] = await Promise.all([
    loadQuery(queryClient, listQuery(api, { view: viewOf(deps.view), period: deps.period, status: deps.status })),
    loadQuery(queryClient, contextQuery(api)),
    (approves && deps.view !== 'drafts') || deps.view === 'team' ? loadQuery(queryClient, listQuery(api, { view: 'approvals', period: deps.period })) : Promise.resolve(null),
  ]);
  return { list, context, approvals };
}

export type GoalsLoaded = Awaited<ReturnType<typeof loadGoals>>;
export type { WsOkrList };
