// The pieces the signed-in shell puts in its frame that need the app: the sidebar's "Take the tour" row, the top bar's Help
// menu and its view-as chip. They are here, not in the kit, because they read the tours (shared/tour) and the session.
import { Icon, Popover, SidebarItem, StatusChip, Tooltip, cx, useShell } from '@pms/ui';
import type { ReactNode } from 'react';
import { Button, Menu, MenuItem, MenuTrigger } from 'react-aria-components';
import { useTour } from '../shared/tour/store.ts';
import menu from './personMenu.module.css';
import styles from './shellParts.module.css';

export const SHELL = {
  tour: 'Take the tour',
  help: 'Help',
  /** The Help menu while no tour can start: nothing is hidden, the reason is said. */
  noTours: 'No guided tours are available right now.',
  /** The top bar's chip while an admin views as someone: the name, and that it is view only. */
  viewing: (name: string) => `${name} (view only)`,
} as const;

/**
 * The sidebar's "Take the tour": the first tour (everyone's) now. It shows only while a tour can start (it is empty with
 * no host and while an admin views as someone), and sits at the foot, so it arriving moves nothing above it.
 */
export function TourItem(): ReactNode {
  const tour = useTour();
  const shell = useShell();
  if (tour.tours.length === 0) return null;
  // in the narrow screen's panel the panel closes first, so the tour has the page
  return (
    <SidebarItem
      label={SHELL.tour}
      icon="play"
      onPress={() => {
        shell.close();
        tour.start();
      }}
      data-tour="shell.tour"
    />
  );
}

/**
 * Help, at the top bar's end: the guided tours this person may take. A menu, so the choice is one press away and the
 * tour's start is a visible action; with no tour to take it says so. Hidden on a phone, where the bar holds the menu, the
 * section and the avatar; the tours are in the person menu there.
 */
export function HelpMenu(): ReactNode {
  const tour = useTour();
  return (
    <span className={styles.help}>
      <MenuTrigger>
        <Tooltip content={SHELL.help} placement="bottom">
          <Button className={cx(styles.helpButton)} aria-label={SHELL.help} data-tour="shell.help">
            <Icon name="help" />
          </Button>
        </Tooltip>
        <Popover placement="bottom end">
          <Menu className={cx(menu.menu)} aria-label={SHELL.help}>
            {tour.tours.length === 0 ? (
              <MenuItem id="none" isDisabled className={cx(menu.item)}>
                {SHELL.noTours}
              </MenuItem>
            ) : (
              tour.tours.map((choice) => (
                <MenuItem key={choice.id} id={choice.id} className={cx(menu.item)} onAction={() => tour.start(choice.id)}>
                  {choice.label}
                </MenuItem>
              ))
            )}
          </Menu>
        </Popover>
      </MenuTrigger>
    </span>
  );
}

/** The top bar's mark that the whole app is another person's, view only; the banner under it says who, and offers Exit. Hidden on a phone, where the banner is the state. */
export function ViewingChip({ name }: { name: string }): ReactNode {
  return (
    <span className={styles.viewing} data-view-as-chip="">
      <StatusChip tone="warning" icon="eye">
        {SHELL.viewing(name)}
      </StatusChip>
    </span>
  );
}
