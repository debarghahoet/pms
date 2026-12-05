// RoleNav's items for a session (09 §3.1, 12 CMP-65). Which items show is the server's call, through the session's
// capabilities (LL-28); their order, labels and places are fixed here, the same for every team (UX-24).
import { type Capability, type NavItem, navItemsFor } from '@pms/contracts/api';
import type { RoleNavItem, RoleNavProps } from '@pms/ui';

/** 09 §3.1's labels. */
export const NAV_LABELS: Readonly<Record<NavItem, string>> = {
  tasks: 'Tasks',
  me: 'Me',
  team: 'Team',
  ratings: 'Ratings',
  oversight: 'Oversight',
  programme: 'Programme',
  admin: 'Admin',
};

/**
 * Each item's place: its section's first path segment (09 §3.2). Tasks and Me are routes today; each other item
 * shows "Page not found" until its area lands, and its lane may point it at the section's first screen then.
 */
export const NAV_HREFS: Readonly<Record<NavItem, `/${string}`>> = {
  tasks: '/tasks',
  me: '/me',
  team: '/team',
  ratings: '/ratings',
  oversight: '/oversight',
  programme: '/programme',
  admin: '/admin',
};

/** The items a person sees, in the fixed order. */
export function navFor(capabilities: readonly Capability[]): RoleNavItem[] {
  return navItemsFor(capabilities).map((id) => ({ id, label: NAV_LABELS[id], href: NAV_HREFS[id] }));
}

/** The item whose section holds `pathname`: by first path segment, as the page itself or another page of it. */
export function currentNavItem(items: readonly RoleNavItem[], pathname: string): RoleNavProps['current'] {
  const section = pathname.split('/')[1];
  const item = items.find((i) => i.href.split('/')[1] === section);
  if (!item) return undefined;
  return { id: item.id, at: pathname === item.href || pathname === `${item.href}/` ? 'page' : 'section' };
}
