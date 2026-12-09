// The sidebar's items for a session (12 CMP-65). Which items show is the server's call, through the session's
// capabilities (LL-28); their groups, order, labels, icons and places are fixed here, the same for every team (UX-24):
// Performance (the workspace's six, then Tasks for someone with check-in work), Insights (Insights for managers and
// admins, Calibration for admins), and for admins an Admin group of People, Departments, Review cycles and the Grade scale,
// which are tabs of the areas, linked directly so they are not hidden behind a menu. Someone who is not an admin keeps
// People, which the session gives everyone, in a small Organisation group of its own.
import { type Capability, type NavItem, navItemsFor } from '@pms/contracts/api';
import type { IconName, RoleNavGroup, RoleNavItem, RoleNavProps } from '@pms/ui';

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

/** Each item's drawing, from the kit's icons. */
export const NAV_ICONS: Readonly<Record<NavItem, IconName>> = {
  home: 'home',
  goals: 'goal',
  targets: 'target',
  one_on_ones: 'calendar',
  feedback: 'message',
  reviews: 'clipboard',
  insights: 'insights',
  people: 'users',
  tasks: 'tasks',
};

export type NavGroupId = 'performance' | 'insights' | 'organisation' | 'admin';

/** The groups, in order, with their small headings. */
export const NAV_GROUPS: Readonly<Record<NavGroupId, string>> = {
  performance: 'Performance',
  insights: 'Insights',
  organisation: 'Organisation',
  admin: 'Admin',
};
const GROUP_ORDER: readonly NavGroupId[] = ['performance', 'insights', 'organisation', 'admin'];

/** An item and the group it sits in. */
export interface NavEntry extends RoleNavItem {
  group: NavGroupId;
}

/**
 * Links that are not an area of their own: a tab of one, for the admin. The routes exist (reviews and people
 * keep their views in the query string), and the capability is the one that gates them.
 * They are local to the navigation: the contract's items stay the nine areas the router prefetches.
 */
const ADMIN_LINKS: readonly (NavEntry & { capability: Capability })[] = [
  { id: 'calibration', label: 'Calibration', href: '/reviews?tab=calibration', icon: 'grid', group: 'insights', capability: 'workspace.admin' },
  { id: 'departments', label: 'Departments', href: '/people?view=departments', icon: 'building', group: 'admin', capability: 'workspace.admin' },
  { id: 'review_cycles', label: 'Review cycles', href: '/reviews?tab=cycles', icon: 'cycle', group: 'admin', capability: 'workspace.admin' },
  { id: 'grade_scale', label: 'Grade scale', href: '/reviews?tab=grades', icon: 'chart', group: 'admin', capability: 'workspace.admin' },
];

function groupOf(id: NavItem, admin: boolean): NavGroupId {
  if (id === 'insights') return 'insights';
  if (id === 'people') return admin ? 'admin' : 'organisation';
  return 'performance';
}

/** The items a person sees, in the order the sidebar shows them: by group, and within a group the area items first. */
export function navFor(capabilities: readonly Capability[]): NavEntry[] {
  const admin = capabilities.includes('workspace.admin');
  const areas: NavEntry[] = navItemsFor(capabilities).map((id) => ({
    id,
    label: NAV_LABELS[id],
    href: NAV_HREFS[id],
    icon: NAV_ICONS[id],
    group: groupOf(id, admin),
  }));
  const links: NavEntry[] = ADMIN_LINKS.filter((link) => capabilities.includes(link.capability)).map((link) => ({
    id: link.id,
    label: link.label,
    href: link.href,
    icon: link.icon,
    group: link.group,
  }));
  const all = [...areas, ...links];
  return GROUP_ORDER.flatMap((group) => all.filter((entry) => entry.group === group));
}

/** The sidebar's groups for a session: only those with an item. */
export function navGroupsFor(capabilities: readonly Capability[]): RoleNavGroup[] {
  const entries = navFor(capabilities);
  return GROUP_ORDER.map((group) => ({ id: group, label: NAV_GROUPS[group], items: entries.filter((entry) => entry.group === group) })).filter(
    (group) => group.items.length > 0,
  );
}

const pathOf = (href: string): string => href.split('?')[0] ?? href;
const queryOf = (href: string): URLSearchParams => new URLSearchParams(href.split('?')[1] ?? '');
const trimmed = (path: string): string => (path.length > 1 ? path.replace(/\/+$/, '') : path);

/**
 * The item whose section holds `pathname`, as the page itself or another page of it. Several items may share an area
 * (Reviews, Calibration and Review cycles are all `/reviews`): an item with a query in its link is the page only while
 * the address carries it, and the area's own item holds every other page. Exactly one item is current.
 */
export function currentNavItem(items: readonly RoleNavItem[], pathname: string, search = ''): RoleNavProps['current'] {
  const section = pathname.split('/')[1];
  const here = trimmed(pathname);
  const params = new URLSearchParams(search);
  const candidates = items
    .filter((item) => pathOf(item.href).split('/')[1] === section)
    .map((item) => ({ item, path: trimmed(pathOf(item.href)), query: queryOf(item.href) }));
  const exact = candidates
    .filter((c) => c.path === here && [...c.query].every(([key, value]) => params.get(key) === value))
    .sort((a, b) => [...b.query].length - [...a.query].length)[0];
  if (exact) return { id: exact.item.id, at: 'page' };
  // another page of the section: the area's own item (no query, the shortest path)
  const own = candidates.filter((c) => [...c.query].length === 0).sort((a, b) => a.path.length - b.path.length)[0] ?? candidates[0];
  return own ? { id: own.item.id, at: 'section' } : undefined;
}
