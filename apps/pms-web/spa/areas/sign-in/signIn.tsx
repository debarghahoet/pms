// Starting sign-in (SCR-01; 08 §8.2). API-001 is a browser navigation, not a call: the Worker redirects to the identity
// provider and back. Before it, the page checks the service, so nobody is sent there only to fail (09 §3.10).
import { AUTH_ENDPOINTS, LoginQuery, NO_ACCESS_PATH } from '@pms/contracts/api';
import { Button, type ButtonProps, announce } from '@pms/ui';
import { rootRouteId, useNavigate, useRouteContext } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useId, useState } from 'react';
import { checkService } from '../../routing/service.ts';
import { SIGNING_IN, SIGN_IN_PAGE } from './copy.ts';
import { providerOffered, signInOptionsQuery } from './options.ts';
import styles from './signIn.module.css';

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

export interface SignInButtonProps {
  /** The page to come back to after sign-in. */
  returnTo?: string | undefined;
  /** The button's name: the provider's sign-in, "Try a different account" or "Sign in again". */
  children: string;
  disabledReasonId?: string | undefined;
}

/** The single action of the sign-in and outcome pages: primary, and large (11 §5.1, `--size-control-lg`). */
export function SignInButton({ returnTo, children, disabledReasonId }: SignInButtonProps): ReactNode {
  const { pending, signIn } = useSignIn(returnTo);
  const disabled: Pick<ButtonProps, 'disabledReasonId'> = disabledReasonId ? { disabledReasonId } : {};
  return (
    <Button variant="primary" size="lg" isPending={pending} pendingLabel={SIGNING_IN} onPress={signIn} {...disabled}>
      {children}
    </Button>
  );
}

/**
 * The sign-in page's own button: the provider's, held with its reason once the deployment has said it doesn't serve
 * the provider's sign-in (the first press asks). The reason's line is always there, the page's last, so nothing moves
 * when it fills (LS-9).
 */
export function ProviderSignIn({ returnTo }: Pick<SignInButtonProps, 'returnTo'>): ReactNode {
  const { api } = useRouteContext({ from: rootRouteId });
  const options = useQuery({ ...signInOptionsQuery(api), enabled: false }); // reads what a press has learnt, asks nothing
  const reasonId = useId();
  const held = options.data?.google === false;
  return (
    <div className={styles.provider}>
      <SignInButton returnTo={returnTo} disabledReasonId={held ? reasonId : undefined}>
        {SIGN_IN_PAGE.action}
      </SignInButton>
      <p id={reasonId} className={styles.reason}>
        {held ? SIGN_IN_PAGE.notSetUp : null}
      </p>
    </div>
  );
}
