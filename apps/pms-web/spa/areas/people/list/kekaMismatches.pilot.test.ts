// @vitest-environment happy-dom
// The Keka mismatch notice and the line in a person's details through the fake Worker (pilot build). Synthetic people and codes.
import { PILOT_KEKA_ENDPOINTS, type PilotKekaMismatch, WS_PEOPLE_ENDPOINTS } from '@pms/contracts/api';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fakeId, on, signedIn } from '../../../testing/fakeWorker.ts';
import { PEOPLE } from '../copy.ts';
import { ADMIN, adminRow, departmentsOf, open, reads, rosterOf, usePeopleTestSetup } from '../fixtures.ts';
import { KEKA_MISMATCH_WORDS } from '../kekaMismatchWords.ts';

vi.hoisted(() => {
  vi.stubEnv('MODE', 'staging');
  vi.stubEnv('VITE_PRODUCT', 'pilot');
});

usePeopleTestSetup();

const W = PEOPLE.admin.mismatches;
const ITEM: PilotKekaMismatch = {
  hrSystemId: 'syn-k1',
  kind: 'company_code_differs',
  personId: fakeId(1),
  personName: 'Tech Engineer A',
  kekaName: 'Tech Engineer A in Keka',
  kekaCode: 'SYN-9',
  kekaEmail: 'engineer.a@example.test',
  foundAt: '2026-12-29T05:30:00.000Z',
};
const worker = (items: PilotKekaMismatch[]) =>
  signedIn(ADMIN, {
    ...departmentsOf([]),
    ...rosterOf([adminRow(1, 'Tech Engineer A')]),
    ...on(PILOT_KEKA_ENDPOINTS['API-415'], () => ({ items, total: items.length })),
  });

describe('Keka mismatches on People', () => {
  it('says how many need a look and lists them in a drawer', async () => {
    await open('/people?view=admin', worker([ITEM]), W.notice(1));
    act(() => fireEvent.click(screen.getByRole('button', { name: W.open })));
    const drawer = await screen.findByRole('dialog', { name: W.title });
    expect(within(drawer).getByText(KEKA_MISMATCH_WORDS.company_code_differs)).toBeTruthy();
    expect(within(drawer).getByText('SYN-9')).toBeTruthy();
    expect(within(drawer).getByText('engineer.a@example.test')).toBeTruthy();
  });

  it('shows nothing when there are none', async () => {
    const fake = worker([]);
    await open('/people?view=admin', fake, 'Tech Engineer A');
    expect(reads(fake, '/api/v1/pilot/org/keka/mismatches')).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: W.open })).toBeNull();
  });

  it('is never read for someone who is not an admin', async () => {
    const fake = signedIn({ capabilities: [] }, { ...departmentsOf([]), ...on(WS_PEOPLE_ENDPOINTS['API-300'], () => ({ items: [], total: 0 })) });
    await open('/people', fake, PEOPLE.title);
    expect(reads(fake, '/api/v1/pilot/org/keka/mismatches')).toBe(0);
  });
});
