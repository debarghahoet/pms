import { Children, Fragment, type ReactElement, type ReactNode, isValidElement, useId, useLayoutEffect, useRef } from 'react';
import { Button } from '../Button/Button.tsx';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import styles from './Banner.module.css';

/** `data-*` attributes go to the root element, so a caller can mark a banner (a build check, a test). */
export type DataAttributes = { [key: `data-${string}`]: string | number | boolean | undefined };

/**
 * Under the header (D97, 11 §11.7 rule 1), decided at route render, in this order of priority
 * (09 §3.8). `environment` is staging's (08 §A4.1a): first, never dismissed, and not one of the two.
 */
export const BANNER_ORDER = ['environment', 'acting-for', 'on-notice', 'hot-fix', 'guide-updated', 'back-after-pause', 'planned-maintenance'] as const;
export type BannerKind = (typeof BANNER_ORDER)[number];
type DismissibleKind = 'hot-fix' | 'guide-updated' | 'back-after-pause' | 'planned-maintenance';

/** At most two banners under the header at once (09 §3.8); `environment` isn't counted. */
export const BANNER_LIMIT = 2;

export type BannerProps = DataAttributes & {
  /** The words: 09 §3.8's, written by the caller. The kit holds none. */
  children: ReactNode;
  /** One optional action after the words, such as a "See what changed" Link. */
  action?: ReactNode;
} & (
    /** 09 §3.8 marks these dismissible. The caller saves the dismissal quietly (11 §15.2). */
    | { kind: DismissibleKind; onDismiss: () => void }
    | { kind: Exclude<BannerKind, DismissibleKind>; onDismiss?: never }
  );

/** The bottom notice bar's three (11 §11.7 rules 2 and 5), in priority order: one shows at a time. */
export const NOTICE_ORDER = ['paused', 'read-only', 'network'] as const;
export type NoticeKind = (typeof NOTICE_ORDER)[number];

export type NoticeProps = DataAttributes & {
  kind: NoticeKind;
  /** The words: 09 §3.8's and §9.5's, written by the caller. They never change while it shows (rule 4). */
  children: ReactNode;
  /** "Copy text" when paused (UX-33); "Try again" for the network. */
  action?: ReactNode;
};

// the paused banner takes the warning colours and the error shape (11 §2.5, §9.1); the network notice
// is an error message too (09 §9.5); information banners lead with their words, with no icon
const NOTICE_LOOK = {
  paused: { tone: 'warning', icon: true, role: 'alert' },
  'read-only': { tone: 'info', icon: false, role: 'status' },
  network: { tone: 'warning', icon: true, role: 'status' },
} as const;

/** 11 §15.2: after a dismiss, focus goes to the page's h1, never to the body. */
function focusPageHeading(): void {
  const h1 = document.querySelector<HTMLElement>('main h1') ?? document.querySelector<HTMLElement>('h1');
  if (!h1) return;
  if (!h1.hasAttribute('tabindex')) h1.setAttribute('tabindex', '-1');
  h1.focus();
}

/**
 * CMP-37, under the header. No live role: it is in the first paint and read in page order (12).
 * Place it in a BannerStack, which orders and limits them.
 */
export function Banner(props: BannerProps): ReactElement {
  const { kind, children, action, onDismiss, ...data } = props;
  const textId = useId();
  return (
    <div {...data} className={styles.banner} data-component="banner" data-kind={kind} data-tone="info">
      <p id={textId} className={styles.message}>{children}</p>
      {action || onDismiss ? (
        <div className={styles.actions}>
          {action}
          {onDismiss ? (
            <Button
              variant="quiet"
              aria-describedby={textId}
              onPress={() => {
                focusPageHeading();
                onDismiss();
              }}
            >
              Dismiss
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

interface Picked<P> {
  key: string;
  element: ReactElement<P>;
  props: P;
}

/**
 * The containers read their children's kinds, so a child must be the element itself: a Banner (or
 * Notice), or a Fragment or array of them; `null` and `false` are skipped. A wrapper component can't
 * be read before it renders, so anything else throws, as React Router does for a stray child of
 * `<Routes>`: banners are decided at route render, so the first render of that route shows it.
 */
function pick<P>(children: ReactNode, type: (props: P) => ReactElement, container: string, prefix = ''): Picked<P>[] {
  const out: Picked<P>[] = [];
  for (const child of Children.toArray(children)) {
    if (isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment) {
      out.push(...pick(child.props.children, type, container, `${prefix}${String(child.key)}/`));
    } else if (isValidElement<P>(child) && child.type === type) {
      out.push({ key: `${prefix}${String(child.key)}`, element: child, props: child.props }); // a path key: unique across Fragments
    } else {
      throw new TypeError(`${container} takes ${type.name} elements directly, or in a Fragment; render a wrapper's banner in place.`);
    }
  }
  return out;
}

/**
 * The banners under the header: `environment` first, then at most two others in 09 §3.8's order.
 * A third waits until one is dismissed *(12, proposal)*. Pass every banner that applies; the stack
 * chooses. Nothing renders when there are none.
 */
export function BannerStack({ children }: { children?: ReactNode }): ReactElement | null {
  const banners = pick(children, Banner, 'BannerStack');
  const rank = (b: Picked<BannerProps>): number => BANNER_ORDER.indexOf(b.props.kind);
  const sorted = [...banners].sort((a, b) => rank(a) - rank(b));
  const shown = [
    ...sorted.filter((b) => b.props.kind === 'environment'),
    ...sorted.filter((b) => b.props.kind !== 'environment').slice(0, BANNER_LIMIT),
  ];
  if (shown.length === 0) return null;
  return (
    <div className={styles.stack} data-component="banner-stack">
      {shown.map((b) => <Fragment key={b.key}>{b.element}</Fragment>)}
    </div>
  );
}

/** One notice in the bottom bar. Render it inside NoticeBar, which places it and picks one. */
export function Notice(props: NoticeProps): ReactElement {
  const { kind, children, action, ...data } = props;
  const look = NOTICE_LOOK[kind];
  return (
    <div {...data} className={cx(styles.banner, styles.notice)} data-component="notice" data-kind={kind} data-tone={look.tone}>
      <p className={styles.message}>
        {look.icon ? <Icon name="error" className={cx(styles.icon)} /> : null}
        <span>{children}</span>
      </p>
      {action ? <div className={styles.actions}>{action}</div> : null}
    </div>
  );
}

/**
 * The bottom notice bar (D97, 11 §11.7): a fixed overlay at --z-banner showing the most urgent
 * notice passed to it: paused, then read-only, then network. Each notice is a new element keyed by
 * its kind, so a change replaces it whole. The two live regions are always there, empty until a
 * notice arrives, so it is announced: paused as an alert (09 §10.4), the others as status. A
 * ResizeObserver writes the bar's height to `--dock-size` on the root element; AppShell pads
 * `<main>` and the root's scroll padding by it, so nothing is hidden behind the bar and nothing
 * above moves.
 */
export function NoticeBar({ children }: { children?: ReactNode }): ReactElement {
  const notices = pick(children, Notice, 'NoticeBar');
  const top = [...notices].sort((a, b) => NOTICE_ORDER.indexOf(a.props.kind) - NOTICE_ORDER.indexOf(b.props.kind))[0];
  const alert = top && NOTICE_LOOK[top.props.kind].role === 'alert' ? top : undefined;
  const status = top && !alert ? top : undefined;

  const dock = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = dock.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const root = document.documentElement;
    const write = (): void => {
      const size = el.offsetHeight;
      if (size > 0) root.style.setProperty('--dock-size', `${String(size)}px`);
      else root.style.removeProperty('--dock-size');
    };
    write();
    const observer = new ResizeObserver(write);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--dock-size');
    };
  }, []);

  return (
    // a top layer, as React Aria calls toasts: a modal Dialog leaves it audible instead of inert
    <div ref={dock} className={styles.dock} data-component="notice-bar" data-react-aria-top-layer="true">
      <div role="alert">{alert ? <Notice key={alert.props.kind} {...alert.props} /> : null}</div>
      <div role="status">{status ? <Notice key={status.props.kind} {...status.props} /> : null}</div>
    </div>
  );
}
