// Home's reads: the dashboard (API-330) for the chosen period, and the person's check-in tasks (API-007), which the
// attention list shows beside the workspace's own items. Both in memory only, read afresh on every arrival.
import { TASK_ENDPOINTS, type Task, WS_HOME_ENDPOINTS, type WsHome, type WsHomePeriodKey } from '@pms/contracts/api';
import { type QueryClient, queryOptions } from '@tanstack/react-query';
import { ApiError, type ApiClient } from '../../apiClient.ts';
import { type Loaded, loadQuery } from '../../shared/load.ts';
import { DEFAULT_PERIOD } from './model.ts';

export function homeQuery(api: ApiClient, period: WsHomePeriodKey) {
  return queryOptions({
    queryKey: ['home', 'dashboard', period] as const,
    queryFn: async ({ signal }) =>
      (await api.request(WS_HOME_ENDPOINTS['API-330'], { signal, ...(period === DEFAULT_PERIOD ? {} : { query: { period } }) })).data,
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

/** The route's load: the dashboard (never a throw for an API failure) and, beside it, the check-in tasks. */
export async function loadHome(queryClient: QueryClient, api: ApiClient, period: WsHomePeriodKey): Promise<HomeLoad> {
  const [home, tasks] = await Promise.all([
    loadQuery(queryClient, homeQuery(api, period)),
    queryClient.fetchQuery(checkinTasksQuery(api)).catch((error: unknown) => {
      if (error instanceof ApiError) return queryClient.getQueryData<Task[]>(checkinTasksQuery(api).queryKey) ?? [];
      throw error;
    }),
  ]);
  return { home, tasks };
}
