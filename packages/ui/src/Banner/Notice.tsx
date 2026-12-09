import { type ReactElement, type ReactNode, useRef } from 'react';
import { useBlockSizeProperty } from '../blockSize.ts';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import type { DataAttributes } from './Banner.tsx';
import styles from './Banner.module.css';
import { pick } from './pick.ts';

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
 * `<main>` and the root's scroll padding by it plus `--dock-offset`, so nothing is hidden behind the
 * bar and nothing above moves. On a form it sits on the ActionBar, fixed at every width (AG-00's
 * decision): its bottom edge is at `--dock-offset` (rule 7).
 */
export function NoticeBar({ children }: { children?: ReactNode }): ReactElement {
  const notices = pick(children, Notice, 'NoticeBar');
  const top = [...notices].sort((a, b) => NOTICE_ORDER.indexOf(a.props.kind) - NOTICE_ORDER.indexOf(b.props.kind))[0];
  const alert = top && NOTICE_LOOK[top.props.kind].role === 'alert' ? top : undefined;
  const status = top && !alert ? top : undefined;

  const dock = useRef<HTMLDivElement>(null);
  useBlockSizeProperty('--dock-size', () => dock.current, dock);

  return (
    // a top layer, as React Aria calls toasts: a modal Dialog leaves it audible instead of inert
    <div ref={dock} className={styles.dock} data-component="notice-bar" data-react-aria-top-layer="true">
      <div role="alert">{alert ? <Notice key={alert.props.kind} {...alert.props} /> : null}</div>
      <div role="status">{status ? <Notice key={status.props.kind} {...status.props} /> : null}</div>
    </div>
  );
}
