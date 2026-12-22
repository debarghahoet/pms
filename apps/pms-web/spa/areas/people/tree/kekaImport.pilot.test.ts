// @vitest-environment happy-dom
// The Keka import on the org tree through the fake Worker (pilot build): nothing is read until asked; the departments in the pilot and
// their save; the check's table; the import and its result; what is disabled and why; and view-as. Synthetic people, named by role.
import { PILOT_ORG_ENDPOINTS, type PilotKekaSyncItem } from '@pms/contracts/api';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { apiError, fakeId, on, signedIn } from '../../../testing/fakeWorker.ts';
import { PEOPLE } from '../copy.ts';
import { ADMIN, departmentsOf, open, posts, usePeopleTestSetup } from '../fixtures.ts';
import { KEKA_IMPORT_ENDPOINTS, type PilotKekaImportResult, type PilotKekaPreviewReport } from './kekaContract.ts';

vi.hoisted(() => {
  vi.stubEnv('MODE', 'staging');
  vi.stubEnv('VITE_PRODUCT', 'pilot');
});

usePeopleTestSetup();

const W = PEOPLE.tree.kekaImport;
const PREVIEW = '/api/v1/pilot/org/keka/sync-preview';
const SCOPE = '/api/v1/pilot/org/keka/departments';
const IMPORT = '/api/v1/pilot/org/keka/import';

const scope = (kekaId: string, name: string, n: number) => ({
  kekaId,
  name,
  departmentId: fakeId(900 + n),
  working: 42,
  members: 35,
  excluded: { intern: 4, partTime: 2, under3Months: 1 },
  probationFlagDisagrees: n === 0 ? 3 : 0,
});
const item = (hrSystemId: string, displayName: string, action: PilotKekaSyncItem['action'], more: Partial<PilotKekaSyncItem> = {}): PilotKekaSyncItem => ({
  hrSystemId,
  displayName,
  action,
  changes: [],
  flags: [],
  ...more,
});
const REPORT: PilotKekaPreviewReport = {
  generatedAt: '2026-12-23T05:30:00.000Z',
  truncated: false,
  dryRun: true,
  departments: { inKeka: 3, matched: 1, missing: [] },
  people: { inKeka: 4, create: 2, link: 0, update: 1, unchanged: 0, review: 1, skip: 0 },
  items: [
    item('k1', 'Tech Engineer A', 'create'),
    item('k2', 'Tech Engineer B', 'update', { changes: ['department', 'manager'] }),
    item('k3', 'Tech Engineer C', 'review', { flags: ['left_pilot_scope', 'something_new'] }),
  ],
  scope: [scope('d-tech', 'Tech & Engineering', 0)],
  managersFromOutside: 4,
  choices: [
    { kekaId: 'd-tech', name: 'Tech & Engineering', working: 42 },
    { kekaId: 'd-prod', name: 'Product', working: 16 },
  ],
};
const RESULT: PilotKekaImportResult = {
  created: 84,
  linked: 0,
  updated: 3,
  unchanged: 0,
  review: 2,
  failed: 0,
  truncated: false,
  items: [item('k9', 'Tech Engineer D', 'review', { flags: ['rehire'] })],
};

const workerOf = (report: () => PilotKekaPreviewReport = () => REPORT, more: ReturnType<typeof on> = {}, session: Parameters<typeof signedIn>[0] = ADMIN) =>
  signedIn(session, {
    ...departmentsOf([]),
    ...on(PILOT_ORG_ENDPOINTS['API-400'], () => ({ items: [] })),
    ...on(KEKA_IMPORT_ENDPOINTS['API-403'], report),
    ...more,
  });
const card = (name: string) => screen.getByRole('region', { name });
const press = (element: HTMLElement) => act(() => fireEvent.click(element));
const reasonOf = (button: HTMLElement): string =>
  (button.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ');

async function check(worker: ReturnType<typeof workerOf>) {
  const opened = await open('/people?view=tree', worker, W.idle);
  press(within(card(W.heading)).getByRole('button', { name: W.check }));
  await within(card(W.heading)).findByRole('table', { name: W.caption });
  return opened;
}

describe('the Keka import on the org tree', () => {
  it('shows with no department yet, and reads Keka only when asked', async () => {
    const worker = workerOf();
    await open('/people?view=tree', worker, W.idle);
    expect(screen.getByText(PEOPLE.tree.noDepartments)).toBeTruthy();
    expect(within(card(W.departments.heading)).getByText(W.departments.idle)).toBeTruthy();
    const waiting = within(card(W.heading)).getByRole('button', { name: W.import(0) });
    expect(waiting.getAttribute('aria-disabled')).toBe('true');
    expect(reasonOf(waiting)).toContain(W.checkFirst);
    expect(posts(worker, PREVIEW)).toHaveLength(0);
  });

  it('draws one row for each pilot department, the managers from outside, and who would change and why', async () => {
    await check(workerOf());
    const preview = card(W.heading);
    const table = within(preview).getByRole('table', { name: W.caption });
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(Object.values(W.columns));
    const row = within(table).getByRole('row', { name: /Tech & Engineering/ });
    for (const figure of ['42', '35', '4', '2', '1']) expect(row.textContent).toContain(figure);
    expect(within(preview).getByText(W.outside(4))).toBeTruthy();
    expect(within(preview).getByText(W.probation(3))).toBeTruthy();
    const people = within(preview).getByRole('table', { name: W.peopleCaption });
    const names = within(people).getAllByRole('rowheader').map((cell) => cell.textContent ?? '');
    expect(names[0]).toContain('Tech Engineer C'); // those who need a look come first
    expect(people.textContent).toContain('Update: department and manager');
    expect(people.textContent).toContain(`${W.flags.left_pilot_scope} ${W.otherFlag}`);
    expect(within(preview).getByRole('button', { name: W.import(3) }).getAttribute('aria-disabled')).toBeNull();
  });

  it('ticks the departments in the pilot and saves exactly the ticks, then checks again', async () => {
    const worker = workerOf(
      () => REPORT,
      on(KEKA_IMPORT_ENDPOINTS['API-412'], () => ({ departments: [] })),
    );
    await check(worker);
    const picker = card(W.departments.heading);
    const tech = within(picker).getByRole('checkbox', { name: W.departments.choice('Tech & Engineering', 42) }) as HTMLInputElement;
    const product = within(picker).getByRole('checkbox', { name: W.departments.choice('Product', 16) }) as HTMLInputElement;
    expect([tech.checked, product.checked]).toEqual([true, false]);
    const save = within(picker).getByRole('button', { name: W.departments.save });
    expect(save.getAttribute('aria-disabled')).toBe('true');
    expect(reasonOf(save)).toContain(W.departments.unchanged);
    press(save);
    expect(posts(worker, SCOPE)).toHaveLength(0);
    press(product);
    expect(save.getAttribute('aria-disabled')).toBeNull();
    press(save);
    await waitFor(() => expect(posts(worker, PREVIEW)).toHaveLength(2));
    expect(posts(worker, SCOPE).map((sent) => JSON.parse(String(sent.init.body)))).toEqual([{ kekaDepartmentIds: ['d-tech', 'd-prod'] }]);
  });

  it('says what an import did and who needs a look, and checks again', async () => {
    let imported = false;
    const after: PilotKekaPreviewReport = { ...REPORT, people: { ...REPORT.people, create: 0, update: 0, unchanged: 3, review: 0 }, items: [] };
    const worker = workerOf(
      () => (imported ? after : REPORT),
      on(KEKA_IMPORT_ENDPOINTS['API-413'], () => {
        imported = true;
        return RESULT;
      }),
    );
    await check(worker);
    press(within(card(W.heading)).getByRole('button', { name: W.import(3) }));
    const preview = card(W.heading);
    expect((await within(preview).findAllByText('Added 84, updated 3, 2 need a look')).length).toBeGreaterThan(0);
    expect(within(preview).getByRole('table', { name: W.lookCaption }).textContent).toContain(W.flags.rehire);
    expect(posts(worker, IMPORT).map((sent) => JSON.parse(String(sent.init.body)))).toEqual([{}]);
    // the check read after the import has nothing left: the button says why it waits
    await within(preview).findByText(W.noChanges);
    const button = within(preview).getByRole('button', { name: W.import(0) });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(reasonOf(button)).toContain(W.nothing);
    press(button);
    expect(posts(worker, IMPORT)).toHaveLength(1);
  });

  it('says to pick departments when none is in the pilot', async () => {
    const worker = workerOf(() => ({ ...REPORT, scope: [], items: [], people: { ...REPORT.people, create: 0, update: 0, review: 0 } }));
    const view = await open('/people?view=tree', worker, W.idle);
    expect(view).toBeTruthy();
    press(within(card(W.heading)).getByRole('button', { name: W.check }));
    expect(await within(card(W.heading)).findByText(W.noScope)).toBeTruthy();
    expect(within(card(W.departments.heading)).getAllByRole('checkbox')).toHaveLength(2);
  });

  it.each([
    ['keka_not_configured', "Keka isn't connected to this site yet."],
    ['keka_forbidden', "Keka refused the request. Check the API key's access in Keka."],
  ])('says %s in words', async (refusal, words) => {
    const worker = workerOf(undefined, on(KEKA_IMPORT_ENDPOINTS['API-403'], () => apiError('CONFLICT_STATE', 409, { refusal })));
    await open('/people?view=tree', worker, W.idle);
    press(within(card(W.heading)).getByRole('button', { name: W.check }));
    expect((await within(card(W.heading)).findAllByText(words)).length).toBeGreaterThan(0);
  });

  it('reads and writes nothing while viewing as someone, and says why', async () => {
    const session = { ...ADMIN, viewingAs: { displayName: 'HR Admin A', startedAt: new Date(Date.now() - 1000).toISOString(), expiresAt: new Date(Date.now() + 600_000).toISOString() } };
    const worker = workerOf(undefined, {}, session);
    await open('/people?view=tree', worker, W.viewOnly);
    const button = within(card(W.heading)).getByRole('button', { name: W.check });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    press(button);
    const importButton = within(card(W.heading)).getByRole('button', { name: W.import(0) });
    expect(importButton.getAttribute('aria-disabled')).toBe('true');
    press(importButton);
    expect([...posts(worker, PREVIEW), ...posts(worker, SCOPE), ...posts(worker, IMPORT)]).toHaveLength(0);
  });
});
