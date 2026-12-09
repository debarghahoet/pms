// RoleNav's items for a session (12 CMP-65). Which items show is the server's call, through the session's
// capabilities (LL-28); their order, labels and places are fixed here, the same for every team (UX-24): the
// workspace's seven for everyone, Insights for managers and admins, then Tasks for someone with check-in work.
import { type Capability, type NavItem, navItemsFor } from '@pms/contracts/api';
import type { RoleNavItem, RoleNavProps } from '@pms/ui';

/** The items' labels. */
export const NAV_LABELS: Readonly<Record<NavItem, string>> = {
  home: 'Home',
  goals: 'Goals',
  targets: 'Targets',
  one_on_ones: '1:1s',
  feedback: 'Feedback',
  reviews: 'Reviews',
  insights: 'Insights',
  people: 'People',
  tasks: 'Tasks',
};

/** Each item's place: its area's first path segment. The site root goes to Home. */
export const NAV_HREFS: Readonly<Record<NavItem, `/${string}`>> = {
  home: '/home',
  goals: '/goals',
  targets: '/targets',
  one_on_ones: '/one-on-ones',
  feedback: '/feedback',
  reviews: '/reviews',
  insights: '/insights',
  people: '/people',
  tasks: '/tasks',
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
