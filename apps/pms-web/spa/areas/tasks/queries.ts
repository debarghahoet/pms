// My tasks' read (API-007; 08 §2.6): in memory only, and fetched each time the person arrives on the page, so a check-in
// just submitted or acknowledged has left the list (11 §11.4 rule 4; no background refetch, 11 §11.19).
import { TASK_ENDPOINTS, type Task } from '@pms/contracts/api';
import { type QueryClient, queryOptions } from '@tanstack/react-query';
import type { ApiClient } from '../../apiClient.ts';
import { loadQuery } from '../../shared/load.ts';

export function myTasksQuery(api: ApiClient) {
  return queryOptions({
    queryKey: ['tasks', 'mine'] as const,
    queryFn: async ({ signal }) => (await api.request(TASK_ENDPOINTS['API-007'], { signal })).data,
  });
}

export interface TasksLoad {
  /** This arrival's list or, when it couldn't be read, the last one this visit read; null when there is none. */
  tasks: Task[] | null;
  /** The list is the last one read, not this arrival's (SCR-02's error state: "may be out of date"). */
  outOfDate: boolean;
}

/**
 * The page's load: a fresh API-007 (the query's `staleTime` is 0). A failed read keeps the last list this visit read
 * (`loadQuery`), which sign-out and a 401 empty (AZ-51). Why it failed is the notice bar's or the session flow's to say;
 * the page says only that its list is out of date, or that it has none.
 */
export async function loadMyTasks(queryClient: QueryClient, api: ApiClient): Promise<TasksLoad> {
  const { data, outOfDate } = await loadQuery(queryClient, myTasksQuery(api));
  return { tasks: data?.tasks ?? null, outOfDate };
}
