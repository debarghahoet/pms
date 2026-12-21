// The inbox's reads. Every key starts with 'pilot' (shared/pilotKpis.ts PILOT_READS), so one invalidation after any pilot write reads them all again:
// a rating saved clears a reminder, and the bell is read again with it.
import { PILOT_NOTIFY_ENDPOINTS } from '@pms/contracts/api';
import { type QueryClient, queryOptions } from '@tanstack/react-query';
import type { ApiClient } from '../../apiClient.ts';
import { loadQuery } from '../../shared/load.ts';

/** Every item the page can show (API-405 `show=all`, the newest 100): the Unread view is these, filtered, so the switch reads nothing. */
export const notificationsQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: ['pilot', 'notifications', 'all'] as const,
    queryFn: async ({ signal }) => (await api.request(PILOT_NOTIFY_ENDPOINTS['API-405'], { query: { show: 'all' }, signal })).data,
  });

/** The bell's count (API-406). */
export const unreadQuery = (api: ApiClient) =>
  queryOptions({
    queryKey: ['pilot', 'notifications', 'count'] as const,
    queryFn: async ({ signal }) => (await api.request(PILOT_NOTIFY_ENDPOINTS['API-406'], { signal })).data.unread,
  });

export const loadNotifications = (queryClient: QueryClient, api: ApiClient) => loadQuery(queryClient, notificationsQuery(api));
