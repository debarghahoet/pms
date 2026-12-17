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

/** The goals a target for these people may count toward in this period (the form's Goal field). Read when the field is on screen. */
export function goalChoicesQuery(api: ApiClient, subjects: readonly string[], periodFrom: string, periodTo: string) {
  return queryOptions({
    queryKey: ['targets', 'goals', [...subjects].sort().join(','), periodFrom, periodTo] as const,
    queryFn: async ({ signal }) =>
      (await api.request(WS_TARGETS_ENDPOINTS['API-228'], { query: { subjectPersonIds: [...subjects].sort().join(','), periodFrom, periodTo }, signal })).data,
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

/**
 * The route's load: the view's own list, for the department in the URL. The live targets come from two reads, those whose period
 * has not ended and those whose has, because the quarter the page shows can be any quarter and a target's period is free (it
 * may start before the quarter and end after it); the archived ones are one read.
 */
export async function loadTargets(
  queryClient: QueryClient,
  api: ApiClient,
  deps: { readonly view: TargetsView; readonly scope: WsTargetScope; readonly dept: string | undefined },
): Promise<TargetsLoad> {
  const { view, scope } = deps;
  const scopes: readonly WsTargetScope[] = scope === 'archived' ? ['archived'] : ['current', 'past'];
  const read = (one: WsTargetScope): Promise<Loaded<TargetsData>> =>
    view === 'team'
      ? loadQuery(queryClient, teamQuery(api, one, deps.dept))
      : loadQuery(queryClient, mineQuery(api, one)).then((loaded) => ({ ...loaded, data: loaded.data === null ? null : { ...loaded.data, departments: [] } }));
  const reads = await Promise.all(scopes.map(read));
  const parts: TargetsData[] = [];
  for (const one of reads) if (one.data !== null) parts.push(one.data);
  const outOfDate = reads.some((one) => one.outOfDate);
  if (parts.length < reads.length) return { view, scope, data: null, outOfDate };
  // the two reads are each in the server's order; one list is in the same order again (a team's by person, then the newest period first)
  const order = (a: WsTarget, b: WsTarget): number =>
    (view === 'team' ? a.subject.displayName.localeCompare(b.subject.displayName) || a.subject.id.localeCompare(b.subject.id) : 0) ||
    b.periodFrom.localeCompare(a.periodFrom) ||
    a.metricName.localeCompare(b.metricName) ||
    a.id.localeCompare(b.id);
  const data: TargetsData = {
    items: parts.filter((part) => part.items.length > 0).length > 1 ? parts.flatMap((part) => part.items).sort(order) : parts.flatMap((part) => part.items),
    truncated: parts.some((part) => part.truncated),
    departments: parts[0]?.departments ?? [],
  };
  return { view, scope, data, outOfDate };
}

// ---------------------------------------------------------------------------------------------------------------
// Writes: each is `useWrite`'s `send`, so a form shows the result and owns its words.

/** Besides the page's own loader, a write refreshes the targets read elsewhere (the drawer, the forms) and the figures that count a target toward a goal: Home's, My team's and the goals'. */
export const WRITE_REFRESH = [['targets'], ['home'], ['goals'], ['team']] as const;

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
