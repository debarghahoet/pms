import { type ReactElement, type ReactNode, type Ref, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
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
  'children' | 'className' | 'style' | 'render' | 'isDisabled' | 'isPending' | 'aria-disabled'
> &
  Pending & {
    /** The visible label, which names the action ("Release 9 ratings", never "OK"; 09 §11.3). */
    children: ReactNode;
    /** primary: one filled button per view (11 §2.7). Default secondary. */
    variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
    /** md by default; sm inside table rows; lg for the single sign-in action (11 §5.1). 44 px below 600 px. */
    size?: 'sm' | 'md' | 'lg';
    /** `icon`: a round, icon-only button (a card's more menu); its name comes from `aria-label`. */
    shape?: 'default' | 'icon';
    /**
     * Disables the button and names the visible text that says why: the only way to disable it
     * (12 §3.0.2). It stays focusable with `aria-disabled`, so keyboard and screen-reader users
     * reach the reason.
     */
    disabledReasonId?: string;
    className?: string;
    ref?: Ref<HTMLButtonElement>;
  };

// The events that press a button. Keys: Enter and Space press it; a menu trigger (aria-haspopup)
// also opens on the arrows. Escape, Tab, focus and hover are never stopped.
const POINTER = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'] as const;
const PRESS_KEYS = new Set(['Enter', ' ']);
const OPEN_KEYS = new Set(['ArrowDown', 'ArrowUp']);

/**
 * Makes a disabled button inert to presses, on the element itself, before the events bubble to
 * React's handlers. Props alone can't: DialogTrigger and MenuTrigger hand the button their press
 * handlers through React Aria's PressResponder context. The cancelled click also stops the form's
 * implicit submission, which goes through its default button. Returns the cleanup.
 */
function guard(node: HTMLButtonElement): () => void {
  const stop = (e: Event): void => e.stopPropagation();
  const click = (e: Event): void => {
    e.preventDefault();
    e.stopPropagation();
  };
  const key = (e: KeyboardEvent): void => {
    if (PRESS_KEYS.has(e.key) || (OPEN_KEYS.has(e.key) && node.hasAttribute('aria-haspopup'))) e.stopPropagation();
  };
  for (const type of POINTER) node.addEventListener(type, stop);
  node.addEventListener('click', click);
  node.addEventListener('keydown', key);
  node.addEventListener('keyup', key);
  return () => {
    for (const type of POINTER) node.removeEventListener(type, stop);
    node.removeEventListener('click', click);
    node.removeEventListener('keydown', key);
    node.removeEventListener('keyup', key);
  };
}

/**
 * CMP-01, on React Aria's Button. Pressing, pending and disabling never change its size.
 * Pending is done here, not with React Aria's `isPending`, which announces assertively in its own
 * live region when the button has focus; CMP-01 and CMP-19 want one polite announcement. What
 * 11 §11.12 relies on stays: focus kept, presses and hover off, `aria-disabled` and `data-pending`.
 */
export function Button(props: ButtonProps): ReactElement {
  const { children, variant = 'secondary', size = 'md', shape = 'default', disabledReasonId, isPending, pendingLabel, className, ref, ...rest } =
    props;
  const pending = isPending === true;
  const disabled = disabledReasonId !== undefined;
  const inert = disabled || pending;

  const own = useRef<HTMLButtonElement | null>(null);
  const setRef = useCallback(
    (node: HTMLButtonElement | null) => {
      own.current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );

  // Attached before paint, and removed as soon as the button is enabled and idle again.
  useLayoutEffect(() => {
    const node = own.current;
    return inert && node ? guard(node) : undefined;
  }, [inert]);

  // One voice, polite, focused or not (CMP-01, CMP-19). The result is the caller's to announce.
  const wasPending = useRef(pending);
  useEffect(() => {
    if (pending && !wasPending.current && pendingLabel) announce(pendingLabel);
    wasPending.current = pending;
  }, [pending, pendingLabel]);

  const describedBy = [rest['aria-describedby'], disabledReasonId].filter(Boolean).join(' ');

  return (
    <AriaButton
      {...rest}
      {...(inert ? { 'aria-disabled': true } : {})}
      {...(describedBy ? { 'aria-describedby': describedBy } : {})}
      ref={setRef}
      className={cx(styles.root, className)}
      data-component="button"
      data-variant={variant}
      data-size={size}
      data-shape={shape}
      // React Aria writes its own data-pending last, so the attribute is added on the element it renders
      render={(dom) => <button {...dom} data-pending={pending || undefined} />}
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
