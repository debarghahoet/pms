import { NAV_ITEMS } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { AREAS } from '../router.tsx';
import { NAV_GROUPS, NAV_HREFS, NAV_ICONS, NAV_LABELS, currentNavItem, navFor, navGroupsFor } from './nav.ts';

const WORKSPACE = ['Home', 'Goals', 'Targets', '1:1s', 'Feedback', 'Reviews', 'People'];
const ALL = navFor(['tasks.checkins', 'workspace.admin', 'workspace.manager']);
const labels = (capabilities: Parameters<typeof navFor>[0]) => navFor(capabilities).map((item) => item.label);
const grouped = (capabilities: Parameters<typeof navFor>[0]) => navGroupsFor(capabilities).map((group) => [group.label, group.items.map((item) => item.label)]);

describe('the sidebar items (12 CMP-65)', () => {
  it('shows the workspace to everyone, in its fixed order, with Tasks under Performance for someone with check-in work', () => {
    expect(labels([])).toEqual(WORKSPACE);
    expect(labels(['tasks.checkins'])).toEqual(['Home', 'Goals', 'Targets', '1:1s', 'Feedback', 'Reviews', 'Tasks', 'People']);
    expect(grouped(['tasks.checkins'])[0]).toEqual(['Performance', ['Home', 'Goals', 'Targets', '1:1s', 'Feedback', 'Reviews', 'Tasks']]);
  });

  it('groups a person who is neither a manager nor an admin as Performance, then People alone under Organisation', () => {
    expect(grouped([])).toEqual([
      ['Performance', ['Home', 'Goals', 'Targets', '1:1s', 'Feedback', 'Reviews']],
      ['Organisation', ['People']],
    ]);
  });

  it('shows Insights, in a group of its own after Performance, only to a manager or an admin', () => {
    for (const capabilities of [['workspace.manager'], ['workspace.manager', 'tasks.checkins']] as const) {
      expect(grouped(capabilities).map(([group]) => group)).toEqual(['Performance', 'Insights', 'Organisation']);
      expect(grouped(capabilities)[1]).toEqual(['Insights', ['Insights']]);
    }
    expect(labels(['tasks.checkins'])).not.toContain('Insights');
  });

  it('shows My team right after Home, in Performance, to a manager only, with an icon People does not use', () => {
    expect(labels(['workspace.manager']).slice(0, 3)).toEqual(['Home', 'My team', 'Goals']);
    expect(grouped(['workspace.manager'])[0]).toEqual(['Performance', ['Home', 'My team', 'Goals', 'Targets', '1:1s', 'Feedback', 'Reviews']]);
    for (const capabilities of [[], ['workspace.admin'], ['tasks.checkins'], ['team.my_team'], ['team.my_team', 'team.goals', 'team.delegations']] as const) {
      expect(labels(capabilities), capabilities.join(',')).not.toContain('My team');
    }
    const mine = ALL.find((item) => item.id === 'my_team');
    expect(mine).toMatchObject({ href: '/team', label: 'My team', group: 'performance' });
    expect(NAV_ICONS.my_team).not.toBe(NAV_ICONS.people);
    expect(currentNavItem(ALL, '/team')).toEqual({ id: 'my_team', at: 'page' });
    expect(currentNavItem(ALL, '/team/2f1c6a3e-8b7d-4c1e-9a55-0d6f3b2a7c10')).toEqual({ id: 'my_team', at: 'section' });
    // an admin who also manages people sees nine items in the main menu: the six workspace ones, My team, Insights and Admin
    const main = (capabilities: Parameters<typeof navFor>[0]) => navGroupsFor(capabilities).reduce((count, group) => count + group.items.length, 0);
    expect(main(['workspace.manager'])).toBe(9);
    expect(main(['workspace.admin', 'workspace.manager'])).toBe(9);
  });

  it('gives an admin one Admin item, holding People and the settings screens, so the main menu has 8 items or fewer', () => {
    expect(grouped(['workspace.admin'])).toEqual([
      ['Performance', ['Home', 'Goals', 'Targets', '1:1s', 'Feedback', 'Reviews']],
      ['Insights', ['Insights']],
      ['Organisation', ['Admin']],
    ]);
    const admin = navGroupsFor(['workspace.admin']).flatMap((group) => group.items).find((item) => item.id === 'admin');
    expect(admin && 'items' in admin ? admin.items.map((item) => item.label) : null).toEqual(['People', 'Departments', 'Review cycles', 'Calibration', 'Grade scale']);
    // the main menu: every group's items, a menu counting as the one item it is (docs/design/dashboard-ux-analysis.md, rule 13)
    const main = (capabilities: Parameters<typeof navFor>[0]) => navGroupsFor(capabilities).reduce((count, group) => count + group.items.length, 0);
    expect(main(['workspace.admin'])).toBeLessThanOrEqual(8);
    // the menu holds no more choices than a menu may (rule 13)
    expect(admin && 'items' in admin ? admin.items.length : 99).toBeLessThanOrEqual(7);
    // a manager is not an admin: no calibration, no settings, no Admin item; People stays in the small group
    expect(labels(['workspace.manager'])).not.toContain('Calibration');
    expect(labels(['workspace.manager'])).not.toContain('Departments');
    expect(grouped(['workspace.manager']).at(-1)).toEqual(['Organisation', ['People']]);
    expect(navGroupsFor(['workspace.manager']).flatMap((group) => group.items).some((item) => item.id === 'admin')).toBe(false);
  });

  it('marks the Admin menu on its links, which keep their own ids, so the current page is found inside it', () => {
    const admin = navFor(['workspace.admin']).filter((item) => item.menu === 'admin').map((item) => item.id);
    expect(admin).toEqual(['people', 'departments', 'review_cycles', 'calibration', 'grade_scale']);
    expect(currentNavItem(navFor(['workspace.admin']), '/reviews', '?tab=calibration')).toEqual({ id: 'calibration', at: 'page' });
  });

  it('links the admin screens to routes that exist: tabs of the reviews and people areas', () => {
    const href = (id: string) => ALL.find((item) => item.id === id)?.href;
    expect(href('calibration')).toBe('/reviews?tab=calibration');
    expect(href('review_cycles')).toBe('/reviews?tab=cycles');
    expect(href('grade_scale')).toBe('/reviews?tab=grades');
    expect(href('departments')).toBe('/people?view=departments');
    expect(href('people')).toBe('/people');
  });

  it('draws an icon for every item, and names every group', () => {
    expect(ALL.every((item) => typeof item.icon === 'string' && item.icon.length > 0)).toBe(true);
    expect(Object.keys(NAV_ICONS)).toEqual([...NAV_ITEMS]);
    expect(Object.values(NAV_GROUPS)).toEqual(['Performance', 'Insights', 'Organisation']);
    expect(new Set(ALL.map((item) => item.id)).size).toBe(ALL.length);
  });

  it('shows nothing for the sections that have no screen, whatever the session holds', () => {
    expect(labels(['me.goals', 'team.my_team', 'ratings.reviewer', 'oversight.completion', 'programme.cycles', 'admin.people'])).toEqual(WORKSPACE);
  });

  it("points each area's item at its first path segment, with a label for each, and no admin link outside its capability", () => {
    const areas = ALL.filter((item) => (NAV_ITEMS as readonly string[]).includes(item.id));
    for (const item of areas) expect(item.href).toBe(NAV_HREFS[item.id as keyof typeof NAV_HREFS]);
    expect(areas.map((item) => item.id).sort()).toEqual([...NAV_ITEMS].sort());
    expect(new Set(areas.map((item) => item.href.split('/')[1])).size).toBe(areas.length);
    expect(Object.keys(NAV_LABELS)).toEqual([...NAV_ITEMS]);
    expect(navFor(['workspace.manager', 'tasks.checkins']).some((item) => item.href.includes('?'))).toBe(false);
  });

  it('marks the page itself as the page, and any other page of its section as the section', () => {
    expect(currentNavItem(ALL, '/home')).toEqual({ id: 'home', at: 'page' });
    expect(currentNavItem(ALL, '/tasks/')).toEqual({ id: 'tasks', at: 'page' });
    expect(currentNavItem(ALL, '/one-on-ones')).toEqual({ id: 'one_on_ones', at: 'page' });
    expect(currentNavItem(ALL, '/goals/2f1c6a3e-8b7d-4c1e-9a55-0d6f3b2a7c10')).toEqual({ id: 'goals', at: 'section' });
    expect(currentNavItem(ALL, '/goal')).toBeUndefined(); // a segment, not a prefix
    expect(currentNavItem(ALL, '/insights')).toEqual({ id: 'insights', at: 'page' });
    expect(currentNavItem(navFor([]), '/tasks')).toBeUndefined(); // not in this person's navigation
    expect(currentNavItem(navFor(['tasks.checkins']), '/insights')).toBeUndefined();
    expect(currentNavItem(ALL, '/admin')).toBeUndefined(); // no such item any more
  });

  it('marks exactly one item where several share an area: the tab the address names, else the area\'s own', () => {
    expect(currentNavItem(ALL, '/reviews')).toEqual({ id: 'reviews', at: 'page' });
    expect(currentNavItem(ALL, '/reviews', '?tab=mine')).toEqual({ id: 'reviews', at: 'page' });
    expect(currentNavItem(ALL, '/reviews', '?tab=calibration')).toEqual({ id: 'calibration', at: 'page' });
    expect(currentNavItem(ALL, '/reviews', '?tab=cycles&cycle=abc')).toEqual({ id: 'review_cycles', at: 'page' });
    expect(currentNavItem(ALL, '/reviews', 'tab=grades')).toEqual({ id: 'grade_scale', at: 'page' });
    expect(currentNavItem(ALL, '/reviews/2f1c6a3e-8b7d-4c1e-9a55-0d6f3b2a7c10')).toEqual({ id: 'reviews', at: 'section' });
    expect(currentNavItem(ALL, '/people', '?view=departments')).toEqual({ id: 'departments', at: 'page' });
    expect(currentNavItem(ALL, '/people', '?view=admin')).toEqual({ id: 'people', at: 'page' });
    expect(currentNavItem(ALL, '/people/2f1c6a3e-8b7d-4c1e-9a55-0d6f3b2a7c10')).toEqual({ id: 'people', at: 'section' });
    expect(currentNavItem(ALL, '/feedback/settings')).toEqual({ id: 'feedback', at: 'section' }); // a page of Feedback
    expect(currentNavItem(ALL, '/feedback')).toEqual({ id: 'feedback', at: 'page' });
    expect(currentNavItem(ALL, '/feedback/respond/2f1c6a3e-8b7d-4c1e-9a55-0d6f3b2a7c10')).toEqual({ id: 'feedback', at: 'section' });
    // a person who is not an admin has no Calibration item, so the tab leaves the area's own item current
    expect(currentNavItem(navFor([]), '/reviews', '?tab=calibration')).toEqual({ id: 'reviews', at: 'page' });
  });

  it("names every signed-in area after a navigation item, so prefetching follows the person's navigation (11 §11.4 rule 7)", () => {
    expect(AREAS.map((area) => area.id)).toEqual([...NAV_ITEMS]);
  });
});
