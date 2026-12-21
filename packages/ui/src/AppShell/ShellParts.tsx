import { type ReactElement, type ReactNode, type Ref, useLayoutEffect, useRef } from 'react';
import { Button as AriaButton, DialogTrigger, Link } from 'react-aria-components';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import { ScrollArea } from '../ScrollArea/ScrollArea.tsx';
import { Tooltip } from '../Tooltip/Tooltip.tsx';
import { BellGlyph, BellPanel } from './BellPanel.tsx';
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

export interface ShellBellProps {
  /** The accessible name, which carries the count ("Notifications, 3 unread"): the dot is not read. */
  label: string;
  /** The tooltip: the control's short name. */
  tooltip: string;
  /** Something is unread: the dot is drawn. False for none and while the count is not known. */
  unread: boolean;
  /** The panel's name. */
  panelLabel: string;
  /** The panel's content (ui-standards 3.8a); `close` closes it. */
  children: (close: () => void) => ReactNode;
}

/**
 * The phone's bell (ui-standards 3.9): an icon button at the top bar's end, as big as the other icon buttons (44 below 600 px), with the unread dot over
 * the icon's top corner. A press opens the notifications popover down from the bar (BellPanel), as wide as the bar; Esc or a press outside closes it and
 * focus returns here. Nothing opens or changes on hover beyond the control's one-step darker fill. From 1024 px the bell is the sidebar's item
 * (RoleNav's NavBellItem) and there is no bar for it.
 */
export function ShellBell({ label, tooltip, unread, panelLabel, children }: ShellBellProps): ReactElement {
  const button = useRef<HTMLButtonElement>(null);
  const bar = useRef<HTMLElement | null>(null);
  return (
    <DialogTrigger
      onOpenChange={(open) => {
        if (!open) return;
        // the panel hangs from the bar the bell is in: its width and start are the bar's
        bar.current = button.current?.closest('header') ?? null;
        // a press does not focus a button in every browser (Safari's): focus is on the bell as the panel opens, so it is the bell focus returns to
        button.current?.focus({ preventScroll: true });
      }}
    >
      <Tooltip content={tooltip} placement="bottom">
        <AriaButton ref={button} className={cx(styles.iconButton, styles.bell)} aria-label={label} aria-haspopup="dialog" data-component="shell-bell">
          <BellGlyph unread={unread} />
        </AriaButton>
      </Tooltip>
      <BellPanel placement="bar" label={panelLabel} bell={button} bar={bar}>
        {children}
      </BellPanel>
    </DialogTrigger>
  );
}

/** The bell's stand-in while the session loads: the bell's box, with nothing in it. Hidden from assistive technology. */
export function ShellBellStandIn(): ReactElement {
  return <span className={styles.pendingButton} aria-hidden="true" data-component="shell-bell-standin" />;
}
