// Every word the signed-in frame shows that is not an outcome page's (those are routeOutcomes.ts): the notice bar,
// the person menu, the top bar's Help menu and view-as chip, and the "Try again" button. Plain words, sentence case.
// The staging banner's words are not here: they must exist only in the staging build (routing/shell.tsx).
import type { Role } from '@pms/contracts/api';
import type { SystemState } from '../apiClient.ts';

/** The "Try again" button every outcome and notice shares: it waits, with its pending name, for what it runs. */
export const TRY_AGAIN = {
  label: 'Try again',
  pending: 'Trying again…',
} as const;

/**
 * 09 §3.8 and §9.5, less the sentences only an editor can say (the last-saved time, "Your text is still here",
 * "Copy text"), which FormShell adds where it has them.
 */
export const NOTICE_TEXT = {
  paused:
    'The PMS is paused until 05:30 IST because it reached its daily usage limit. Deadlines that fall in the pause will be extended.',
  'read-only':
    'The PMS is read-only for maintenance. You can read everything you normally can; changes are paused. Your drafts are safe.',
  network: "We can't reach the PMS right now.",
} as const satisfies Record<NonNullable<SystemState['notice']>, string>;

/** The person menu's words *(proposal: the role names follow 06's and 09's)*. */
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
  /** The line under the name on the sidebar's block: Admin for an admin, Manager for anyone with reports, else the main role. */
  admin: 'Admin',
  manager: 'Manager',
  /** ... and for someone who holds no role grant and has no reports. */
  noRole: 'Team member',
  /** A sign-out the API refused (a failure the notice bar does not already say). */
  signOutFailed: "You couldn't be signed out. Try again.",
} as const;

export const SHELL = {
  tour: 'Take the tour',
  help: 'Help',
  /** The Help menu while no tour can start: nothing is hidden, the reason is said. */
  noTours: 'No guided tours are available right now.',
  /** The top bar's chip while an admin views as someone: the name, and that it is view only. */
  viewing: (name: string) => `${name} (view only)`,
} as const;
