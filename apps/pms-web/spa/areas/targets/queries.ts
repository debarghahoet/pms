// The targets area's reads. Every key starts with `targets`, so a write elsewhere can refresh them by prefix.
import { WS_TARGETS_ENDPOINTS, type WsTarget, type WsTargetScope } from '@pms/contracts/api';
import { type QueryClient, queryOptions } from '@tanstack/react-query';
import type { ApiClient } from '../../apiClient.ts';
import { type Loaded, loadQuery } from '../../shared/load.ts';
import type { TargetsView } from './model.ts';

export function mineQuery(api: ApiClient, scope: WsTargetScope) {
  return queryOptions({
    queryKey: ['targets', 'mine', scope] as const,
    queryFn: async ({ signal }) => (await api.request(WS_TARGETS_ENDPOINTS['API-220'], { query: { scope }, signal })).data,
  });
}

export function teamQuery(api: ApiClient, scope: WsTargetScope, departmentId: string | undefined) {
  return queryOptions({
    queryKey: ['targets', 'team', scope, departmentId ?? null] as const,
    queryFn: async ({ signal }) =>
      (await api.request(WS_TARGETS_ENDPOINTS['API-221'], { query: { scope, ...(departmentId === undefined ? {} : { departmentId }) }, signal })).data,
  });
}

/** Who the caller may set targets for. Read when the form opens, not with the page. */
export function subjectsQuery(api: ApiClient) {
  return queryOptions({
    queryKey: ['targets', 'subjects'] as const,
    queryFn: async ({ signal }) => (await api.request(WS_TARGETS_ENDPOINTS['API-222'], { signal })).data,
  });
}

export function detailQuery(api: ApiClient, id: string) {
  return queryOptions({
    queryKey: ['targets', 'detail', id] as const,
    queryFn: async ({ signal }) => (await api.request(WS_TARGETS_ENDPOINTS['API-223'], { params: { id }, signal })).data,
  });
}

/** What the page shows, whichever view it is: the targets, whether the list was cut, and the admin's department list. */
export interface TargetsData {
  readonly items: readonly WsTarget[];
  readonly truncated: boolean;
  readonly departments: readonly { readonly id: string; readonly name: string }[];
}

export interface TargetsLoad extends Loaded<TargetsData> {
  readonly view: TargetsView;
  readonly scope: WsTargetScope;
}

/** The route's load: the view's own list, for the scope and department in the URL. */
export async function loadTargets(
  queryClient: QueryClient,
  api: ApiClient,
  deps: { readonly view: TargetsView; readonly scope: WsTargetScope; readonly dept: string | undefined },
): Promise<TargetsLoad> {
  const { view, scope } = deps;
  if (view === 'team') {
    const loaded = await loadQuery(queryClient, teamQuery(api, scope, deps.dept));
    return { view, scope, data: loaded.data, outOfDate: loaded.outOfDate };
  }
  const loaded = await loadQuery(queryClient, mineQuery(api, scope));
  return { view, scope, data: loaded.data === null ? null : { ...loaded.data, departments: [] }, outOfDate: loaded.outOfDate };
}
