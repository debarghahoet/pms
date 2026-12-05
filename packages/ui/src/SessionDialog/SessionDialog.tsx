import { Fragment, type ReactElement, type ReactNode, useEffect, useLayoutEffect, useRef } from 'react';
import { Button } from '../Button/Button.tsx';
import { cx } from '../cx.ts';
import { Dialog } from '../Dialog/Dialog.tsx';
import { Icon } from '../Icon/Icon.tsx';
import { announce } from '../LiveAnnouncer/LiveAnnouncer.tsx';
import { closeOpenPopovers } from '../Popover/Popover.tsx';
import styles from './SessionDialog.module.css';

/** For the variants that open a second tab to sign in: waiting while it's open; failed when it closed without signing in (12). */
export type SessionStatus = 'ready' | 'waiting' | 'failed';

interface SessionDialogBase {
  /** The shell opens and closes it, from its timers and the second tab's signal. The kit keeps no time. */
  isOpen: boolean;
  /** absolute-warning, ended and step-up only. */
  status?: SessionStatus;
}

export type SessionDialogProps = SessionDialogBase &
  (
    /** 2 minutes before the idle limit (09 §4.1). `secondsLeft` is the shell's timer; the kit only shows it. */
    | { variant: 'idle-warning'; secondsLeft: number; onStaySignedIn: () => void }
    /** 10 minutes before the 8-hour limit (09 §4.1). Escape is "Not now". */
    | { variant: 'absolute-warning'; onSignInAgain: () => void; onDismiss: () => void }
    /** After a 401: the unsaved text stays on the page (UX-12). */
    | { variant: 'ended'; onSignInAgain: () => void; onCopyText: () => void }
    /**
     * Before an action that needs a fresh sign-in (09 §4.1). The caller says why (`reason`) and names
     * the identity provider in `continueLabel`; the kit holds no provider name. Escape is Cancel.
     */
    | { variant: 'step-up'; reason: string; continueLabel: string; onContinue: () => void; onCancel: () => void }
    /** The second tab signed in as a different person; the shell has already discarded the unsaved text (09 §4.1, AZ-10). */
    | { variant: 'account'; onReload: () => void; onTryDifferentAccount: () => void }
  );

const WAITING = 'Waiting for the new tab…';
const FAILED = 'Sign-in didn\'t finish. Try again.';

/** m:ss, rounded up, so the last second shows 0:01 and never 0:00 while time is left. */
export function formatCountdown(secondsLeft: number): string {
  const s = Math.max(0, Math.ceil(secondsLeft));
  return `${String(Math.floor(s / 60))}:${String(s % 60).padStart(2, '0')}`;
}

/** The reserved line under the description (LS-3): the second tab's status, empty until it has one. */
function StatusLine({ status }: { status: SessionStatus }): ReactElement {
  const failed = status === 'failed';
  return (
    <p className={cx(styles.line, failed ? styles.failed : styles.waiting)}>
      {failed ? <Icon name="error" className={cx(styles.icon)} /> : null}
      {failed ? FAILED : status === 'waiting' ? WAITING : null}
    </p>
  );
}

interface Parts {
  title: string;
  description: ReactNode;
  line: ReactNode;
  actions: ReactNode;
  onEscape?: () => void;
}

function parts(props: SessionDialogProps, status: SessionStatus): Parts {
  switch (props.variant) {
    case 'idle-warning':
      return {
        title: 'Stay signed in?',
        description: 'You\'ll be signed out in 2 minutes because you\'ve been inactive.',
        // not a live region: a number read out every second would drown the dialog (09 SCR-22's countdown rule)
        line: (
          <p className={cx(styles.line)}>
            Time left: <span className={styles.countdown}>{formatCountdown(props.secondsLeft)}</span>
          </p>
        ),
        actions: <Button variant="primary" autoFocus onPress={props.onStaySignedIn}>Stay signed in</Button>,
      };
    case 'absolute-warning':
      return {
        title: 'Sign in again now?',
        description: 'You\'ll be signed out in 10 minutes because you\'ve been signed in for almost 8 hours.',
        line: <StatusLine status={status} />,
        actions: (
          <Fragment>
            <Button onPress={props.onDismiss}>Not now</Button>
            <Button variant="primary" autoFocus onPress={props.onSignInAgain}>Sign in again now</Button>
          </Fragment>
        ),
        onEscape: props.onDismiss,
      };
    case 'ended':
      return {
        title: 'Session ended',
        description: 'Your session ended, so we couldn\'t save your last change. It\'s still here. Sign in again in a new tab and we\'ll save it.',
        line: <StatusLine status={status} />,
        actions: (
          <Fragment>
            <Button onPress={props.onCopyText}>Copy text</Button>
            <Button variant="primary" autoFocus onPress={props.onSignInAgain}>Sign in again</Button>
          </Fragment>
        ),
      };
    case 'step-up':
      return {
        title: 'Confirm it\'s you',
        description: props.reason,
        line: <StatusLine status={status} />,
        actions: (
          <Fragment>
            <Button onPress={props.onCancel}>Cancel</Button>
            <Button variant="primary" autoFocus onPress={props.onContinue}>{props.continueLabel}</Button>
          </Fragment>
        ),
        onEscape: props.onCancel,
      };
    case 'account':
      return {
        title: 'Signed in as someone else',
        description: 'The new tab signed in to a different account. The text you hadn\'t saved on this page was discarded.',
        line: null,
        actions: (
          <Fragment>
            <Button onPress={props.onTryDifferentAccount}>Try a different account</Button>
            <Button variant="primary" autoFocus onPress={props.onReload}>Reload page</Button>
          </Fragment>
        ),
      };
  }
}

/**
 * CMP-56. The session's alert dialogs (UX-12, UX-13), on the kit Dialog. Focus goes to the action
 * that keeps the person working: "Stay signed in" (09 §10.4), or each variant's primary. As it
 * opens it closes any open popover, which would otherwise stack above it (--z-popover) and hold
 * focus. The shell owns the timers, the keep-alive, the second tab, its BroadcastChannel signal and
 * the forced save; this component only shows the state it's given.
 */
export function SessionDialog(props: SessionDialogProps): ReactElement {
  const { isOpen } = props;
  const status = props.variant === 'idle-warning' || props.variant === 'account' ? 'ready' : (props.status ?? 'ready');
  const { title, description, line, actions, onEscape } = parts(props, status);

  useLayoutEffect(() => {
    if (isOpen) closeOpenPopovers();
  }, [isOpen]);

  // the status line isn't a live region, so its changes are announced once each, politely
  const said = useRef<SessionStatus>('ready');
  useEffect(() => {
    if (isOpen && status !== said.current && status !== 'ready') announce(status === 'waiting' ? WAITING : FAILED);
    said.current = isOpen ? status : 'ready';
  }, [isOpen, status]);

  return (
    <Dialog
      variant="confirm"
      isOpen={isOpen}
      title={title}
      description={description}
      actions={actions}
      {...(onEscape ? { onOpenChange: (open: boolean) => { if (!open) onEscape(); } } : { isKeyboardDismissDisabled: true })}
    >
      {line}
    </Dialog>
  );
}
