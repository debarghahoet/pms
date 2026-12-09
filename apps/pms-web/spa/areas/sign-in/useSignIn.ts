// Starting sign-in (SCR-01; 08 §8.2). API-001 is a browser navigation, not a call: the Worker redirects to the identity
// provider and back. Before it, the page checks the service, so nobody is sent there only to fail (09 §3.10).
import { AUTH_ENDPOINTS, LoginQuery, NO_ACCESS_PATH } from '@pms/contracts/api';
import { announce } from '@pms/ui';
import { rootRouteId, useNavigate, useRouteContext } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { checkService } from '../../routing/service.ts';
import { SIGN_IN_PAGE } from './copy.ts';
import { providerOffered } from './queries.ts';

/** Leaving the SPA for a server route or a fresh load. One seam, so tests can see where the page went. */
export const browser = {
  assign(url: string): void {
    window.location.assign(url);
  },
};

/** API-001's address, with the page to come back to; a `return` the contract refuses is left out (08 §8.2). */
export function loginUrl(returnTo?: string): string {
  const query = LoginQuery.safeParse({ return: returnTo });
  const path = AUTH_ENDPOINTS['API-001'].path;
  return query.success && query.data.return ? `${path}?${new URLSearchParams({ return: query.data.return })}` : path;
}

/**
 * Press to sign in: check the service, then leave for API-001. A pause or a lock shows its outcome page instead; no
 * answer leaves the person here, where the notice bar says so and offers its own Try again (09 §3.10). A deployment
 * that doesn't serve the provider's sign-in sends the person to the sign-in page, which says so, never to API-001's
 * error. The button stays busy until the browser leaves, and is free again if Back restores the page from the
 * back/forward cache.
 */
export function useSignIn(returnTo: string | undefined) {
  const { api, queryClient } = useRouteContext({ from: rootRouteId });
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) setPending(false);
    };
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, []);
  const signIn = () => {
    setPending(true);
    Promise.all([checkService(api), providerOffered({ api, queryClient })]).then(
      ([state, offered]) => {
        if (state === 'up' && offered) return browser.assign(loginUrl(returnTo));
        setPending(false);
        if (state === 'up') {
          // the sign-in page holds its button and says why; said aloud too, since focus stays on the button
          announce(SIGN_IN_PAGE.notSetUp);
          void navigate({ to: '/sign-in', search: { return: returnTo } });
        } else if (state !== 'unreachable') void navigate({ to: NO_ACCESS_PATH, search: { reason: state } });
      },
      () => setPending(false),
    );
  };
  return { pending, signIn };
}
