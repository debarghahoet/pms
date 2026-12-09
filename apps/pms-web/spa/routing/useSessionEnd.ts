// A session that ends mid-visit (09 §4.1): the signed-in layout leaves for sign-in, then forgets what the visit read.
import type { QueryClient } from '@tanstack/react-query';
import { useLocation, useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import type { SystemState, SystemStore } from '../apiClient.ts';

/**
 * A 401 mid-session: sign in again, then come back here (09 §4.1). Once the signed-in page has gone, nothing it read
 * stays in memory: the query cache and the router's cached matches, the session's included (UX-30, AZ-51).
 * Until the sign-in page replaces it, the page shows nothing: what it would say of the read the 401 answered (its
 * route's error page, a list that "couldn't be loaded") isn't so (09 §9.5). A 401 that answers on the way, such as
 * the save a form makes as it leaves (UX-11), changes nothing: the way and its return address are set.
 *
 * Returns whether the page is to be shown as gone: the store says the session ended, or the way out is still running.
 * TODO(AG-09 CMP-56, CMP-16): SessionDialog keeps the page and signs in again in a second tab (D84), and the step-up
 * dialog opens the provider's step-up or, for a persona session (`session.via`), the persona form (08 §A4.9).
 */
export function useSessionEnd(session: SystemState['session'], system: SystemStore, queryClient: QueryClient): boolean {
  const location = useLocation();
  const router = useRouter();
  const ended = session === 'sign-in' || session === 'sign-in-again';
  const [leaving, setLeaving] = useState(false);
  const left = useRef(false); // set at once, where `leaving` waits for a render
  useEffect(() => {
    if (session !== 'sign-in' && session !== 'sign-in-again') return;
    system.clearSession();
    if (left.current) return;
    left.current = true;
    setLeaving(true);
    void router
      .navigate({
        to: session === 'sign-in' ? '/sign-in' : '/session-ended',
        search: { return: location.href },
        replace: true,
      })
      .then(() => {
        queryClient.clear();
        router.clearCache();
        // only matters if another navigation kept this shell
        left.current = false;
        setLeaving(false);
      });
  }, [session, system, router, queryClient, location.href]);
  return ended || leaving;
}
