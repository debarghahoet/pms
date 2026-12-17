// Home's API calls: the reads, the dashboard (API-330) for the chosen period and the person's check-in tasks (API-007),
// which the attention list shows beside the workspace's own items (both in memory only, kept for a minute, and read again after any write);
// and its one write, hiding or showing a getting-started list (API-331), run by the page through `useWrite`.
import { type Session, TASK_ENDPOINTS, type Task, WS_HOME_ENDPOINTS, type WsHome, type WsHomeChecklistAudience } from '@pms/contracts/api';
import { type QueryClient, queryOptions } from '@tanstack/react-query';
import { ApiError, type ApiClient } from '../../apiClient.ts';
import { KEPT_FRESH_MS, type Loaded, loadQuery } from '../../shared/load.ts';

/** The dashboard for a quarter (`2026-Q3`), or for the quarter that holds today when `period` is undefined. */
export function homeQuery(api: ApiClient, period: string | undefined) {
  return queryOptions({
    queryKey: ['home', 'dashboard', period ?? 'current'] as const,
    queryFn: async ({ signal }) =>
      (await api.request(WS_HOME_ENDPOINTS['API-330'], { signal, ...(period === undefined ? {} : { query: { period } }) })).data,
  });
}

/** The person's check-in tasks. A failed read is no tasks: the dashboard does not depend on them. */
export function checkinTasksQuery(api: ApiClient) {
  return queryOptions({
    queryKey: ['home', 'tasks'] as const,
    queryFn: async ({ signal }) => (await api.request(TASK_ENDPOINTS['API-007'], { signal })).data.tasks,
  });
}

export interface HomeLoad {
  readonly home: Loaded<WsHome>;
  readonly tasks: readonly Task[];
}

/**
 * The route's load: the dashboard (never a throw for an API failure) and, beside it, the check-in tasks, which are asked for only when the
 * session holds `tasks.checkins`: while an admin views as someone it does not, the server answers those reads NOT_FOUND on purpose, so
 * Home does not ask (and logs no 404).
 */
export async function loadHome(queryClient: QueryClient, api: ApiClient, period: string | undefined, capabilities: Session['capabilities']): Promise<HomeLoad> {
  const [home, tasks] = await Promise.all([
    loadQuery(queryClient, homeQuery(api, period)),
    capabilities.includes('tasks.checkins')
      ? queryClient.fetchQuery({ staleTime: KEPT_FRESH_MS, ...checkinTasksQuery(api) }).catch((error: unknown) => {
          if (error instanceof ApiError) return queryClient.getQueryData<Task[]>(checkinTasksQuery(api).queryKey) ?? [];
          throw error;
        })
      : ([] as Task[]),
  ]);
  return { home, tasks };
}

export interface ChecklistVisibilityBody {
  audience: WsHomeChecklistAudience;
  dismissed: boolean;
}

/** The write: hide a getting-started list, or bring it back. The server remembers it per person. */
export const setChecklistDismissed = (api: ApiClient, body: ChecklistVisibilityBody, idempotencyKey: string) =>
  api.request(WS_HOME_ENDPOINTS['API-331'], { body, idempotencyKey }).then((answer) => answer.data);
