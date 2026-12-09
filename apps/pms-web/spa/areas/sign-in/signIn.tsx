// The sign-in buttons (SCR-01): the single action of the sign-in page and of the outcome pages, and the provider's button
// with the reserved line that says why it is held. What a press does is ./useSignIn.ts.
import { Button, type ButtonProps } from '@pms/ui';
import { rootRouteId, useRouteContext } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useId } from 'react';
import { SIGNING_IN, SIGN_IN_PAGE } from './copy.ts';
import { signInOptionsQuery } from './queries.ts';
import styles from './signIn.module.css';
import { useSignIn } from './useSignIn.ts';

export interface SignInButtonProps {
  /** The page to come back to after sign-in. */
  returnTo?: string | undefined;
  /** The button's name: the provider's sign-in, "Try a different account" or "Sign in again". */
  children: string;
  disabledReasonId?: string | undefined;
  /** The page's one filled button is primary; a repeat of it further down the page is secondary. */
  variant?: Extract<ButtonProps['variant'], 'primary' | 'secondary'>;
}

/** The action of the sign-in and outcome pages: primary by default, and large (11 §5.1, `--size-control-lg`). */
export function SignInButton({ returnTo, children, disabledReasonId, variant = 'primary' }: SignInButtonProps): ReactNode {
  const { pending, signIn } = useSignIn(returnTo);
  const disabled: Pick<ButtonProps, 'disabledReasonId'> = disabledReasonId ? { disabledReasonId } : {};
  return (
    <Button variant={variant} size="lg" isPending={pending} pendingLabel={SIGNING_IN} onPress={signIn} {...disabled}>
      {children}
    </Button>
  );
}

export interface ProviderButtonProps extends Pick<SignInButtonProps, 'returnTo'> {
  /** Why the button is held, in words, or null when it is not. A held button points at these words. */
  reason: string | null;
  /** The line for the reason is there before it has anything to say, so nothing moves when it fills (LS-9). */
  reserveLine?: boolean;
  /** The id of words drawn elsewhere that say why the button is held (staging puts them in its own, staging-only section); this component then draws no line of its own. */
  reasonId?: string;
}

/** The provider's button and, under it, the line that says why it is held, when it is. Production's and staging's share it. */
export function ProviderButton({ returnTo, reason, reserveLine = false, reasonId: outsideId }: ProviderButtonProps): ReactNode {
  const ownId = useId();
  const reasonId = outsideId ?? ownId;
  return (
    <div className={styles.provider}>
      <SignInButton returnTo={returnTo} disabledReasonId={reason === null ? undefined : reasonId}>
        {SIGN_IN_PAGE.action}
      </SignInButton>
      {outsideId === undefined && (reserveLine || reason !== null) ? (
        <p id={reasonId} className={styles.reason}>
          {reason}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The sign-in page's own button: the provider's, held with its reason once the deployment has said it doesn't serve
 * the provider's sign-in (the first press asks). The reason's line is always there, the page's last.
 */
export function ProviderSignIn({ returnTo }: Pick<SignInButtonProps, 'returnTo'>): ReactNode {
  const { api } = useRouteContext({ from: rootRouteId });
  const options = useQuery({ ...signInOptionsQuery(api), enabled: false }); // reads what a press has learnt, asks nothing
  return <ProviderButton returnTo={returnTo} reason={options.data?.google === false ? SIGN_IN_PAGE.notSetUp : null} reserveLine />;
}
