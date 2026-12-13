// My tasks' read (API-007; 08 §2.6): in memory only, and fetched each time the person arrives on the page, so a check-in
// just submitted or acknowledged has left the list (11 §11.4 rule 4; no background refetch, 11 §11.19).
import { TASK_ENDPOINTS, type Task, WS_HOME_ENDPOINTS, type WsHomeAttention } from '@pms/contracts/api';
import { type QueryClient, queryOptions } from '@tanstack/react-query';
import type { ApiClient } from '../../apiClient.ts';
import { loadQuery } from '../../shared/load.ts';

export function myTasksQuery(api: ApiClient) {
  return queryOptions({
    queryKey: ['tasks', 'mine'] as const,
    queryFn: async ({ signal }) => (await api.request(TASK_ENDPOINTS['API-007'], { signal })).data,
  });
}

/**
 * The workspace's own items that need the person: the dashboard's attention list (API-330), the one Home shows. It is Home's own read (the same key),
 * so the two lists are the same list. Its other figures are not used here.
 */
export function attentionQuery(api: ApiClient) {
  return queryOptions({
    queryKey: ['home', 'dashboard', 'current'] as const,
    queryFn: async ({ signal }) => (await api.request(WS_HOME_ENDPOINTS['API-330'], { signal })).data,
  });
}

export interface TasksLoad {
  /** This arrival's list or, when it couldn't be read, the last one this visit read; null when there is none. */
  tasks: Task[] | null;
  /** The workspace's items beside the check-ins (empty when they couldn't be read: the list is then marked out of date). */
  attention: WsHomeAttention[];
  /** The list is the last one read, not this arrival's (SCR-02's error state: "may be out of date"). */
  outOfDate: boolean;
}

/**
 * The page's load: a fresh API-007 (the query's `staleTime` is 0). A failed read keeps the last list this visit read
 * (`loadQuery`), which sign-out and a 401 empty (AZ-51). Why it failed is the notice bar's or the session flow's to say;
 * the page says only that its list is out of date, or that it has none.
 */
export async function loadMyTasks(queryClient: QueryClient, api: ApiClient): Promise<TasksLoad> {
  const [mine, home] = await Promise.all([loadQuery(queryClient, myTasksQuery(api)), loadQuery(queryClient, attentionQuery(api))]);
  return { tasks: mine.data?.tasks ?? null, attention: home.data?.attention ?? [], outOfDate: mine.outOfDate || home.outOfDate || (mine.data !== null && home.data === null) };
}
