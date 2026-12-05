import { NAV_ITEMS } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { AREAS } from '../router.tsx';
import { NAV_HREFS, currentNavItem, navFor } from './nav.ts';

const ALL = navFor(['team.my_team', 'ratings.reviewer', 'oversight.completion', 'programme.cycles', 'admin.people']);

describe('RoleNav items (09 §3.1, 12 CMP-65)', () => {
  it("keeps 09's order whatever the session's order, with Tasks and Me for everyone", () => {
    expect(navFor([]).map((item) => item.label)).toEqual(['Tasks', 'Me']);
    expect(navFor(['admin.people', 'team.my_team']).map((item) => item.label)).toEqual(['Tasks', 'Me', 'Team', 'Admin']);
  });

  it("points each item at its section's first path segment", () => {
    for (const item of ALL) expect(item.href).toBe(NAV_HREFS[item.id as keyof typeof NAV_HREFS]);
    expect(new Set(ALL.map((item) => item.href.split('/')[1])).size).toBe(ALL.length);
  });

  it('marks the page itself as the page, and any other page of its section as the section', () => {
    expect(currentNavItem(ALL, '/tasks')).toEqual({ id: 'tasks', at: 'page' });
    expect(currentNavItem(ALL, '/tasks/')).toEqual({ id: 'tasks', at: 'page' });
    expect(currentNavItem(ALL, '/team/2f1c6a3e-8b7d-4c1e-9a55-0d6f3b2a7c10')).toEqual({ id: 'team', at: 'section' });
    expect(currentNavItem(ALL, '/teams')).toBeUndefined(); // a segment, not a prefix
    expect(currentNavItem(navFor([]), '/admin')).toBeUndefined(); // not in this person's navigation
  });

  it("names every signed-in area after a navigation item, so prefetching follows the person's navigation (11 §11.4 rule 7)", () => {
    for (const area of AREAS) expect(NAV_ITEMS as readonly string[]).toContain(area.id);
  });
});
