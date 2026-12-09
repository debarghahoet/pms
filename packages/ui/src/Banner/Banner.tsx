import { Fragment, type ReactElement, type ReactNode, useId } from 'react';
import { Button } from '../Button/Button.tsx';
import styles from './Banner.module.css';
import { type Picked, pick } from './pick.ts';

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
