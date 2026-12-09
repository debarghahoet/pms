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

  it('shows an admin Calibration under Insights and an Admin group of People and the settings screens, all in the sidebar', () => {
    expect(grouped(['workspace.admin'])).toEqual([
      ['Performance', ['Home', 'Goals', 'Targets', '1:1s', 'Feedback', 'Reviews']],
      ['Insights', ['Insights', 'Calibration']],
      ['Admin', ['People', 'Departments', 'Review cycles', 'Grade scale']],
    ]);
    // a manager is not an admin: no calibration, no settings, People stays in the small group
    expect(labels(['workspace.manager'])).not.toContain('Calibration');
    expect(labels(['workspace.manager'])).not.toContain('Departments');
    expect(navGroupsFor(['workspace.manager']).map((group) => group.id)).not.toContain('admin');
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
    expect(Object.values(NAV_GROUPS)).toEqual(['Performance', 'Insights', 'Organisation', 'Admin']);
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
