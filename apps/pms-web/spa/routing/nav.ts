// The sidebar's items for a session (12 CMP-65). Which items show is the server's call, through the session's
// capabilities (LL-28); their groups, order, labels, icons and places are fixed here, the same for every team (UX-24):
// Performance (the workspace's six, My team after Home for a manager, then Tasks for someone with check-in work), Insights (for managers and admins), and
// Organisation: People, which the session gives everyone, and for an admin one "Admin" item in its place, which holds
// People, Departments, Review cycles, Calibration and the Grade scale (tabs of the areas, each still a link of its own).
// That keeps an admin's main menu at 8 items (docs/design/dashboard-ux-analysis.md, rule 13).
import { type Capability, type NavItem, navItemsFor } from '@pms/contracts/api';
import type { IconName, RoleNavGroup, RoleNavItem, RoleNavMenu, RoleNavProps } from '@pms/ui';
import { PRODUCT, type Product } from './product.ts';

/** The items' labels. */
export const NAV_LABELS: Readonly<Record<NavItem, string>> = {
  home: 'Home',
  my_team: 'My team',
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
  my_team: '/team',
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
  my_team: 'user',
  goals: 'goal',
  targets: 'target',
  one_on_ones: 'calendar',
  feedback: 'message',
  reviews: 'clipboard',
  insights: 'insights',
  people: 'users',
  tasks: 'tasks',
};

export type NavGroupId = 'performance' | 'insights' | 'organisation';

/** The groups, in order, with their small headings. */
export const NAV_GROUPS: Readonly<Record<NavGroupId, string>> = {
  performance: 'Performance',
  insights: 'Insights',
  organisation: 'Organisation',
};
const GROUP_ORDER: readonly NavGroupId[] = ['performance', 'insights', 'organisation'];

/** The one menu item: the admin's screens, under one "Admin" in the main menu. */
export const ADMIN_MENU = { id: 'admin', label: 'Admin', icon: 'settings', tour: 'shell.admin' } as const satisfies Pick<RoleNavMenu, 'id' | 'label' | 'icon' | 'tour'>;

/** An item and the group it sits in; `menu` names the menu it is a link of, when it is not in the main menu itself. */
export interface NavEntry extends RoleNavItem {
  group: NavGroupId;
  menu?: typeof ADMIN_MENU.id;
}

/**
 * Links that are not an area of their own: a tab of one, for the admin. The routes exist (reviews and people
 * keep their views in the query string), and the capability is the one that gates them.
 * They are local to the navigation: the contract's items stay the nine areas the router prefetches.
 */
const ADMIN_LINKS: readonly (NavEntry & { capability: Capability })[] = [
  { id: 'departments', label: 'Departments', href: '/people?view=departments', icon: 'building', group: 'organisation', menu: 'admin', capability: 'workspace.admin' },
  { id: 'review_cycles', label: 'Review cycles', href: '/reviews?tab=cycles', icon: 'cycle', group: 'organisation', menu: 'admin', capability: 'workspace.admin' },
  { id: 'calibration', label: 'Calibration', href: '/reviews?tab=calibration', icon: 'grid', group: 'organisation', menu: 'admin', capability: 'workspace.admin' },
  { id: 'grade_scale', label: 'Grade scale', href: '/reviews?tab=grades', icon: 'chart', group: 'organisation', menu: 'admin', capability: 'workspace.admin' },
];

function groupOf(id: NavItem): NavGroupId {
  if (id === 'insights') return 'insights';
  if (id === 'people') return 'organisation';
  return 'performance';
}

/**
 * The pilot's navigation (pilot branch): a list of its own, since the contracts' NAV_ITEMS are pinned for the full product.
 * My KPIs for everyone, My team for holders of `workspace.manager`, Self feedback and Notifications for everyone, then People for everyone
 * (not under Admin: its Admin menu holds Departments alone, for admins). The ids are the pilot areas' ids (router.tsx).
 */
export const PILOT_NAV: readonly NavEntry[] = [
  { id: 'my_kpis', label: 'My KPIs', href: '/kpis', icon: 'target', group: 'performance' },
  { id: 'my_team', label: 'My team', href: '/team', icon: 'user', group: 'performance' },
  { id: 'self_feedback', label: 'Self feedback', href: '/self-feedback', icon: 'message', group: 'performance' },
  { id: 'notifications', label: 'Notifications', href: '/notifications', icon: 'bell', group: 'performance' },
  { id: 'people', label: 'People', href: '/people', icon: 'users', group: 'organisation' },
  { id: 'departments', label: 'Departments', href: '/people?view=departments', icon: 'building', group: 'organisation', menu: 'admin' },
];

/** What the pilot's items that not everyone sees need; an item not named here is everyone's. */
const PILOT_NEEDS: Readonly<Record<string, Capability>> = { my_team: 'workspace.manager', departments: 'workspace.admin' };

const pilotItems = (capabilities: readonly Capability[]): NavEntry[] =>
  PILOT_NAV.filter((entry) => {
    const needs = PILOT_NEEDS[entry.id];
    return needs === undefined || capabilities.includes(needs);
  });

/** The pilot's ids, for the prefetch (the areas' own ids): what a person's navigation leads to. */
export function pilotNavIds(capabilities: readonly Capability[]): string[] {
  return pilotItems(capabilities).map((entry) => entry.id);
}

/** The items a person sees, in the order the sidebar shows them: by group, and within a group the area items first. */
export function navFor(capabilities: readonly Capability[], product: Product = PRODUCT): NavEntry[] {
  if (product === 'pilot') return pilotItems(capabilities);
  const admin = capabilities.includes('workspace.admin');
  const areas: NavEntry[] = navItemsFor(capabilities).map((id) => ({
    id,
    label: NAV_LABELS[id],
    href: NAV_HREFS[id],
    icon: NAV_ICONS[id],
    group: groupOf(id),
    // an admin's People is the first link of the Admin menu
    ...(id === 'people' && admin ? { menu: ADMIN_MENU.id } : {}),
  }));
  const links: NavEntry[] = ADMIN_LINKS.filter((link) => capabilities.includes(link.capability)).map((link) => ({
    id: link.id,
    label: link.label,
    href: link.href,
    icon: link.icon,
    group: link.group,
    ...(link.menu === undefined ? {} : { menu: link.menu }),
  }));
  const all = [...areas, ...links];
  return GROUP_ORDER.flatMap((group) => all.filter((entry) => entry.group === group));
}

/**
 * The sidebar's groups for a session: only those with an item. The links of the Admin menu come as one item that holds
 * them, where the first of them (People) would be, so the main menu shows "Admin" once.
 */
export function navGroupsFor(capabilities: readonly Capability[], product: Product = PRODUCT): RoleNavGroup[] {
  const entries = navFor(capabilities, product);
  const link = ({ id, label, href, icon }: NavEntry): RoleNavItem => ({ id, label, href, icon });
  const itemsOf = (group: NavGroupId): RoleNavGroup['items'] => {
    const here = entries.filter((entry) => entry.group === group);
    const held = here.filter((entry) => entry.menu === ADMIN_MENU.id).map(link);
    const items: RoleNavGroup['items'][number][] = [];
    for (const entry of here) {
      if (entry.menu === undefined) items.push(link(entry));
      else if (entry === here.find((candidate) => candidate.menu === entry.menu)) items.push({ ...ADMIN_MENU, items: held });
    }
    return items;
  };
  return GROUP_ORDER.map((group) => ({ id: group, label: NAV_GROUPS[group], items: itemsOf(group) })).filter((group) => group.items.length > 0);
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
