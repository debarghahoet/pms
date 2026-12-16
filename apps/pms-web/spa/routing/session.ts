// The session bootstrap (API-005): who is signed in and what they may open, fetched before the signed-in shell paints
// (11 §11.4 rule 1, LS-5). Once per page load: the shell's banners and navigation are decided from it at each route
// render, and a delegation or grant shows at the next load (12 CMP-65, UX-02), so no navigation spends a read on it.
import { SESSION_ENDPOINTS, type Session } from '@pms/contracts/api';
import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { redirect, type ParsedLocation } from '@tanstack/react-router';
import { ApiError, type ApiClient, type SystemStore } from '../apiClient.ts';
import { clearPageHint } from './pageHint.ts';

export const SESSION_QUERY_KEY = ['session'] as const;

export interface SessionDeps {
  api: ApiClient;
  system: SystemStore;
}

export function sessionQuery({ api, system }: SessionDeps) {
  return queryOptions({
    queryKey: SESSION_QUERY_KEY,
    queryFn: async ({ signal }): Promise<Session> => {
      const { data } = await api.request(SESSION_ENDPOINTS['API-005'], { signal });
      system.clearSession(); // signed in: any earlier sign-in step is done
      system.setMode(data.mode); // read-only or locked shows from the first paint (AZ-21)
      return data;
    },
    staleTime: Infinity, // once per page load (above)
    gcTime: Infinity,
  });
}

/** The session this page load fetched, if it has: none before sign-in, or while the bootstrap is still running. */
export function cachedSession(queryClient: QueryClient): Session | undefined {
  return queryClient.getQueryData<Session>(SESSION_QUERY_KEY);
}

/**
 * The bootstrap's answer, the moment it is in the cache. The layout's own context carries it only once the whole route has loaded, and the
 * layout draws its shell and the page's skeleton before that, as soon as the person is known.
 */
export function useCachedSession(queryClient: QueryClient): Session | undefined {
  return useSyncExternalStore(
    (notify) => queryClient.getQueryCache().subscribe(notify),
    () => cachedSession(queryClient),
  );
}

/** Where a signed-out visit goes: sign-in, which comes back to the page asked for (09 §4.1). */
export function signInRedirect(location: Pick<ParsedLocation, 'href'>) {
  return redirect({ to: '/sign-in', search: { return: location.href }, replace: true });
}

/**
 * The signed-in layout's `beforeLoad`. No session, or one that ended, sends the visit to sign-in, replacing the
 * entry so Back doesn't return to a page that can't load. Any other failure is the layout's error page: paused,
 * maintenance, or "We can't reach the PMS right now" (09 §3.10). A refusal of the bootstrap itself, such as a
 * Worker without API-005 answering 404, is that last one too: no page of the person's is missing, the service is.
 */
export async function bootstrapSession(
  context: SessionDeps & { queryClient: QueryClient },
  location: Pick<ParsedLocation, 'href'>,
): Promise<Session> {
  try {
    return await context.queryClient.ensureQueryData(sessionQuery(context));
  } catch (error) {
    if (error instanceof ApiError && (error.kind === 'unauthenticated' || error.kind === 'session-ended')) {
      context.system.clearSession(); // the redirect is the flow's next step
      clearPageHint(); // nobody is signed in: the next person's first page is not drawn for this one's role
      throw signInRedirect(location);
    }
    if (error instanceof ApiError && error.kind === 'rejected') {
      throw new Error('The session bootstrap was refused', { cause: error });
    }
    throw error;
  }
}
