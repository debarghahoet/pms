// @vitest-environment happy-dom
// The pilot's browser app (pilot branch): the navigation it shows, the screens its router holds, and where `/home` goes. The product is
// passed to the router and the navigation, so the test needs no build variable.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup } from '@testing-library/react';
import { createQueryClient } from './queryClient.ts';
import { createAppRouter } from './router.tsx';
import { currentNavItem, navFor, navGroupsFor, pilotNavIds } from './routing/nav.ts';
import { heading, openApp } from './testing/app.ts';
import { signedIn } from './testing/fakeWorker.ts';

afterEach(cleanup);

const grouped = (capabilities: Parameters<typeof navFor>[0]) => navGroupsFor(capabilities, 'pilot').map((group) => [group.label, group.items.map((item) => item.label)]);

describe('the pilot navigation', () => {
  it('shows My KPIs, Self feedback, Notifications and People to everyone, in that order', () => {
    expect(grouped([])).toEqual([
      ['Performance', ['My KPIs', 'Self feedback', 'Notifications']],
      ['Organisation', ['People']],
    ]);
  });

  it('shows My team, between My KPIs and Self feedback, to a manager only', () => {
    expect(grouped(['workspace.manager'])[0]).toEqual(['Performance', ['My KPIs', 'My team', 'Self feedback', 'Notifications']]);
    for (const capabilities of [[], ['workspace.admin'], ['tasks.checkins']] as const) {
      expect(navFor(capabilities, 'pilot').map((item) => item.label), capabilities.join(',')).not.toContain('My team');
    }
  });

  it('gives an admin People and then an Admin menu that holds Departments alone', () => {
    expect(grouped(['workspace.admin'])[1]).toEqual(['Organisation', ['People', 'Admin']]);
    const admin = navGroupsFor(['workspace.admin'], 'pilot').flatMap((group) => group.items).find((item) => item.id === 'admin');
    expect(admin && 'items' in admin ? admin.items.map((item) => [item.label, item.href]) : null).toEqual([['Departments', '/people?view=departments']]);
  });

  it('leaves the full product alone: nothing of the pilot in its navigation', () => {
    const labels = navFor(['workspace.manager', 'workspace.admin', 'tasks.checkins'], 'full').map((item) => item.label);
    for (const pilotOnly of ['My KPIs', 'Self feedback']) expect(labels).not.toContain(pilotOnly);
    expect(labels).toContain('Goals');
  });

  it('names the areas it leads to, for the prefetch', () => {
    expect(pilotNavIds([])).toEqual(['my_kpis', 'self_feedback', 'notifications', 'people']);
    expect(pilotNavIds(['workspace.manager', 'workspace.admin'])).toEqual(['my_kpis', 'my_team', 'self_feedback', 'notifications', 'people', 'departments']);
  });

  it('marks the page the address is on', () => {
    const items = navFor(['workspace.manager', 'workspace.admin'], 'pilot');
    expect(currentNavItem(items, '/kpis')).toEqual({ id: 'my_kpis', at: 'page' });
    expect(currentNavItem(items, '/team/2f1c6a3e-8b7d-4c1e-9a55-0d6f3b2a7c10')).toEqual({ id: 'my_team', at: 'section' });
    expect(currentNavItem(items, '/people', '?view=departments')).toEqual({ id: 'departments', at: 'page' });
  });
});

describe("the pilot's router", () => {
  const paths = (product: 'pilot' | 'full') => {
    const { api, system } = signedIn();
    return Object.keys(createAppRouter({ queryClient: createQueryClient(), api, system, product }).routesByPath).sort();
  };

  it('holds sign-in, My KPIs, My team, Self feedback, Notifications, People and Page not found, and no screen of the full product', () => {
    const pilot = paths('pilot');
    expect(pilot).toEqual(expect.arrayContaining(['/sign-in', '/kpis', '/team', '/team/$personId', '/self-feedback', '/notifications', '/people', '/people/$id', '/home', '/me']));
    for (const gone of ['/goals', '/targets', '/reviews', '/feedback', '/one-on-ones', '/insights', '/tasks', '/check-ins', '/_kit']) {
      expect(pilot.filter((p) => p === gone || p.startsWith(`${gone}/`)), gone).toEqual([]);
    }
    expect(pilot.some((p) => p.includes('goals'))).toBe(false);
  });

  it('holds none of the pilot in the full product, and all of the full product', () => {
    const full = paths('full');
    for (const pilotOnly of ['/kpis', '/self-feedback', '/notifications']) expect(full).not.toContain(pilotOnly);
    expect(full).toEqual(expect.arrayContaining(['/home', '/goals', '/tasks', '/team', '/people']));
  });

  it('sends the site root and /home to My KPIs', async () => {
    const worker = signedIn();
    const first = await openApp('/', worker, 'pilot');
    expect(first.router.state.location.pathname).toBe('/kpis');
    expect((await heading()).textContent).toBe('My KPIs');
    cleanup();
    const second = await openApp('/home', signedIn(), 'pilot');
    expect(second.router.state.location.pathname).toBe('/kpis');
  });

  it('answers a screen of the full product with "Page not found"', async () => {
    await openApp('/goals', signedIn(), 'pilot');
    expect((await heading()).textContent).toBe('Page not found');
  });

  it("shows each of the pilot's pages to the right people", async () => {
    const manager = signedIn({ capabilities: ['workspace.manager'] });
    const app = await openApp('/kpis', manager, 'pilot');
    expect((await heading()).textContent).toBe('My KPIs');
    expect((await app.go('/team')).textContent).toBe('My team');
    expect((await app.go('/self-feedback')).textContent).toBe('Self feedback');
  });
});
