import type { ReactElement, ReactNode } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import { SidebarItem } from '../RoleNav/SidebarItem.tsx';
import { Tooltip } from '../Tooltip/Tooltip.tsx';
import styles from './AppShell.module.css';
import { Brand, NavScroll, PendingRows } from './ShellParts.tsx';
import { PANEL_CLOSE, SIDEBAR_TOGGLE, type ShellPlacement } from './shell.ts';

export interface SidebarBodyProps {
  /** The fixed sidebar, or the narrow screen's panel (which has a close button and no collapse control). */
  placement: 'sidebar' | 'panel';
  /** While the session loads the navigation and the foot are stand-ins, in the same boxes. */
  pending: boolean;
  homeHref: string;
  nav: ReactNode;
  /** The current section: the navigation scrolls its current item into view when it changes. */
  section: string | undefined;
  tour: ReactNode;
  /** Help, asked for where it shows: a row of the foot, beside the tour. */
  help: ((placement: ShellPlacement) => ReactNode) | undefined;
  person: ((placement: ShellPlacement) => ReactNode) | undefined;
  /** The full sidebar is pinned open; otherwise it is the icon rail. */
  pinned: boolean;
  onTogglePinned: () => void;
  /** Closes the panel: the brand link and the close button. */
  onClosePanel: () => void;
}

/** What the sidebar and the panel hold: the brand, the navigation, and the foot with the tour, help, the pin control and the person. */
export function SidebarBody(props: SidebarBodyProps): ReactElement {
  const { placement, pending, homeHref, nav, section, tour, help, person, pinned, onTogglePinned, onClosePanel } = props;
  const sidebar = placement === 'sidebar';
  return (
    <div className={styles.body}>
      <div className={styles.brandRow}>
        <Brand homeHref={homeHref} onPress={sidebar ? undefined : onClosePanel} />
        {sidebar ? null : (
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
          {/* the row is held whether or not a tour can start yet (the tours are known a moment after the page), so the foot never changes height */}
          {tour === undefined ? null : <div className={styles.tourSlot}>{tour}</div>}
          {sidebar ? help?.('sidebar') : null}
          {sidebar ? (
            <SidebarItem
              label={pinned ? SIDEBAR_TOGGLE.collapse : SIDEBAR_TOGGLE.expand}
              icon={pinned ? 'collapse' : 'expand'}
              aria-expanded={pinned}
              onPress={onTogglePinned}
            />
          ) : null}
          {sidebar ? person?.('sidebar') : null}
        </div>
      )}
    </div>
  );
}
