import { describe, expect, it } from 'vitest';
import { CAPABILITIES, type Capability, NAV_ITEMS, NAV_ITEMS_FOR_EVERYONE, navItemsFor } from './capabilities.ts';

const entries = Object.entries(CAPABILITIES) as [Capability, (typeof CAPABILITIES)[Capability]][];

describe('Capability registry (09 §3.1)', () => {
  it('names each capability after its nav item', () => {
    for (const [key, spec] of entries) expect(key.split('.')[0], key).toBe(spec.nav);
  });

  it('gives every nav item not shown to everyone at least one capability', () => {
    for (const item of NAV_ITEMS.filter((i) => !NAV_ITEMS_FOR_EVERYONE.includes(i))) {
      expect(entries.some(([, s]) => s.nav === item), item).toBe(true);
    }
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
  it('shows Tasks and Me to everyone', () => {
    expect(navItemsFor([])).toEqual(['tasks', 'me']);
    expect(navItemsFor(['me.scorecard'])).toEqual(['tasks', 'me']);
  });

  it("shows 08 §A4.9's new bases: a receiving manager without reports, a programme owner's cycles", () => {
    expect(navItemsFor(['team.changes'])).toEqual(['tasks', 'me', 'team']); // D50
    expect(navItemsFor(['programme.cycles'])).toEqual(['tasks', 'me', 'programme']); // D25
    expect(navItemsFor(['me.goals'])).toEqual(['tasks', 'me']); // D26
  });

  it('keeps the fixed order, whatever order the capabilities come in', () => {
    expect(navItemsFor(['admin.system', 'team.my_team', 'oversight.completion', 'team.delegations'])).toEqual([
      'tasks',
      'me',
      'team',
      'oversight',
      'admin',
    ]);
    expect(navItemsFor(entries.map(([k]) => k).reverse())).toEqual([...NAV_ITEMS]);
  });
});
