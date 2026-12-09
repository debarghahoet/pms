// The person menu in the signed-in header (09 §3.1, W-01 "[name] v"): the name, the roles held with their end dates,
// the guided tours this person may take ("Take the tour" and the role tours, shared/tour), and "Sign out" (API-003). TODO(AG-09 CMP-14): the kit's Menu, `person` variant, replaces this stand-in. It is built
// as CMP-14 says, on React Aria's MenuTrigger and Menu in the kit's Popover, so the swap changes no behaviour.
import { AUTH_ENDPOINTS, type Role, type Session } from '@pms/contracts/api';
import { Button, Icon, Popover, cx } from '@pms/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { Fragment, type ReactNode, useState } from 'react';
import { Header, Menu, MenuItem, MenuSection, MenuTrigger } from 'react-aria-components';
import { type ApiClient, newIdempotencyKey } from '../apiClient.ts';
import { useTour } from '../shared/tour/store.ts';
import { formatDate } from '../format.ts';
import styles from './personMenu.module.css';

/** The menu's words *(proposal: the role names follow 06's and 09's)*. */
export const PERSON_MENU = {
  signOut: 'Sign out',
  signingOut: 'Signing out…',
  roles: {
    hr_admin: 'HR admin',
    hrbp: 'HRBP',
    programme_owner: 'Programme owner',
    leadership_viewer: 'Leadership viewer',
    system_admin: 'System admin',
    hr_sponsor: 'HR sponsor',
    tech_lead: 'Tech lead',
  } satisfies Record<Role, string>,
  /** A role that ends: "Programme owner until Wed 31 Mar 2027", the date its grant ends (09 §3.1). */
  until: (role: string, date: string) => `${role} until ${date}`,
} as const;

export interface PersonMenuProps {
  api: ApiClient;
  session: Session;
}

/**
 * The trigger is the person's name with a chevron, never an icon alone (CMP-14). The menu's one section is labelled
 * by its header, the name and the roles held, so a screen reader hears them with "Sign out".
 *
 * Signing out ends the session at the API first. Only then does the page go to `/signed-out`, replacing the entry,
 * and everything this visit read leaves memory: the query cache, the session's included, and the router's cached
 * matches (UX-30, AZ-51). If the API doesn't sign out, the person is still signed in and stays: a 401 is the session
 * flow's to follow, and no answer is the notice bar's to say (09 §3.10).
 */
export function PersonMenu({ api, session }: PersonMenuProps): ReactNode {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const { displayName } = session.person;
  // empty while no tour can start (an admin viewing as someone), so no entry shows then
  const tour = useTour();

  const signOut = async () => {
    setPending(true);
    try {
      await api.request(AUTH_ENDPOINTS['API-003'], { idempotencyKey: newIdempotencyKey() });
    } catch {
      setPending(false);
      return;
    }
    await router.navigate({ to: '/signed-out', replace: true });
    queryClient.clear();
    router.clearCache();
  };

  return (
    <MenuTrigger>
      {/* the tours' last step points here (shared/tour/tours.ts, PERSON_MENU_BUTTON) */}
      <Button variant="quiet" isPending={pending} pendingLabel={PERSON_MENU.signingOut} data-tour="shell.person">
        {displayName}
        <Icon name="chevron" size="sm" />
      </Button>
      <Popover placement="bottom end">
        <Menu className={cx(styles.menu)}>
          <MenuSection>
            <Header className={styles.header}>
              <span className={styles.name}>{displayName}</span>
              {session.roles.map(({ role, validTo }) => (
                <Fragment key={role}>
                  {/* a space between the lines for the section's name; the grid doesn't render it */}{' '}
                  <span className={styles.role}>
                    {validTo ? PERSON_MENU.until(PERSON_MENU.roles[role], formatDate(validTo)) : PERSON_MENU.roles[role]}
                  </span>
                </Fragment>
              ))}
            </Header>
            {tour.tours.map((choice) => (
              <MenuItem key={choice.id} id={`tour-${choice.id}`} className={cx(styles.item)} onAction={() => tour.start(choice.id)}>
                {choice.label}
              </MenuItem>
            ))}
            <MenuItem id="sign-out" className={cx(styles.item)} onAction={() => void signOut()}>
              {PERSON_MENU.signOut}
            </MenuItem>
          </MenuSection>
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}
