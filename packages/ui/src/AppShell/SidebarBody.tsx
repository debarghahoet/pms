import type { ReactElement, ReactNode } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import { Tooltip } from '../Tooltip/Tooltip.tsx';
import styles from './AppShell.module.css';
import { Brand, NavScroll, PendingRows, PinButton } from './ShellParts.tsx';
import { PANEL_CLOSE, type ShellPlacement } from './shell.ts';

export interface SidebarBodyProps {
  /** The fixed sidebar, or the narrow screen's panel (which has a close button and no collapse control). */
  placement: 'sidebar' | 'panel';
  /** While the session loads the navigation and the foot are stand-ins, in the same boxes. */
  pending: boolean;
  homeHref: string;
  nav: ReactNode;
  /** The current section: the navigation scrolls its current item into view when it changes. */
  section: string | undefined;
  person: ((placement: ShellPlacement) => ReactNode) | undefined;
  /** The full sidebar is pinned open; otherwise it is the icon rail. */
  pinned: boolean;
  onTogglePinned: () => void;
  /** Closes the panel: the brand link and the close button. */
  onClosePanel: () => void;
}

/**
 * What the sidebar and the panel hold: the brand with the pin button beside it, the navigation, and the foot with the person alone. The tour
 * and Help are entries of the person menu, so the sidebar fits 800 high with the Admin group open (ui-standards 3.7b).
 */
export function SidebarBody(props: SidebarBodyProps): ReactElement {
  const { placement, pending, homeHref, nav, section, person, pinned, onTogglePinned, onClosePanel } = props;
  const sidebar = placement === 'sidebar';
  return (
    <div className={styles.body}>
      <div className={styles.brandRow}>
        <Brand homeHref={homeHref} onPress={sidebar ? undefined : onClosePanel} />
        {sidebar ? (
          pending ? <span className={styles.pendingButton} aria-hidden="true" /> : <PinButton pinned={pinned} onPress={onTogglePinned} />
        ) : (
          <Tooltip content={PANEL_CLOSE} placement="bottom">
            <AriaButton slot="close" aria-label={PANEL_CLOSE} className={cx(styles.iconButton)}>
              <Icon name="cross" />
            </AriaButton>
          </Tooltip>
        )}
      </div>
      <NavScroll watch={section}>{pending ? <PendingRows /> : nav}</NavScroll>
      {pending ? null : (
        <div className={styles.footer}>
          {sidebar ? person?.('sidebar') : null}
        </div>
      )}
    </div>
  );
}
