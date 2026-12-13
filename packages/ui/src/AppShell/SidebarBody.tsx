import type { ReactElement, ReactNode, Ref } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import { Tooltip } from '../Tooltip/Tooltip.tsx';
import styles from './AppShell.module.css';
import { Brand, CloseButton, NavScroll, OpenButton, PendingRows } from './ShellParts.tsx';
import { PANEL_CLOSE, type ShellPlacement } from './shell.ts';

export interface SidebarBodyProps {
  /** The open fixed sidebar, or the narrow screen's panel (which closes through its dialog). */
  placement: 'sidebar' | 'panel';
  /** While the session loads the navigation and the foot are stand-ins, in the same boxes. */
  pending: boolean;
  homeHref: string;
  nav: ReactNode;
  /** The current section: the navigation scrolls its current item into view when it changes. */
  section: string | undefined;
  person: ((placement: ShellPlacement) => ReactNode) | undefined;
  /** Closes the open sidebar (the fixed one) or the panel: the close button; the panel also closes on the brand link. */
  onClose: () => void;
  closeRef?: Ref<HTMLButtonElement>;
}

/**
 * What the open sidebar and the narrow screen's panel hold, top to bottom: the mark and the product word with the close button at the
 * row's end, the navigation (every item with its icon and label), and the foot with the person alone. The tour and Help are entries
 * of the person menu, so the sidebar fits 800 high with the Admin group open (ui-standards 3.7b).
 */
export function SidebarBody(props: SidebarBodyProps): ReactElement {
  const { placement, pending, homeHref, nav, section, person, onClose, closeRef } = props;
  const sidebar = placement === 'sidebar';
  return (
    <div className={styles.body}>
      <div className={styles.brandRow}>
        <Brand homeHref={homeHref} onPress={sidebar ? undefined : onClose} />
        {pending ? (
          <span className={styles.pendingButton} aria-hidden="true" />
        ) : sidebar ? (
          <CloseButton onPress={onClose} buttonRef={closeRef ?? null} />
        ) : (
          <Tooltip content={PANEL_CLOSE} placement="bottom">
            <AriaButton slot="close" aria-label={PANEL_CLOSE} className={cx(styles.iconButton)}>
              <Icon name="cross" />
            </AriaButton>
          </Tooltip>
        )}
      </div>
      <NavScroll watch={section}>{pending ? <PendingRows /> : nav}</NavScroll>
      {pending ? null : <div className={styles.footer}>{person?.('sidebar')}</div>}
    </div>
  );
}

export interface PillBodyProps {
  pending: boolean;
  nav: ReactNode;
  section: string | undefined;
  person: ((placement: ShellPlacement) => ReactNode) | undefined;
  onOpen: () => void;
  openRef?: Ref<HTMLButtonElement>;
}

/**
 * What the closed sidebar's pill holds, top to bottom: the mark (the "Open sidebar" button), the navigation's icons as round
 * buttons, then a divider and the person's avatar at its foot. The icons scroll inside the pill only where the window is too short.
 */
export function PillBody({ pending, nav, section, person, onOpen, openRef }: PillBodyProps): ReactElement {
  return (
    <>
      {pending ? <span className={styles.pendingMark} aria-hidden="true" /> : <OpenButton onPress={onOpen} buttonRef={openRef ?? null} />}
      <NavScroll watch={section} pill>
        {pending ? <PendingRows pill /> : nav}
      </NavScroll>
      {pending ? null : <div className={styles.pillFoot}>{person?.('sidebar')}</div>}
    </>
  );
}
