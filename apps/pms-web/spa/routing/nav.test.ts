import { NAV_ITEMS } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { AREAS } from '../router.tsx';
import { NAV_HREFS, NAV_LABELS, currentNavItem, navFor } from './nav.ts';

const WORKSPACE = ['Home', 'Goals', 'Targets', '1:1s', 'Feedback', 'Reviews', 'People'];
const ALL = navFor(['tasks.checkins', 'workspace.admin', 'workspace.manager']);

describe('RoleNav items (12 CMP-65)', () => {
  it('shows the workspace to everyone, in its fixed order, and Tasks last to someone with check-in work', () => {
    expect(navFor([]).map((item) => item.label)).toEqual(WORKSPACE);
    expect(navFor(['tasks.checkins']).map((item) => item.label)).toEqual([...WORKSPACE, 'Tasks']);
    expect(ALL.map((item) => item.id)).toEqual([...NAV_ITEMS]);
  });

  it('shows Insights, between Reviews and People, only to a manager or an admin', () => {
    const withInsights = [...WORKSPACE.slice(0, 6), 'Insights', 'People'];
    expect(navFor(['workspace.manager']).map((item) => item.label)).toEqual(withInsights);
    expect(navFor(['workspace.admin']).map((item) => item.label)).toEqual(withInsights);
    expect(navFor(['workspace.manager', 'tasks.checkins']).map((item) => item.label)).toEqual([...withInsights, 'Tasks']);
  });

  it('shows nothing for the sections that have no screen, whatever the session holds', () => {
    expect(navFor(['me.goals', 'team.my_team', 'ratings.reviewer', 'oversight.completion', 'programme.cycles', 'admin.people']).map((item) => item.label)).toEqual(WORKSPACE);
  });

  it("points each item at its area's first path segment, with a label for each", () => {
    for (const item of ALL) expect(item.href).toBe(NAV_HREFS[item.id as keyof typeof NAV_HREFS]);
    expect(ALL.map((item) => item.href)).toEqual(['/home', '/goals', '/targets', '/one-on-ones', '/feedback', '/reviews', '/insights', '/people', '/tasks']);
    expect(new Set(ALL.map((item) => item.href.split('/')[1])).size).toBe(ALL.length);
    expect(Object.keys(NAV_LABELS)).toEqual([...NAV_ITEMS]);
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

  it("names every signed-in area after a navigation item, so prefetching follows the person's navigation (11 §11.4 rule 7)", () => {
    expect(AREAS.map((area) => area.id)).toEqual([...NAV_ITEMS]);
  });
});
