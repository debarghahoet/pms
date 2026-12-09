// Everything the goals area asks of the API, and nothing else does: the reads (the list API-200 and the form context
// API-217 for the route's loader, and the drawer's own reads, which share their query options with the loader so one cache
// serves both) and the writes' senders, which `useWrite` runs. Keys start with `goals`. Components call the hooks and
// senders here; none of them names an endpoint.
import {
  WS_OKR_ENDPOINTS,
  type WsOkrCommentBody,
  type WsOkrCreateBody,
  type WsOkrKeyResultCreateBody,
  type WsOkrKeyResultUpdateBody,
  type WsOkrProgressBody,
  type WsOkrStatus,
  type WsOkrUpdateBody,
} from '@pms/contracts/api';
import { type QueryClient, queryOptions, useQuery } from '@tanstack/react-query';
import type { ApiClient } from '../../apiClient.ts';
import { loadQuery } from '../../shared/load.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { GOALS, type GoalsView } from './copy.ts';
import type { Option } from './options.ts';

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

// --- read hooks: the drawer's reads and the parent choices ------------------------------------------------------------

/** One goal in full, for the drawer; `enabled` false until a goal is named. */
export function useObjective(id: string | undefined) {
  const { api } = useWorkspace();
  return useQuery({ ...objectiveQuery(api, id ?? ''), enabled: id !== undefined });
}

export const useUpdates = (id: string) => useQuery(updatesQuery(useWorkspace().api, id));
export const useComments = (id: string) => useQuery(commentsQuery(useWorkspace().api, id));
export const useActivity = (id: string) => useQuery(activityQuery(useWorkspace().api, id));

/** How much of the owner's 100% is still unassigned in the quarter; only read for an individual goal. */
export function useWeight(personId: string, period: string, enabled: boolean) {
  const { api } = useWorkspace();
  return useQuery({ ...weightQuery(api, personId, period, undefined), enabled });
}

const LEVEL_RANK = { company: 0, department: 1, individual: 2 } as const;
type Level = keyof typeof LEVEL_RANK;

/** The goals a new or edited goal may align under: live, in the quarter, at a strictly higher level. */
export function useParentOptions(period: string, level: Level, selfId: string | undefined, keep?: { id: string; title: string; level: Level } | null): { options: Option[]; loading: boolean } {
  const { api } = useWorkspace();
  const read = useQuery({ ...listQuery(api, { view: 'all', period }), enabled: level !== 'company' });
  const choice = (id: string, title: string, of: Level): Option => ({ id, name: GOALS.form.parentChoice(title, GOALS.levels[of]) });
  const found = (read.data?.items ?? []).filter((item) => item.state === 'active' && item.id !== selfId && LEVEL_RANK[item.level] < LEVEL_RANK[level]).map((item) => choice(item.id, item.title, item.level));
  if (keep !== undefined && keep !== null && !found.some((option) => option.id === keep.id)) found.unshift(choice(keep.id, keep.title, keep.level));
  return { options: [{ id: 'none', name: GOALS.form.noParent }, ...found], loading: read.isPending && level !== 'company' };
}

// --- writes: the senders `useWrite` runs ------------------------------------------------------------------------------

/** What a goal write changes besides the goal page's own reads: the home dashboard shows goals too. */
export const GOAL_READS = [['goals'], ['home']] as const;

export const createGoal = (api: ApiClient, body: WsOkrCreateBody, idempotencyKey: string) =>
  api.request(WS_OKR_ENDPOINTS['API-201'], { body, idempotencyKey }).then((answer) => answer.data);

export const updateGoal = (api: ApiClient, variables: { id: string; body: WsOkrUpdateBody }, idempotencyKey: string) =>
  api.request(WS_OKR_ENDPOINTS['API-203'], { params: { id: variables.id }, body: variables.body, idempotencyKey }).then((answer) => answer.data);

export const submitGoal = (api: ApiClient, id: string, idempotencyKey: string) =>
  api.request(WS_OKR_ENDPOINTS['API-204'], { params: { id }, idempotencyKey }).then((answer) => answer.data);

export const approveGoal = (api: ApiClient, id: string, idempotencyKey: string) =>
  api.request(WS_OKR_ENDPOINTS['API-205'], { params: { id }, body: { decision: 'approve' }, idempotencyKey }).then((answer) => answer.data);

export const returnGoal = (api: ApiClient, variables: { id: string; note: string }, idempotencyKey: string) =>
  api.request(WS_OKR_ENDPOINTS['API-205'], { params: { id: variables.id }, body: { decision: 'return', note: variables.note }, idempotencyKey }).then((answer) => answer.data);

export const changeGoalState = (api: ApiClient, variables: { id: string; state: 'active' | 'closed' | 'cancelled' }, idempotencyKey: string) =>
  api.request(WS_OKR_ENDPOINTS['API-206'], { params: { id: variables.id }, body: { state: variables.state }, idempotencyKey }).then((answer) => answer.data);

/** A key result added to a goal (`create`), or one changed (`update`). */
export type KeyResultWrite = { objectiveId: string; create: WsOkrKeyResultCreateBody } | { keyResultId: string; update: WsOkrKeyResultUpdateBody };

export const saveKeyResult = (api: ApiClient, variables: KeyResultWrite, idempotencyKey: string) =>
  ('create' in variables
    ? api.request(WS_OKR_ENDPOINTS['API-207'], { params: { id: variables.objectiveId }, body: variables.create, idempotencyKey })
    : api.request(WS_OKR_ENDPOINTS['API-208'], { params: { id: variables.keyResultId }, body: variables.update, idempotencyKey })
  ).then((answer) => answer.data);

export const removeKeyResult = (api: ApiClient, id: string, idempotencyKey: string) =>
  api.request(WS_OKR_ENDPOINTS['API-209'], { params: { id }, idempotencyKey }).then((answer) => answer.data);

export const postProgress = (api: ApiClient, variables: { keyResultId: string; body: WsOkrProgressBody }, idempotencyKey: string) =>
  api.request(WS_OKR_ENDPOINTS['API-210'], { params: { id: variables.keyResultId }, body: variables.body, idempotencyKey }).then((answer) => answer.data);

export const postComment = (api: ApiClient, variables: { id: string; body: WsOkrCommentBody['body'] }, idempotencyKey: string) =>
  api.request(WS_OKR_ENDPOINTS['API-213'], { params: { id: variables.id }, body: { body: variables.body }, idempotencyKey }).then((answer) => answer.data);

export const deleteComment = (api: ApiClient, id: string, idempotencyKey: string) =>
  api.request(WS_OKR_ENDPOINTS['API-214'], { params: { id }, idempotencyKey }).then((answer) => answer.data);
