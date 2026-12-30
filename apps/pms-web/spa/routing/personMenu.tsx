// The person menu in the signed-in header (09 §3.1, W-01 "[name] v"): the name, the roles held with their end dates,
// a Help section with the guided tours this person may take ("Take the tour" and the role tours, shared/tour), and "Sign out" (API-003).
// TODO(AG-09 CMP-14): the kit's Menu, `person` variant, replaces this stand-in. It is built as CMP-14 says, on React
// Aria's MenuTrigger and Menu in the kit's Popover, so the swap changes no behaviour.
import type { Session } from '@pms/contracts/api';
import { Avatar, Icon, Popover, Tooltip, cx, useShell } from '@pms/ui';
import { Fragment, type ReactNode } from 'react';
import { Button, Header, Menu, MenuItem, MenuSection, MenuTrigger, Separator } from 'react-aria-components';
import type { ApiClient } from '../apiClient.ts';
import { useTour } from '../shared/tour/store.ts';
import { formatDate } from '../format.ts';
import { PERSON_MENU, SHELL } from './copy.ts';
import list from './menuList.module.css';
import styles from './personMenu.module.css';
import { useSignOut } from './useSignOut.ts';

// areas/sign-in's test still reads the words from here; they live in ./copy.ts
export { PERSON_MENU };

export interface PersonMenuProps {
  api: ApiClient;
  session: Session;
  /**
   * Where it is drawn. `sidebar` (the default): a block at the foot of the sidebar, an avatar, the name and the main
   * role; in the closed pill it is the avatar alone, in a 40 round button at the pill's foot. `bar`: the avatar alone at the top bar's end, below 1024 px.
   * The shell puts one of them in the page, never both.
   */
  placement?: 'sidebar' | 'bar';
  /**
   * The trigger alone, drawn in its box and inert, for the first paint before the session has answered: the sidebar's foot and the bar's
   * avatar are as big as they will be, so the shell never changes size when the person's name arrives.
   */
  placeholder?: boolean;
}

/**
 * The trigger is the person's name with a chevron, never an icon alone (CMP-14). The menu's one section is labelled
 * by its header, the name and the roles held, so a screen reader hears them with "Sign out". Signing out is
 * `useSignOut`'s.
 */
export function PersonMenu({ api, session, placement = 'sidebar', placeholder = false }: PersonMenuProps): ReactNode {
  const shell = useShell();
  const { pending, signOut } = useSignOut(api);
  const { displayName } = session.person;
  // empty while no tour can start (an admin viewing as someone), so no entry shows then
  const tours = useTour();

  const main = session.roles[0];
  // what the person is to the workspace first: an admin, or a manager (anyone with reports); a role grant, then, names the rest
  const roleLine = session.capabilities.includes('workspace.admin')
    ? PERSON_MENU.admin
    : session.capabilities.includes('workspace.manager')
      ? PERSON_MENU.manager
      : main
        ? PERSON_MENU.roles[main.role]
        : PERSON_MENU.noRole;
  const collapsed = placement === 'sidebar' && shell.collapsed;
  // the tours' landmark is on the one copy that is in the page for good: not the copy that is leaving as the sidebar opens or closes, and not the
  // narrow panel's, whose page the top bar's avatar (marked) is in
  const tour = shell.exiting || shell.panel ? undefined : 'shell.person';
  // the avatar alone, in the pill or in the top bar, has no visible words: its name is a tooltip as well as its label
  const nameless = placement === 'bar' || collapsed;
  // The button has no aria-label of its own: a label that differs from what the button shows (the initials, then the name) fails WCAG 2.5.3
  // (axe's label-content-name-mismatch). With the words showing, the name is read from them, the full name then the role, and the avatar is
  // decoration. Alone (the pill, the top bar) its visible text is the initials, so the avatar is the image that names the button: it carries
  // the full name for a screen reader and the button's name is read from it, with no label to disagree with the initials.
  const trigger =
    placement === 'bar' ? (
      <Button className={cx(styles.avatarButton)} isPending={pending} data-tour={tour}>
        <Avatar name={displayName} label={displayName} />
      </Button>
    ) : (
      <Button className={cx(styles.block)} isPending={pending} data-collapsed={collapsed ? 'true' : 'false'} data-tour={tour}>
        <Avatar name={displayName} {...(collapsed ? { label: displayName } : {})} />
        {collapsed ? null : (
          <>
            <span className={styles.blockText}>
              <span className={styles.blockName}>{displayName}</span>{' '}
              <span className={styles.blockRole}>{roleLine}</span>
            </span>
            <span className={styles.blockChevron}>
              <Icon name="chevron" size="sm" direction="up" />
            </span>
          </>
        )}
      </Button>
    );

  if (placeholder) {
    return (
      <div style={{ display: 'contents' }} inert aria-hidden="true">
        {trigger}
      </div>
    );
  }

  return (
    <MenuTrigger>
      {/* the tours' last step points here (shared/tour/tours.ts, PERSON_MENU_BUTTON) */}
      {/* always inside its tooltip, which is off while the name shows */}
      <Tooltip content={displayName} placement={placement === 'bar' ? 'bottom' : 'end'} disabled={!nameless}>
        {trigger}
      </Tooltip>
      {/* from the pill's foot the menu opens beside it, over the page; from the open sidebar's foot, above the block; from the bar, below it */}
      <Popover placement={placement === 'bar' ? 'bottom end' : collapsed ? 'end bottom' : 'top start'} {...(collapsed ? { offset: 12 } : {})}>
        <Menu className={cx(list.menu)}>
          <MenuSection>
            <Header className={styles.header}>
              <span className={styles.name}>{displayName}</span>
              {session.person.pmsEmployeeId === undefined ? null : (
                <>
                  {' '}
                  <span className={styles.role}>{PERSON_MENU.employeeId(session.person.pmsEmployeeId)}</span>
                </>
              )}
              {session.roles.map(({ role, validTo }) => (
                <Fragment key={role}>
                  {/* a space between the lines for the section's name; the grid doesn't render it */}{' '}
                  <span className={styles.role}>
                    {validTo ? PERSON_MENU.until(PERSON_MENU.roles[role], formatDate(validTo)) : PERSON_MENU.roles[role]}
                  </span>
                </Fragment>
              ))}
            </Header>
          </MenuSection>
          {/* Help: the guided tours this person may take; none while no tour can start (an admin viewing as someone) */}
          {tours.tours.length === 0 ? null : (
            <MenuSection aria-label={SHELL.help}>
              <Header className={cx(styles.sectionLabel)}>{SHELL.help}</Header>
              {tours.tours.map((choice) => (
                <MenuItem key={choice.id} id={`tour-${choice.id}`} className={cx(list.item)} onAction={() => tours.start(choice.id)}>
                  {choice.label}
                </MenuItem>
              ))}
            </MenuSection>
          )}
          <Separator className={cx(styles.gap)} />
          <MenuSection aria-label={PERSON_MENU.signOut}>
            <MenuItem id="sign-out" className={cx(list.item)} onAction={() => void signOut()}>
              {PERSON_MENU.signOut}
            </MenuItem>
          </MenuSection>
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}
