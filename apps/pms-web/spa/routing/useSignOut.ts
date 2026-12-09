// Signing out (API-003), as the person menu runs it: the call, the announcement, and what leaves memory.
import { AUTH_ENDPOINTS } from '@pms/contracts/api';
import { announce, toast } from '@pms/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import { ApiError, type ApiClient, newIdempotencyKey } from '../apiClient.ts';
import { PERSON_MENU } from './copy.ts';

/**
 * Signing out ends the session at the API first. Only then does the page go to `/signed-out`, replacing the entry,
 * and everything this visit read leaves memory: the query cache, the session's included, and the router's cached
 * matches (UX-30, AZ-51). If the API doesn't sign out, the person is still signed in and stays: a 401 is the session
 * flow's to follow, no answer is the notice bar's to say (09 §3.10), and a refusal it does not say is a toast.
 */
export function useSignOut(api: ApiClient): { pending: boolean; signOut: () => Promise<void> } {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const signOut = useCallback(async () => {
    setPending(true);
    announce(PERSON_MENU.signingOut);
    try {
      await api.request(AUTH_ENDPOINTS['API-003'], { idempotencyKey: newIdempotencyKey() });
    } catch (error) {
      setPending(false);
      if (error instanceof ApiError && (error.kind === 'rejected' || error.kind === 'contract')) toast.error(PERSON_MENU.signOutFailed);
      return;
    }
    await router.navigate({ to: '/signed-out', replace: true });
    queryClient.clear();
    router.clearCache();
  }, [api, router, queryClient]);
  return { pending, signOut };
}
