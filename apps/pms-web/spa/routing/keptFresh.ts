// What this visit has read stays fresh for KEPT_FRESH_MS (shared/load.ts), so a return to it paints at once. A write breaks that for
// everything: whatever it changed is read again on the next arrival, wherever it is read, so no screen shows kept data a write has
// outdated. The client is wrapped once, where the router is made, so no write (a form, an editor's autosave, a tour answer) can forget it.
import type { Query, QueryClient } from '@tanstack/react-query';
import type { ApiClient } from '../apiClient.ts';
import { SESSION_QUERY_KEY } from './session.ts';

/** A query that asks to be kept for good (the session, the tour answers, a check-in being written) keeps its own rules. */
const keptForGood = (query: Query): boolean => (query.options as { staleTime?: unknown }).staleTime === Infinity || query.queryKey[0] === SESSION_QUERY_KEY[0];

/** `api`, with every write (anything but a GET), answered or refused, marking all the kept reads stale. Nothing is read again until a page asks. */
export function markStaleOnWrites(api: ApiClient, queryClient: QueryClient): ApiClient {
  const request = async (endpoint: Parameters<ApiClient['request']>[0], ...options: unknown[]): Promise<unknown> => {
    try {
      return await (api.request as (endpoint: unknown, ...options: unknown[]) => Promise<unknown>)(endpoint, ...options);
    } finally {
      if (endpoint.method !== 'GET') void queryClient.invalidateQueries({ refetchType: 'none', predicate: (query) => !keptForGood(query) });
    }
  };
  return { request: request as ApiClient['request'] };
}
