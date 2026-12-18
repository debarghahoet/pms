// The sign-in area's chunk (SCR-01): the sign-in page, an overview of the product, and its outcome pages, each an
// OutcomePage (CMP-71) in a card, all in AppShell's minimal frame.
// Staging adds its persona picker through ./staging.ts; production's build has only the provider's button.
import { Link, OutcomePage } from '@pms/ui';
import { useRouter, useSearch } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { PRODUCT } from '../../routing/product.ts';
import { OUTCOME_ACTIONS, OUTCOME_PAGES, SESSION_ENDED_PAGE, SIGNED_OUT_PAGE } from './copy.ts';
import { SignInFrame } from './frame.tsx';
import { Landing } from './landing/Landing.tsx';
import { ProviderSignIn, SignInButton } from './signIn.tsx';
import { stagingSignIn } from './staging.ts';

/**
 * `/sign-in?return=`: the overview of the product, with the provider's button (SCR-01) in its hero, held with its reason
 * until the deployment serves it. Staging's persona picker goes in the same place.
 */
export function SignInPage(): ReactNode {
  const { return: returnTo } = useSearch({ from: '/public/sign-in' });
  const Staging = stagingSignIn();
  // the router says which product it is (tests build both in one build); the build's own is the default
  const product = useRouter().options.context.product ?? PRODUCT;
  return <Landing actions={Staging ? <Staging /> : <ProviderSignIn returnTo={returnTo} />} returnTo={returnTo} product={product} />;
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
 * The action of `/signed-out` and `/session-ended`: sign in again. Staging signs in on `/sign-in`, where the persona
 * picker is and the provider's button waits for staging's OAuth client (08 §A4.1a), so there the action goes to that
 * page, with the page to come back to, which the persona sign-in returns to; production's build folds the branch away
 * and keeps the provider's button.
 */
function SignInAgain({ label, returnTo }: { label: string; returnTo?: string | undefined }): ReactNode {
  if (import.meta.env.MODE === 'staging') {
    return (
      <Link variant="standalone" href={returnTo ? `/sign-in?${new URLSearchParams({ return: returnTo })}` : '/sign-in'}>
        {label}
      </Link>
    );
  }
  return <SignInButton returnTo={returnTo}>{label}</SignInButton>;
}

/** `/signed-out`: after sign-out, and what Back shows afterwards (UX-30). */
export function SignedOutPage(): ReactNode {
  return (
    <SignInFrame>
      <OutcomePage title={SIGNED_OUT_PAGE.title} actions={<SignInAgain label={SIGNED_OUT_PAGE.action} />}>
        {SIGNED_OUT_PAGE.body}
      </OutcomePage>
    </SignInFrame>
  );
}

/** `/session-ended?return=`: sign in again, then back to the page (D84). */
export function SessionEndedPage(): ReactNode {
  const { return: returnTo } = useSearch({ from: '/public/session-ended' });
  return (
    <SignInFrame>
      <OutcomePage title={SESSION_ENDED_PAGE.title} actions={<SignInAgain label={SESSION_ENDED_PAGE.action} returnTo={returnTo} />}>
        {SESSION_ENDED_PAGE.body}
      </OutcomePage>
    </SignInFrame>
  );
}
