// @vitest-environment happy-dom
// The Keka import on the org tree through the fake Worker (pilot build): nothing is read until asked; the departments in the pilot and
// their save; the check's table; the import and its result; what is disabled and why; and view-as. Synthetic people, named by role.
import { PILOT_KEKA_ENDPOINTS, PILOT_ORG_ENDPOINTS, type PilotKekaImportResult, type PilotKekaSyncItem, type PilotKekaSyncReport } from '@pms/contracts/api';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { apiError, fakeId, on, signedIn } from '../../../testing/fakeWorker.ts';
import { PEOPLE } from '../copy.ts';
import { ADMIN, DEPARTMENTS, departmentsOf, main, open, posts, usePeopleTestSetup } from '../fixtures.ts';
import { OrgTreeSkeleton } from './OrgTreeSkeleton.tsx';
import { KEKA_MISMATCH_WORDS, matchingLines } from './kekaWords.ts';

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
  writes: action === 'create' || action === 'update' || action === 'link',
  ...more,
});
const REPORT: PilotKekaSyncReport = {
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
  matching: [
    { kind: 'email_matches_code_differs', count: 2 },
    { kind: 'no_company_code_in_keka', count: 1 },
  ],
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

const workerOf = (report: () => PilotKekaSyncReport = () => REPORT, more: ReturnType<typeof on> = {}, session: Parameters<typeof signedIn>[0] = ADMIN) =>
  signedIn(session, {
    ...departmentsOf([]),
    ...on(PILOT_ORG_ENDPOINTS['API-400'], () => ({ items: [] })),
    ...on(PILOT_KEKA_ENDPOINTS['API-403'], report),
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
    for (const line of matchingLines(REPORT)) expect(within(preview).getByText(line)).toBeTruthy(); // each mismatch case, counted
    expect(matchingLines(REPORT)).toEqual([`2 people: ${KEKA_MISMATCH_WORDS.email_matches_code_differs}`, `1 person: ${KEKA_MISMATCH_WORDS.no_company_code_in_keka}`]);
    const people = within(preview).getByRole('table', { name: W.peopleCaption });
    const names = within(people).getAllByRole('rowheader').map((cell) => cell.textContent ?? '');
    expect(names[0]).toContain('Tech Engineer C'); // those who need a look come first
    expect(people.textContent).toContain('Update: department and manager');
    expect(people.textContent).toContain(`${W.flags.left_pilot_scope} ${W.otherFlag}`);
    expect(within(preview).getByRole('button', { name: W.import(2) }).getAttribute('aria-disabled')).toBeNull();
  });

  it('saves exactly the ticks, reads Keka no more by itself, and holds the import until checked again', async () => {
    const worker = workerOf(
      () => REPORT,
      on(PILOT_KEKA_ENDPOINTS['API-412'], () => ({ departments: [] })),
    );
    await check(worker);
    const picker = card(W.departments.heading);
    const box = (name: string, working: number) => within(picker).getByRole('checkbox', { name: W.departments.choice(name, working) }) as HTMLInputElement;
    const [tech, product] = [box('Tech & Engineering', 42), box('Product', 16)];
    expect([tech.checked, product.checked]).toEqual([true, false]);
    const save = within(picker).getByRole('button', { name: W.departments.save });
    expect(save.getAttribute('aria-disabled')).toBe('true');
    expect(reasonOf(save)).toContain(W.departments.unchanged);
    press(save);
    expect(posts(worker, SCOPE)).toHaveLength(0);
    press(product);
    expect(save.getAttribute('aria-disabled')).toBeNull();
    press(save);
    const preview = card(W.heading);
    await within(preview).findByText(W.savedSince);
    expect(posts(worker, SCOPE).map((sent) => JSON.parse(String(sent.init.body)))).toEqual([{ kekaDepartmentIds: ['d-tech', 'd-prod'] }]);
    expect(posts(worker, PREVIEW)).toHaveLength(1);
    // the ticks stay as saved, with nothing left to save, and the import waits for a new check
    expect([tech.checked, product.checked]).toEqual([true, true]);
    expect(reasonOf(save)).toContain(W.departments.unchanged);
    const importing = within(preview).getByRole('button', { name: W.import(0) });
    expect(reasonOf(importing)).toContain(W.checkAgainFirst);
    press(importing);
    expect(posts(worker, IMPORT)).toHaveLength(0);
    press(within(preview).getByRole('button', { name: W.checkAgain }));
    await within(preview).findByRole('table', { name: W.caption });
    expect(posts(worker, PREVIEW)).toHaveLength(2);
  });

  it('says what an import did and lists who needs a look once, without reading Keka again', async () => {
    let imported = false;
    const after: PilotKekaSyncReport = { ...REPORT, people: { ...REPORT.people, create: 0, update: 0, unchanged: 3, review: 0 }, items: [] };
    const worker = workerOf(
      () => (imported ? after : REPORT),
      on(PILOT_KEKA_ENDPOINTS['API-413'], () => {
        imported = true;
        return RESULT;
      }),
    );
    await check(worker);
    press(within(card(W.heading)).getByRole('button', { name: W.import(2) }));
    const preview = card(W.heading);
    expect((await within(preview).findAllByText('Added 84, updated 3, 2 need a look')).length).toBeGreaterThan(0);
    expect(within(preview).getByRole('table', { name: W.lookCaption }).textContent).toContain(W.flags.rehire);
    expect(within(preview).queryByRole('table', { name: W.peopleCaption })).toBeNull();
    expect(within(preview).getByRole('table', { name: W.caption })).toBeTruthy();
    expect(posts(worker, IMPORT).map((sent) => JSON.parse(String(sent.init.body)))).toEqual([{}]);
    expect(posts(worker, PREVIEW)).toHaveLength(1);
    const button = within(preview).getByRole('button', { name: W.import(0) });
    await waitFor(() => expect(reasonOf(button)).toContain(W.checkAgainFirst));
    press(button);
    expect(posts(worker, IMPORT)).toHaveLength(1);
    // the next check takes the result's place
    press(within(preview).getByRole('button', { name: W.checkAgain }));
    await within(preview).findByText(W.noChanges);
    expect(within(preview).queryByText('Added 84, updated 3, 2 need a look')).toBeNull();
    expect(reasonOf(button)).toContain(W.nothing);
  });

  it('holds the import over a check that could not be read again', async () => {
    let up = true;
    const worker = workerOf(undefined, on(PILOT_KEKA_ENDPOINTS['API-403'], () => (up ? REPORT : apiError('UPSTREAM_UNAVAILABLE', 502))));
    await check(worker);
    up = false;
    const preview = card(W.heading);
    press(within(preview).getByRole('button', { name: W.checkAgain }));
    expect((await within(preview).findAllByText(W.stale)).length).toBeGreaterThan(0);
    const button = within(preview).getByRole('button', { name: W.import(2) });
    expect(reasonOf(button)).toContain(W.checkAgainFirst);
    press(button);
    expect(posts(worker, IMPORT)).toHaveLength(0);
  });

  it('says to wait when Keka does not answer a check', async () => {
    const worker = workerOf(undefined, on(PILOT_KEKA_ENDPOINTS['API-403'], () => apiError('UPSTREAM_UNAVAILABLE', 502, { keka: 'rate_limited' })));
    await open('/people?view=tree', worker, W.idle);
    press(within(card(W.heading)).getByRole('button', { name: W.check }));
    expect((await within(card(W.heading)).findAllByText(W.failed)).length).toBeGreaterThan(0);
  });

  it('says an import did not finish, and holds the next one until a check', async () => {
    const worker = workerOf(undefined, on(PILOT_KEKA_ENDPOINTS['API-413'], () => apiError('UPSTREAM_UNAVAILABLE', 502, { keka: 'rate_limited' })));
    await check(worker);
    const preview = card(W.heading);
    press(within(preview).getByRole('button', { name: W.import(2) }));
    expect((await within(preview).findAllByText(W.importFailed)).length).toBeGreaterThan(0);
    expect(reasonOf(within(preview).getByRole('button', { name: W.import(2) }))).toContain(W.checkAgainFirst);
  });

  it('says how many failed, and that the counts are partial', async () => {
    const worker = workerOf(
      () => ({ ...REPORT, truncated: true }),
      on(PILOT_KEKA_ENDPOINTS['API-413'], () => ({ ...RESULT, failed: 1 })),
    );
    await check(worker);
    const preview = card(W.heading);
    expect(within(preview).getByText(W.partial)).toBeTruthy();
    press(within(preview).getByRole('button', { name: W.import(2) }));
    expect((await within(preview).findAllByText('Added 84, updated 3, 2 need a look, 1 failed')).length).toBeGreaterThan(0);
  });

  it('says why a save was refused, and holds more than 20 departments', async () => {
    const many = Array.from({ length: 21 }, (_, i) => ({ kekaId: `d-${i}`, name: `Department ${i}`, working: 1 }));
    const worker = workerOf(() => ({ ...REPORT, choices: many }), on(PILOT_KEKA_ENDPOINTS['API-412'], () => apiError('CONFLICT_STATE', 409, { refusal: 'keka_department_unknown' })));
    await check(worker);
    const picker = card(W.departments.heading);
    const boxes = within(picker).getAllByRole('checkbox');
    press(boxes[0]!);
    press(within(picker).getByRole('button', { name: W.departments.save }));
    expect((await within(picker).findAllByText('Keka no longer lists one of those departments. Check Keka again.')).length).toBeGreaterThan(0);
    for (const b of boxes.slice(1)) press(b);
    expect(reasonOf(within(picker).getByRole('button', { name: W.departments.save }))).toContain(W.departments.tooMany);
  });

  it('draws its empty states as a placeholder under one line', async () => {
    const worker = workerOf(() => ({ ...REPORT, choices: [] }));
    await open('/people?view=tree', worker, W.idle);
    for (const heading of [W.departments.heading, W.heading]) expect(card(heading).querySelector('[data-component="empty-body"]'), heading).toBeTruthy();
    press(within(card(W.heading)).getByRole('button', { name: W.check }));
    expect(await within(card(W.departments.heading)).findByText(W.departments.none)).toBeTruthy();
    expect(card(W.departments.heading).querySelector('[data-component="empty-body"]')).toBeTruthy();
  });

  it('keeps the one filled button for the page header beside a real tree', async () => {
    const [first] = DEPARTMENTS;
    const tree = { companyRoot: null, department: { id: first!.id, kind: 'department' as const, name: first!.name, parentId: null, head: null, memberCount: 0 }, pods: [], positions: [], members: [], unassignedIds: [], canManage: true };
    const worker = workerOf(undefined, { ...departmentsOf(), ...on(PILOT_ORG_ENDPOINTS['API-390'], () => tree), ...on(PILOT_ORG_ENDPOINTS['API-394'], () => ({ items: [] })) });
    await check(worker);
    expect(main().querySelectorAll('[data-component="button"][data-variant="primary"]')).toHaveLength(1);
  });

  it('keeps the same rows from loading to loaded with no department, so the Keka cards do not move', async () => {
    const boxes = (root: ParentNode) => [...root.querySelectorAll('[data-component="toolbar"], [data-height]')].map((el) => `${el.getAttribute('data-component') ?? 'row'}:${el.getAttribute('data-height') ?? ''}:${el.getAttribute('data-columns') ?? ''}`);
    const skeleton = render(createElement(OrgTreeSkeleton, { departments: [] }));
    const loading = boxes(skeleton.container);
    skeleton.unmount();
    await open('/people?view=tree', workerOf(), W.idle);
    expect(boxes(main())).toEqual(loading);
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
    const worker = workerOf(undefined, on(PILOT_KEKA_ENDPOINTS['API-403'], () => apiError('CONFLICT_STATE', 409, { refusal })));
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
