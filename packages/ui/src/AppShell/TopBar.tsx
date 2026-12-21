import type { ReactElement, ReactNode, Ref } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import { Tooltip } from '../Tooltip/Tooltip.tsx';
import styles from './AppShell.module.css';
import { Brand } from './ShellParts.tsx';
import { NAV_MENU, type ShellPlacement } from './shell.ts';

export interface TopBarProps {
  /** The `<header>`: the shell measures it into `--header-size`. */
  ref: Ref<HTMLElement>;
  /** minimal: the brand alone. pending: the frame's shape with nothing in it. signed-in: everything. */
  variant: 'minimal' | 'pending' | 'signed-in';
  /** At least 1024 px: the sidebar is fixed, so the bar has no Menu button and the person is in the sidebar. */
  wide: boolean;
  /** The narrow screen's panel is open. */
  menuOpen: boolean;
  onOpenMenu: () => void;
  homeHref: string;
  section: string | undefined;
  search: ReactNode;
  status: ReactNode;
  /** The product's own controls, after the state chip and Help and before the person. */
  actions: ReactNode;
  help: ReactNode;
  person: ((placement: ShellPlacement) => ReactNode) | undefined;
}

/**
 * The slim sticky bar above the page. On a narrow screen: Menu, the section's name, search, and the state chip, Help and person at the
 * end. On a wide one it is drawn only when it has a state chip or search to hold (the shell leaves it out otherwise): Help is in the sidebar.
 */
export function TopBar({ ref, variant, wide, menuOpen, onOpenMenu, homeHref, section, search, status, actions, help, person }: TopBarProps): ReactElement {
  const framed = variant !== 'minimal';
  return (
    <header ref={ref} className={styles.topbar}>
      <div className={styles.bar}>
        {!framed ? <Brand homeHref={homeHref} /> : null}
        {framed && !wide ? (
          variant === 'pending' ? (
            <span className={styles.pendingButton} aria-hidden="true" />
          ) : (
            <Tooltip content={NAV_MENU.button} placement="bottom">
              <AriaButton
                className={cx(styles.iconButton)}
                aria-label={NAV_MENU.button}
                aria-haspopup="dialog"
                aria-expanded={menuOpen}
                data-tour="shell.menu"
                onPress={onOpenMenu}
              >
                <Icon name="menu" />
              </AriaButton>
            </Tooltip>
          )
        ) : null}
        {framed && !wide ? <p className={styles.section}>{section}</p> : null}
        {search}
        {help || status || actions || person ? (
          <div className={styles.end}>
            {status}
            {help}
            {actions}
            {!wide ? person?.('bar') : null}
          </div>
        ) : null}
      </div>
    </header>
  );
}
