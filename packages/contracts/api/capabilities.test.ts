import { describe, expect, it } from 'vitest';
import { CAPABILITIES, type Capability, type CapabilitySpec, NAV_ITEMS, NAV_ITEMS_FOR_EVERYONE, navItemsFor } from './capabilities.ts';

const entries = Object.entries(CAPABILITIES) as [Capability, CapabilitySpec][];
const EVERYONE = ['home', 'goals', 'targets', 'one_on_ones', 'feedback', 'reviews', 'people'];
const WITH_MY_TEAM_AND_INSIGHTS = ['home', 'my_team', 'goals', 'targets', 'one_on_ones', 'feedback', 'reviews', 'insights', 'people'];

describe('Capability registry', () => {
  it("names a capability that shows a nav item after that item, but for the workspace's two, which show Insights (and a manager's My team)", () => {
    for (const [key, spec] of entries) {
      if (spec.nav === null) continue;
      if (key === 'workspace.manager') expect(spec.nav, key).toEqual(['my_team', 'insights']);
      else expect(spec.nav, key).toBe(key.startsWith('workspace.') ? 'insights' : key.split('.')[0]);
    }
  });

  it('gives every nav item not shown to everyone at least one capability', () => {
    for (const item of NAV_ITEMS.filter((i) => !NAV_ITEMS_FOR_EVERYONE.includes(i))) {
      expect(entries.some(([, s]) => (typeof s.nav === 'string' ? [s.nav] : (s.nav ?? [])).includes(item)), item).toBe(true);
    }
  });

  it("keeps the earlier sections' capabilities, with no nav item, and ends with the workspace's three", () => {
    const hidden = ['me', 'team', 'ratings', 'oversight', 'programme', 'admin'];
    for (const [key, spec] of entries) expect(spec.nav === null, key).toBe(hidden.includes(key.split('.')[0] ?? ''));
    expect(entries.filter(([, spec]) => spec.nav !== null).map(([key, spec]) => [key, spec.nav])).toEqual([
      ['tasks.checkins', 'tasks'],
      ['workspace.admin', 'insights'],
      ['workspace.manager', ['my_team', 'insights']],
    ]);
    expect(Object.keys(CAPABILITIES).slice(-3)).toEqual(['tasks.checkins', 'workspace.admin', 'workspace.manager']);
  });

  it("cites 09's screens and a cause for each", () => {
    for (const [key, spec] of entries) {
      if (spec.screen !== null) expect(Number(spec.screen.slice(4)), key).toBeGreaterThanOrEqual(1);
      if (spec.screen !== null) expect(Number(spec.screen.slice(4)), key).toBeLessThanOrEqual(39);
      expect(spec.cite.length, key).toBeGreaterThan(0);
    }
  });
});

describe('navItemsFor', () => {
  it('shows the workspace to everyone, in order, and nothing else without a capability', () => {
    expect(NAV_ITEMS).toEqual([...WITH_MY_TEAM_AND_INSIGHTS, 'tasks']);
    expect(NAV_ITEMS_FOR_EVERYONE).toEqual(EVERYONE);
    expect(navItemsFor([])).toEqual(EVERYONE);
  });

  it('shows Insights, between Reviews and People, only to a manager or an admin', () => {
    const withInsights = ['home', 'goals', 'targets', 'one_on_ones', 'feedback', 'reviews', 'insights', 'people'];
    expect(navItemsFor(['workspace.admin'])).toEqual(withInsights);
    expect(navItemsFor(['workspace.manager'])).toEqual(WITH_MY_TEAM_AND_INSIGHTS);
    expect(navItemsFor(['workspace.admin', 'workspace.manager'])).toEqual(WITH_MY_TEAM_AND_INSIGHTS);
    expect(navItemsFor(['tasks.checkins'])).not.toContain('insights');
  });

  it('shows My team, right after Home, to someone with a report and to no one else (not an admin, a delegate or a reviewer as such)', () => {
    expect(navItemsFor(['workspace.manager']).slice(0, 2)).toEqual(['home', 'my_team']);
    for (const held of [[], ['workspace.admin'], ['tasks.checkins'], ['team.my_team'], ['team.my_team', 'team.goals', 'team.delegations']] as const) {
      expect(navItemsFor(held), held.join(',')).not.toContain('my_team');
    }
  });

  it('shows Tasks, last, only to someone with check-in work', () => {
    expect(navItemsFor(['tasks.checkins'])).toEqual([...EVERYONE, 'tasks']);
    expect(navItemsFor(['workspace.manager', 'tasks.checkins', 'workspace.admin'])).toEqual([...NAV_ITEMS]);
  });

  it('shows no item for the sections that have no screen, whatever the person holds', () => {
    const old = entries.filter(([, s]) => s.nav === null).map(([k]) => k);
    expect(navItemsFor(old)).toEqual(EVERYONE);
    expect(navItemsFor(entries.map(([k]) => k).reverse())).toEqual([...NAV_ITEMS]);
  });
});
