// The sign-in area's chunk (SCR-01): the sign-in page and its outcome pages, each an OutcomePage (CMP-71) in AppShell's
// minimal frame. Staging adds its persona picker through ./staging.ts; production's build has only the provider's button.
import { Link, OutcomePage } from '@pms/ui';
import { useSearch } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { OUTCOME_ACTIONS, OUTCOME_PAGES, SESSION_ENDED_PAGE, SIGNED_OUT_PAGE, SIGN_IN_PAGE } from './copy.ts';
import { ProviderSignIn, SignInButton } from './signIn.tsx';
import { SignInFrame } from './frame.tsx';
import { stagingSignIn } from './staging.ts';

/** `/sign-in?return=`: one button, the provider's (SCR-01), held with its reason until the deployment serves it. */
export function SignInPage(): ReactNode {
  const { return: returnTo } = useSearch({ from: '/public/sign-in' });
  const Staging = stagingSignIn();
  return (
    <SignInFrame brand>
      <OutcomePage title={SIGN_IN_PAGE.title} actions={Staging ? <Staging /> : <ProviderSignIn returnTo={returnTo} />}>
        {SIGN_IN_PAGE.body}
      </OutcomePage>
    </SignInFrame>
  );
}

/** `/no-access?reason=`: where a sign-in that found no session ends (09 §4.1). An unknown reason reads as `failed`. */
export function NoAccessPage(): ReactNode {
  const { reason } = useSearch({ from: '/public/no-access' });
  const { title, body, action } = OUTCOME_PAGES[reason];
  return (
    <SignInFrame>
      <OutcomePage title={title} actions={action ? <SignInButton>{OUTCOME_ACTIONS[action]}</SignInButton> : null}>
        {body}
      </OutcomePage>
    </SignInFrame>
  );
}

/**
 * `/signed-out`: after sign-out, and what Back shows afterwards (UX-30). Staging signs in on `/sign-in`, where the
 * persona picker is and the provider's button waits for staging's OAuth client (08 §A4.1a), so there the action goes
 * to that page; production's build folds the branch away and keeps the provider's button.
 */
export function SignedOutPage(): ReactNode {
  const action =
    import.meta.env.MODE === 'staging' ? (
      <Link variant="standalone" href="/sign-in">
        {SIGNED_OUT_PAGE.action}
      </Link>
    ) : (
      <SignInButton>{SIGNED_OUT_PAGE.action}</SignInButton>
    );
  return (
    <SignInFrame>
      <OutcomePage title={SIGNED_OUT_PAGE.title} actions={action}>
        {SIGNED_OUT_PAGE.body}
      </OutcomePage>
    </SignInFrame>
  );
}

/**
 * `/session-ended?return=`: sign in again, then back to the page (D84). Staging, as on `/signed-out`, goes to
 * `/sign-in`, with the page to come back to, which the persona sign-in returns to.
 */
export function SessionEndedPage(): ReactNode {
  const { return: returnTo } = useSearch({ from: '/public/session-ended' });
  const action =
    import.meta.env.MODE === 'staging' ? (
      <Link variant="standalone" href={returnTo ? `/sign-in?${new URLSearchParams({ return: returnTo })}` : '/sign-in'}>
        {SESSION_ENDED_PAGE.action}
      </Link>
    ) : (
      <SignInButton returnTo={returnTo}>{SESSION_ENDED_PAGE.action}</SignInButton>
    );
  return (
    <SignInFrame>
      <OutcomePage title={SESSION_ENDED_PAGE.title} actions={action}>
        {SESSION_ENDED_PAGE.body}
      </OutcomePage>
    </SignInFrame>
  );
}
