// @vitest-environment happy-dom
// The HR admin's "Needs a look" notice, the lines in a person's details, the email field and the sign-in reset, through the
// fake Worker (pilot build). Synthetic people, addresses and codes.
import { PILOT_KEKA_ENDPOINTS, PILOT_ORG_ENDPOINTS, type PilotKekaMismatch, type PilotSigninAttention, WS_PEOPLE_ENDPOINTS } from '@pms/contracts/api';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fakeId, on, signedIn } from '../../../testing/fakeWorker.ts';
import { PEOPLE } from '../copy.ts';
import { ADMIN, adminRow, departmentsOf, open, posts, reads, rosterOf, usePeopleTestSetup } from '../fixtures.ts';
import { KEKA_MISMATCH_WORDS } from '../kekaMismatchWords.ts';
import { SIGNIN_PROBLEM_WORDS } from '../signInWords.ts';

vi.hoisted(() => {
  vi.stubEnv('MODE', 'staging');
  vi.stubEnv('VITE_PRODUCT', 'pilot');
});

usePeopleTestSetup();

const W = PEOPLE.admin.attention;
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
const NOTHING: PilotSigninAttention = { cannotSignIn: [], cannotSignInTotal: 0, problems: [], problemsTotal: 0 };
const BOTH: PilotSigninAttention = {
  cannotSignIn: [{ personId: fakeId(2), name: 'Tech Engineer B', email: 'engineer.b@elsewhere.test' }],
  cannotSignInTotal: 1,
  problems: [{ personId: fakeId(1), name: 'Tech Engineer A', reason: 'identity_ambiguous', at: '2026-12-29T05:30:00.000Z' }],
  problemsTotal: 1,
};
const worker = (items: PilotKekaMismatch[], attention: PilotSigninAttention = NOTHING) =>
  signedIn(ADMIN, {
    ...departmentsOf([]),
    ...rosterOf([adminRow(1, 'Tech Engineer A')]),
    ...on(PILOT_KEKA_ENDPOINTS['API-415'], () => ({ items, total: items.length })),
    ...on(PILOT_ORG_ENDPOINTS['API-416'], () => attention),
  });

describe('Needs a look on People', () => {
  it('counts each kind first and lists each in its own section', async () => {
    const twice: PilotKekaMismatch = { ...ITEM, hrSystemId: 'syn-k2', kind: 'no_company_address' };
    await open('/people?view=admin', worker([ITEM, twice], BOTH), W.notice(3, [W.mismatchCount(1), W.cannotCount(1), W.problemCount(1)]));
    act(() => fireEvent.click(screen.getByRole('button', { name: W.open })));
    const drawer = await screen.findByRole('dialog', { name: W.title });
    for (const heading of [W.mismatches, W.cannot, W.problems]) expect(within(drawer).getByRole('heading', { name: heading })).toBeTruthy();
    expect(within(drawer).getByText(KEKA_MISMATCH_WORDS.company_code_differs)).toBeTruthy();
    expect(within(drawer).queryByText(KEKA_MISMATCH_WORDS.no_company_address)).toBeNull();
    expect(within(drawer).getByText('engineer.b@elsewhere.test')).toBeTruthy();
    expect(within(drawer).getByText(SIGNIN_PROBLEM_WORDS.identity_ambiguous)).toBeTruthy();
  });

  it('shows nothing when there is nothing', async () => {
    const fake = worker([]);
    await open('/people?view=admin', fake, 'Tech Engineer A');
    expect(reads(fake, '/api/v1/pilot/org/sign-in/attention')).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: W.open })).toBeNull();
  });

  it('is never read for someone who is not an admin', async () => {
    const fake = signedIn({ capabilities: [] }, { ...departmentsOf([]), ...on(WS_PEOPLE_ENDPOINTS['API-300'], () => ({ items: [], total: 0 })) });
    await open('/people', fake, PEOPLE.title);
    expect(reads(fake, '/api/v1/pilot/org/keka/mismatches')).toBe(0);
    expect(reads(fake, '/api/v1/pilot/org/sign-in/attention')).toBe(0);
  });
});

describe('one person, for an HR admin', () => {
  const blocked = adminRow(1, 'Tech Engineer A', { canSignIn: false, signedInBefore: false, signInResettable: false, state: 'invited' });
  const signed = adminRow(1, 'Tech Engineer A', { canSignIn: true, signedInBefore: true, signInResettable: true });
  const personWorker = (row: ReturnType<typeof adminRow>, attention: PilotSigninAttention = NOTHING) =>
    signedIn(ADMIN, {
      ...departmentsOf([]),
      ...rosterOf([row]),
      ...on(WS_PEOPLE_ENDPOINTS['API-303'], () => ({
        person: { id: row.id, displayName: row.displayName, designation: row.designation, department: row.department },
        manager: null,
        directReports: [],
        reportCount: 0,
        state: 'active' as const,
      })),
      ...on(WS_PEOPLE_ENDPOINTS['API-304'], () => ({ person: row, reportCount: 0 })),
      ...on(PILOT_KEKA_ENDPOINTS['API-415'], () => ({ items: [], total: 0 })),
      ...on(PILOT_ORG_ENDPOINTS['API-416'], () => attention),
      ...on(PILOT_ORG_ENDPOINTS['API-417'], () => ({ ok: true as const })),
    });

  it("says they can't sign in yet", async () => {
    await open(`/people?view=admin&person=${blocked.id}`, personWorker(blocked));
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByText(PEOPLE.details.cannotSignIn)).toBeTruthy();
    expect(within(drawer).getByText(PEOPLE.details.notSentNoAddress)).toBeTruthy();
  });

  it('shows a refused sign-in and resets the Google sign-in after a confirmation', async () => {
    const fake = personWorker(signed, { ...NOTHING, problems: [{ personId: signed.id, name: signed.displayName, reason: 'identity_ambiguous', at: '2026-12-29T05:30:00.000Z' }], problemsTotal: 1 });
    await open(`/people?view=admin&person=${signed.id}`, fake);
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByText(SIGNIN_PROBLEM_WORDS.identity_ambiguous, { exact: false })).toBeTruthy();
    act(() => fireEvent.click(within(drawer).getByRole('button', { name: PEOPLE.actions.more })));
    act(() => fireEvent.click(screen.getByRole('menuitem', { name: PEOPLE.actions.resetSignIn })));
    const confirm = await screen.findByRole('alertdialog');
    expect(within(confirm).getByText(PEOPLE.actions.resetSignInConfirm.body)).toBeTruthy();
    const path = `/api/v1/pilot/org/members/${signed.id}/reset-sign-in`;
    expect(posts(fake, path)).toHaveLength(0);
    act(() => fireEvent.click(within(confirm).getByRole('button', { name: PEOPLE.actions.resetSignInConfirm.confirm })));
    await waitFor(() => expect(posts(fake, path)).toHaveLength(1));
  });

  it('offers the address for editing only before the first sign-in', async () => {
    await open(`/people?view=admin&edit=${blocked.id}`, personWorker(blocked));
    expect(await screen.findByRole('textbox', { name: new RegExp(PEOPLE.form.workEmail) })).toBeTruthy();
    cleanup();
    await open(`/people?view=admin&edit=${signed.id}`, personWorker(signed));
    expect(await screen.findByText(PEOPLE.form.workEmailFixed(signed.workEmail))).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: new RegExp(PEOPLE.form.workEmail) })).toBeNull();
  });
});
