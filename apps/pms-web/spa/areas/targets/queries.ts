// The targets area's reads and writes. Every read key starts with `targets`, so a write elsewhere can refresh them by prefix.
import { WS_TARGETS_ENDPOINTS, type WsTarget, type WsTargetEntryBody, type WsTargetScope, type WsTargetUpdate } from '@pms/contracts/api';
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

// ---------------------------------------------------------------------------------------------------------------
// Writes: each is `useWrite`'s `send`, so a form shows the result and owns its words.

/** Besides the page's own loader, a write refreshes the targets read elsewhere (the drawer, the forms) and home's figures. */
export const WRITE_REFRESH = [['targets'], ['home']] as const;

/** API-227: a value for a date, which replaces an earlier entry for that date. */
export const addEntry = (api: ApiClient, variables: { readonly id: string; readonly body: WsTargetEntryBody }, idempotencyKey: string) =>
  api.request(WS_TARGETS_ENDPOINTS['API-227'], { params: { id: variables.id }, body: variables.body, idempotencyKey }).then((answer) => answer.data);

/** API-224: one definition for each of the people, who each get their own target. Resolves with the new ids. */
export const createTargets = (api: ApiClient, variables: { readonly body: WsTargetUpdate; readonly subjects: readonly string[] }, idempotencyKey: string): Promise<readonly string[]> =>
  api.request(WS_TARGETS_ENDPOINTS['API-224'], { body: { ...variables.body, subjectPersonIds: [...variables.subjects] }, idempotencyKey }).then((answer) => answer.data.ids);

/** API-225: the whole definition again. Resolves with the target's id. */
export const updateTarget = (api: ApiClient, variables: { readonly id: string; readonly body: WsTargetUpdate }, idempotencyKey: string): Promise<readonly string[]> =>
  api.request(WS_TARGETS_ENDPOINTS['API-225'], { params: { id: variables.id }, body: variables.body, idempotencyKey }).then((answer) => [answer.data.id]);

/** API-226: the target leaves the lists and takes no more entries. */
export const archiveTarget = (api: ApiClient, id: string, idempotencyKey: string) =>
  api.request(WS_TARGETS_ENDPOINTS['API-226'], { params: { id }, body: {}, idempotencyKey }).then((answer) => answer.data);
