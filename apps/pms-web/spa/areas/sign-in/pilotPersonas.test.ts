// @vitest-environment happy-dom
// The persona picker in the pilot's staging build (pilot branch): only the pilot's seven personas, in its order, the admin under the pilot's
// own label, and the whole list in the full product. As personas.test.ts, the mode and the product are fixed before the app's modules run.
import type { Persona, PersonaList } from '@pms/contracts/api';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { json, signedOut } from '../../testing/fakeWorker.ts';
import { groupsOf, PILOT_PERSONAS, personasFor } from './staging/model.ts';

vi.hoisted(() => {
  vi.stubEnv('MODE', 'staging');
  vi.stubEnv('VITE_PRODUCT', 'pilot');
});

beforeEach(() => mountAnnouncer());
afterEach(() => {
  cleanup();
  unmountAnnouncer();
  document.title = '';
});

const persona = (key: string, team: Persona['team'], label = `${key} label`): Persona => ({ key, label, team, roles: [] });

/** The seed's list, abridged and out of order: the pilot's seven among others. */
const SEEDED: Persona[] = [
  persona('hr_admin_a', 'hr_and_admin', 'HR Admin A, uploads the people load'),
  persona('hr_admin_b', 'hr_and_admin'),
  persona('pod_member', 'marketing'),
  persona('product_head', 'product'),
  persona('product_member', 'product'),
  persona('tech_head', 'tech'),
  persona('tech_member', 'tech'),
  persona('product_reviewer', 'product'),
  persona('tech_manager', 'tech'),
  persona('tech_engineer', 'tech'),
  persona('exited', 'edge_cases'),
  persona('marketing_head', 'marketing'),
  persona('marketing_manager', 'marketing'),
  persona('marketing_member', 'marketing'),
];

describe('the pilot persona list', () => {
  it("keeps the pilot's personas, in the pilot order, and drops the rest", () => {
    expect(personasFor(SEEDED, 'pilot').map((p) => p.key)).toEqual([...PILOT_PERSONAS]);
  });

  it('labels the admin as the pilot admin and leaves the other labels alone', () => {
    const list = personasFor(SEEDED, 'pilot');
    expect(list.find((p) => p.key === 'hr_admin_a')?.label).toBe('Pilot admin');
    expect(list.find((p) => p.key === 'tech_engineer')?.label).toBe('tech_engineer label');
  });

  it('leaves the full product whole', () => {
    expect(personasFor(SEEDED, 'full')).toEqual(SEEDED);
    expect(groupsOf(SEEDED, 'full').flatMap((g) => g.personas)).toHaveLength(SEEDED.length);
  });

  it('groups what is left: Tech, Product, Marketing, then the admin under HR and administration, each in the pilot order', () => {
    expect(groupsOf(SEEDED, 'pilot').map((g) => [g.title, g.personas.map((p) => p.key)])).toEqual([
      ['Tech', ['tech_engineer', 'tech_manager', 'tech_head']],
      ['Product', ['product_member', 'product_reviewer', 'product_head']],
      ['Marketing', ['marketing_member', 'marketing_manager', 'marketing_head']],
      ['HR and administration', ['hr_admin_a']],
    ]);
  });

  it('shows only those in the picker of the pilot build', async () => {
    const list: PersonaList = { googleSignIn: false, items: SEEDED };
    await openApp('/sign-in', signedOut({ 'GET /auth/personas': () => json(list) }), 'pilot');
    act(() => fireEvent.click(document.querySelector('[data-component="select"] button') as HTMLElement));
    const options = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['tech_engineer label', 'tech_manager label', 'tech_head label', 'product_member label', 'product_reviewer label', 'product_head label', 'marketing_member label', 'marketing_manager label', 'marketing_head label', 'Pilot admin']);
  });
});
