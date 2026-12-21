import { type ReactElement, type ReactNode, type Ref, useLayoutEffect, useRef } from 'react';
import { Button as AriaButton, Link } from 'react-aria-components';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import { ScrollArea } from '../ScrollArea/ScrollArea.tsx';
import { Tooltip } from '../Tooltip/Tooltip.tsx';
import styles from './AppShell.module.css';
import { MARK_TEXT, SIDEBAR_BUTTON } from './shell.ts';

/** The brand's second word, beside the "PMS" mark in the open sidebar. */
const BRAND_NAME = 'Performance';

/**
 * The brand in the open sidebar and the narrow screen's panel: the round "PMS" mark and the product's word. The link's name is "PMS"
 * alone; the word is decoration. (In the closed pill the mark is the "Open sidebar" button, not a link: OpenButton.)
 */
export function Brand({ homeHref, onPress }: { homeHref: string; onPress?: (() => void) | undefined }): ReactElement {
  return (
    <Link href={homeHref} className={cx(styles.brand)} {...(onPress ? { onPress } : {})}>
      <span className={styles.mark}>{MARK_TEXT}</span>
      <span className={styles.brandName} aria-hidden="true">
        {BRAND_NAME}
      </span>
    </Link>
  );
}

/**
 * The closed sidebar's mark, which is also its way open (ui-standards 3.7e): a 40 round button that shows the "PMS" mark, and while the
 * pointer or keyboard focus is on it cross-fades (opacity) into the "panel open" icon, which is its look then. It is named
 * "Open sidebar", in its tooltip too. It opens on a press, never on hover.
 */
export function OpenButton({ onPress, buttonRef }: { onPress: () => void; buttonRef: Ref<HTMLButtonElement> }): ReactElement {
  return (
    <Tooltip content={SIDEBAR_BUTTON.open} placement="end">
      <AriaButton ref={buttonRef} className={cx(styles.openButton)} aria-label={SIDEBAR_BUTTON.openName} aria-expanded={false} onPress={onPress}>
        <span className={cx(styles.mark, styles.openMark)} aria-hidden="true">
          {MARK_TEXT}
        </span>
        <span className={styles.openIcon} aria-hidden="true">
          <Icon name="sidebar" />
        </span>
      </AriaButton>
    </Tooltip>
  );
}

/** The open sidebar's close button, at the end of the mark's row: an icon button named "Close sidebar". */
export function CloseButton({ onPress, buttonRef }: { onPress: () => void; buttonRef: Ref<HTMLButtonElement> }): ReactElement {
  return (
    <Tooltip content={SIDEBAR_BUTTON.close} placement="bottom">
      <AriaButton ref={buttonRef} className={cx(styles.iconButton)} aria-label={SIDEBAR_BUTTON.close} aria-expanded onPress={onPress}>
        <Icon name="sidebar" />
      </AriaButton>
    </Tooltip>
  );
}

/** Stand-ins for the sidebar's rows while the session loads: the same rows in the same places the real ones take. */
export function PendingRows({ pill = false }: { pill?: boolean }): ReactElement {
  return (
    <div className={styles.pendingRows} data-pill={pill ? 'true' : 'false'} aria-hidden="true">
      {[0, 1, 2, 3, 4, 5, 6, 7].map((row) => (
        <span key={row} className={styles.pendingRow} />
      ))}
    </div>
  );
}

/**
 * The navigation's scroll area: when the window is too short for every item, the current item is brought into view as the page changes.
 * In the pill it is as tall as its icons and shrinks only when the window is too short (the pill then stops 12 above the bottom edge).
 */
export function NavScroll({ watch, pill = false, children }: { watch: unknown; pill?: boolean; children: ReactNode }): ReactElement {
  const area = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    area.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }, [watch]);
  return (
    <div ref={area} className={styles.scroll} data-pill={pill ? 'true' : 'false'}>
      <ScrollArea aria-label="Main menu">{children}</ScrollArea>
    </div>
  );
}

/** The most the bell's badge counts to: above it the badge reads "9+" (ui-standards 3.9). */
export const BELL_BADGE_MAX = 9;

export interface ShellBellProps {
  /** Where it opens: the page of notifications. */
  href: string;
  /** The accessible name, which carries the count ("Notifications, 3 unread"): the badge's digits are not read twice. */
  label: string;
  /** The tooltip: the control's short name. */
  tooltip: string;
  /** How many are unread; null while it is not known (no badge), 0 for none (no badge). */
  count: number | null;
}

/**
 * The top bar's bell (ui-standards 3.9): an icon link at the bar's end, as big as the other icon buttons (36, 44 below 600 px), with a count badge
 * over its top corner. The badge is out of flow in a box of one size (20 by 16), so a count that comes, goes or reads "9+" moves nothing and
 * changes no size. It opens the notifications page on a press; nothing opens or changes on hover beyond the control's one-step darker fill.
 */
export function ShellBell({ href, label, tooltip, count }: ShellBellProps): ReactElement {
  const shown = count !== null && count > 0;
  return (
    <Tooltip content={tooltip} placement="bottom">
      <Link href={href} className={cx(styles.iconButton, styles.bell)} aria-label={label} data-component="shell-bell">
        <Icon name="bell" />
        {shown ? (
          <span className={styles.bellBadge} aria-hidden="true" data-component="shell-bell-badge">
            {count > BELL_BADGE_MAX ? `${BELL_BADGE_MAX}+` : count}
          </span>
        ) : null}
      </Link>
    </Tooltip>
  );
}

/** The bell's stand-in while the session loads: the bell's box, with nothing in it. Hidden from assistive technology. */
export function ShellBellStandIn(): ReactElement {
  return <span className={styles.pendingButton} aria-hidden="true" data-component="shell-bell-standin" />;
}
