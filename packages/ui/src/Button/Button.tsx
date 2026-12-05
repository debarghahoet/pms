import { type ReactElement, type ReactNode, type Ref, useCallback, useEffect, useRef } from 'react';
import { Button as AriaButton, type ButtonProps as AriaButtonProps, VisuallyHidden } from 'react-aria-components';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import { announce } from '../LiveAnnouncer/LiveAnnouncer.tsx';
import '../motion.css';
import styles from './Button.module.css';

/** A button that can be busy must say what it is doing, because its label is hidden meanwhile. */
type Pending =
  | { isPending?: undefined; pendingLabel?: undefined }
  | {
      /** The action is running (09 §3.7): the label is hidden in place and the spinner shows (LS-8). */
      isPending: boolean;
      /** The name while busy, for example "Saving…" or "Releasing…". */
      pendingLabel: string;
    };

export type ButtonProps = Omit<
  AriaButtonProps,
  'children' | 'className' | 'style' | 'isDisabled' | 'isPending' | 'aria-disabled'
> &
  Pending & {
    /** The visible label, which names the action ("Release 9 ratings", never "OK"; 09 §11.3). */
    children: ReactNode;
    /** primary: one filled button per view (11 §2.7). Default secondary. */
    variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
    /** md by default; sm inside table rows; lg for the single sign-in action (11 §5.1). 44 px below 600 px. */
    size?: 'sm' | 'md' | 'lg';
    /**
     * Disables the button and names the visible text that says why: the only way to disable it
     * (12 §3.0.2). It stays focusable with `aria-disabled`, so keyboard and screen-reader users
     * reach the reason.
     */
    disabledReasonId?: string;
    className?: string;
    ref?: Ref<HTMLButtonElement>;
  };

// The events React Aria keeps on a pending button (focus, blur, hover); a disabled one keeps the same.
const KEEP = /Focus|Blur|Hover|Pointer(Enter|Leave|Over|Out)|Mouse(Enter|Leave|Over|Out)/;

/** Drops every other event handler, so pressing a disabled button does nothing. */
function inert<T extends object>(props: T): T {
  return Object.fromEntries(Object.entries(props).filter(([k]) => !k.startsWith('on') || KEEP.test(k))) as T;
}

/** CMP-01, on React Aria's Button. Pressing, pending and disabling never change its size. */
export function Button(props: ButtonProps): ReactElement {
  const { children, variant = 'secondary', size = 'md', disabledReasonId, isPending, pendingLabel, className, ref, ...rest } =
    props;
  const pending = isPending === true;
  const disabled = disabledReasonId !== undefined;

  const own = useRef<HTMLButtonElement | null>(null);
  const setRef = useCallback(
    (node: HTMLButtonElement | null) => {
      own.current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );

  // One voice: React Aria announces the pending state itself when the button has focus, so the
  // shared polite region speaks only when it hasn't (CMP-01, CMP-19).
  const wasPending = useRef(pending);
  useEffect(() => {
    const node = own.current;
    if (pending && !wasPending.current && pendingLabel && node !== node?.ownerDocument.activeElement) {
      announce(pendingLabel);
    }
    wasPending.current = pending;
  }, [pending, pendingLabel]);

  const describedBy = [rest['aria-describedby'], disabledReasonId].filter(Boolean).join(' ');

  return (
    <AriaButton
      {...(disabled ? inert(rest) : rest)}
      {...(disabled ? { 'aria-disabled': true, type: 'button' as const } : {})}
      {...(describedBy ? { 'aria-describedby': describedBy } : {})}
      ref={setRef}
      isPending={pending}
      className={cx(styles.root, className)}
      data-component="button"
      data-variant={variant}
      data-size={size}
    >
      {/* one grid cell: the hidden part keeps its width, so nothing moves (11 §11.12, LS-8) */}
      <span className={styles.label} aria-hidden={pending || undefined}>
        {children}
      </span>
      <span className={styles.busy} aria-hidden={!pending || undefined} data-motion={pending ? 'spin' : undefined}>
        <Icon name="spinner" />
        {pending ? <VisuallyHidden elementType="span">{pendingLabel}</VisuallyHidden> : null}
      </span>
    </AriaButton>
  );
}
