// The pieces the signed-in shell puts in its frame that need the app: the sidebar's "Take the tour" row, the top bar's Help
// menu and its view-as chip. They are here, not in the kit, because they read the tours (shared/tour) and the session.
import { Icon, Popover, SidebarItem, StatusChip, Tooltip, cx, useShell } from '@pms/ui';
import type { ReactNode } from 'react';
import { Button, Menu, MenuItem, MenuTrigger } from 'react-aria-components';
import { useTour } from '../shared/tour/store.ts';
import { SHELL } from './copy.ts';
import list from './menuList.module.css';
import styles from './shellParts.module.css';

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
export function HelpMenu({ placement = 'bar' }: { placement?: 'sidebar' | 'bar' } = {}): ReactNode {
  const tour = useTour();
  const menu = (
    <Menu className={cx(list.menu)} aria-label={SHELL.help}>
      {tour.tours.length === 0 ? (
        <MenuItem id="none" isDisabled className={cx(list.item)}>
          {SHELL.noTours}
        </MenuItem>
      ) : (
        tour.tours.map((choice) => (
          <MenuItem key={choice.id} id={choice.id} className={cx(list.item)} onAction={() => tour.start(choice.id)}>
            {choice.label}
          </MenuItem>
        ))
      )}
    </Menu>
  );
  // in the sidebar's foot it is a row like the tour's, beside it: an icon and "Help", or the icon alone in the rail
  if (placement === 'sidebar') {
    return (
      <MenuTrigger>
        <SidebarItem label={SHELL.help} icon="help" data-tour="shell.help" />
        <Popover placement="top start">{menu}</Popover>
      </MenuTrigger>
    );
  }
  return (
    <span className={styles.help}>
      <MenuTrigger>
        <Tooltip content={SHELL.help} placement="bottom">
          <Button className={cx(styles.helpButton)} aria-label={SHELL.help} data-tour="shell.help">
            <Icon name="help" />
          </Button>
        </Tooltip>
        <Popover placement="bottom end">{menu}</Popover>
      </MenuTrigger>
    </span>
  );
}

/** The top bar's mark that the whole app is another person's, view only; the banner under it says who, and offers Exit. Hidden on a phone, where the banner is the state. */
export function ViewingChip({ name }: { name: string }): ReactNode {
  return (
    <span className={styles.viewing} data-view-as-chip="">
      <StatusChip>
        {SHELL.viewing(name)}
      </StatusChip>
    </span>
  );
}
