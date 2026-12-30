// @vitest-environment happy-dom
// The pilot's org tree through the fake Worker (pilot build): the tab and the tree's rows, one menu on each row, the header's one action,
// deactivating a person with who moves where, the same for a refusal, and a reporting-line change that sends only what changed.
// Synthetic people, named by role. The product is fixed before the app's modules run, as in sign-in/pilotPersonas.test.ts.
import { PILOT_ORG_ENDPOINTS, PILOT_OVERRIDE_REASON_MAX, type PilotOrgMemberNode, type PilotOrgTreeResponse, type PilotOrgUnitNode, WS_PEOPLE_ENDPOINTS } from '@pms/contracts/api';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { apiError, fakeId, on, signedIn, wsPerson } from '../../../testing/fakeWorker.ts';
import { PEOPLE, refusalText } from '../copy.ts';
import { adminRow, ADMIN, departmentsOf, DEPARTMENTS, main, open, posts, rosterOf, usePeopleTestSetup } from '../fixtures.ts';

vi.hoisted(() => {
  vi.stubEnv('MODE', 'staging');
  vi.stubEnv('VITE_PRODUCT', 'pilot');
});

usePeopleTestSetup();

const W = PEOPLE.tree;
const DEPT = { id: DEPARTMENTS[0]?.id ?? '', kind: 'department', name: 'Technology', parentId: null, head: null, memberCount: 4 } as const satisfies PilotOrgUnitNode;
const POD: PilotOrgUnitNode = { id: fakeId(500), kind: 'pod', name: 'Platform', parentId: DEPT.id, head: { id: fakeId(2), displayName: 'Tech Manager A' }, memberCount: 2 };
const member = (n: number, displayName: string, more: Partial<PilotOrgMemberNode> = {}): PilotOrgMemberNode => ({
  personId: fakeId(n),
  displayName,
  designation: 'Engineer',
  managerId: null,
  podId: null,
  isDepartmentHead: false,
  position: null,
  overrides: [],
  directReportCount: 0,
  hasKekaLink: false,
  podHeadMismatch: false,
  ...more,
});
const MEMBERS = [
  member(1, 'Tech Head', { designation: 'Head of Technology', isDepartmentHead: true, directReportCount: 2 }),
  member(2, 'Tech Manager A', { designation: 'Engineering manager', managerId: fakeId(1), podId: POD.id, directReportCount: 1 }),
  member(3, 'Tech Engineer A', { managerId: fakeId(2), podId: POD.id, overrides: [{ field: 'manager', setByName: 'HR Admin A', setAt: '2026-12-01T05:30:00.000Z', reason: null, kekaValue: null }] }),
  member(4, 'Tech Engineer B', { managerId: fakeId(1) }),
];
const TREE: PilotOrgTreeResponse = { companyRoot: null, department: DEPT, pods: [POD], positions: [], members: MEMBERS, unassignedIds: [], canManage: true };
/** The server's dry run, as the fake answers it: each report of the person with their manager, or nobody for a head. */
const planOf = ({ params }: { params: { personId: string } }) => {
  const subject = MEMBERS.find((m) => m.personId === params.personId);
  const parent = subject === undefined || subject.isDepartmentHead ? undefined : MEMBERS.find((m) => m.personId === subject.managerId);
  const items = MEMBERS.filter((m) => m.managerId === params.personId).map((m) => ({ personId: m.personId, displayName: m.displayName, newManagerId: parent?.personId ?? null, newManagerName: parent?.displayName ?? null }));
  return { kind: 'person' as const, subjectId: params.personId, items, shiftedCount: parent === undefined ? 0 : items.length, unassignedCount: parent === undefined ? items.length : 0, headsCleared: 0, movedUnits: 0, movedMembers: 0 };
};
const workerOf = (more: Record<string, never> | ReturnType<typeof on> = {}) => signedIn(ADMIN, { ...departmentsOf(), ...on(PILOT_ORG_ENDPOINTS['API-390'], () => TREE), ...on(PILOT_ORG_ENDPOINTS['API-400'], () => ({ items: [] })), ...on(PILOT_ORG_ENDPOINTS['API-401'], planOf), ...more });
/** The Undo button's accessible name says what it undoes, after the word shown. */
const UNDO = new RegExp(`^${W.moveConfirm.undo} moving `);
const menuOf = (name: string) => screen.getByRole('button', { name: W.actionsFor(name) });

describe('the pilot org tree', () => {
  it('draws the head, the pod with its head and the people as one tree, with one menu on each row and one action in the header', async () => {
    await open('/people?view=tree', workerOf(), 'Tech Head');
    expect(screen.getByRole('tab', { name: PEOPLE.tabs.tree })).toBeTruthy();
    expect(screen.getByRole('treegrid', { name: W.treeLabel })).toBeTruthy();
    const rows = within(main()).getAllByRole('row');
    expect(rows.map((row) => row.getAttribute('aria-level'))).toEqual(['1', '2', '3', '2']);
    expect(rows[1]?.textContent).toContain(W.podLine('Tech Manager A', 1));
    // the pod and the position are words in the line, never chips; the one chip is the line set by hand
    expect(rows[2]?.textContent).toContain(W.byHand([W.fields.manager]));
    expect(screen.getAllByRole('button', { name: new RegExp(`^${W.actions} for `) })).toHaveLength(4);
    expect(screen.getAllByRole('button', { name: PEOPLE.tree.addPod })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: PEOPLE.admin.add })).toBeNull();
    expect(document.body.textContent).not.toMatch(/slash/i);
  });

  it('deactivates a manager only after saying so, with who moves where, and sends nothing before', async () => {
    const worker = workerOf(on(PILOT_ORG_ENDPOINTS['API-399'], ({ params }) => ({ slashedPersonId: params.personId, reparentedCount: 1, newManagerId: fakeId(1), becameUnassigned: false, headsCleared: 0 })));
    await open('/people?view=tree', worker, 'Tech Head');
    act(() => fireEvent.click(menuOf('Platform')));
    act(() => fireEvent.click(screen.getByRole('menuitem', { name: W.deactivateHead('Tech Manager A') }))); // a pod's head is on the pod's row
    const dialog = await screen.findByRole('alertdialog', { name: W.deactivateConfirm.title('Tech Manager A') });
    expect(within(dialog).getByText(W.deactivateConfirm.body('Tech Manager A'))).toBeTruthy(); // deactivated and signed out, said first
    expect(await within(dialog).findByText(W.deactivateConfirm.movesUp(1, 'Tech Head'))).toBeTruthy();
    expect(within(dialog).getByText(W.move('Tech Engineer A', 'Tech Head'))).toBeTruthy();
    expect(posts(worker, `/api/v1/pilot/org/members/${fakeId(2)}/slash`)).toHaveLength(0);
    act(() => fireEvent.click(within(dialog).getByRole('button', { name: W.deactivateConfirm.confirm })));
    await waitFor(() => expect(posts(worker, `/api/v1/pilot/org/members/${fakeId(2)}/slash`)).toHaveLength(1));
    expect((await screen.findAllByText(W.toasts.deactivated('Tech Manager A', 1, false))).length).toBeGreaterThan(0);
  });

  it('lists each report of a department head as unassigned', async () => {
    await open('/people?view=tree', workerOf(), 'Tech Head');
    act(() => fireEvent.click(menuOf('Tech Head')));
    act(() => fireEvent.click(screen.getByRole('menuitem', { name: W.deactivate })));
    const dialog = await screen.findByRole('alertdialog', { name: W.deactivateConfirm.title('Tech Head') });
    expect(await within(dialog).findByText(W.deactivateConfirm.becomeUnassigned(2, true))).toBeTruthy();
    expect(within(dialog).getByText(W.move('Tech Manager A', null))).toBeTruthy();
  });

  it('keeps the confirmation open and says why when the server refuses', async () => {
    const worker = workerOf(on(PILOT_ORG_ENDPOINTS['API-399'], () => apiError('CONFLICT_STATE', 409, { refusal: 'last_admin' })));
    await open('/people?view=tree', worker, 'Tech Head');
    act(() => fireEvent.click(menuOf('Tech Engineer B')));
    act(() => fireEvent.click(screen.getByRole('menuitem', { name: W.deactivate })));
    const dialog = await screen.findByRole('alertdialog', { name: W.deactivateConfirm.title('Tech Engineer B') });
    act(() => fireEvent.click(within(dialog).getByRole('button', { name: W.deactivateConfirm.confirm })));
    expect(await within(dialog).findByText(refusalText('last_admin') ?? '')).toBeTruthy();
    expect(screen.getByRole('alertdialog', { name: W.deactivateConfirm.title('Tech Engineer B') })).toBeTruthy();
  });

  it('saves a reporting-line change with only the field that changed', async () => {
    const worker = workerOf(on(PILOT_ORG_ENDPOINTS['API-397'], () => ({ ok: true as const, overriddenFields: ['designation' as const] })));
    const { router } = await open('/people?view=tree', worker, 'Tech Head');
    act(() => fireEvent.click(menuOf('Tech Engineer B')));
    act(() => fireEvent.click(screen.getByRole('menuitem', { name: W.changeLine })));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ assign: fakeId(4) }));
    const drawer = await screen.findByRole('dialog', { name: W.assignDrawer.title('Tech Engineer B') });
    act(() => fireEvent.change(within(drawer).getByLabelText(W.assignDrawer.designation, { exact: false }), { target: { value: 'Staff engineer' } }));
    act(() => fireEvent.click(within(drawer).getByRole('button', { name: W.assignDrawer.save })));
    await waitFor(() => expect(posts(worker, `/api/v1/pilot/org/members/${fakeId(4)}/assign`)).toHaveLength(1));
    const sent = posts(worker, `/api/v1/pilot/org/members/${fakeId(4)}/assign`)[0];
    expect(JSON.parse(String(sent?.init.body))).toEqual({ designation: 'Staff engineer' });
  });

  it('removes a pod only after listing who moves where, from the server\'s plan', async () => {
    const worker = workerOf(
      on(PILOT_ORG_ENDPOINTS['API-402'], ({ params }) => ({ kind: 'pod' as const, subjectId: params.id, items: [{ personId: fakeId(3), displayName: 'Tech Engineer A', newManagerId: fakeId(1), newManagerName: 'Tech Head' }], shiftedCount: 1, unassignedCount: 0, headsCleared: 1, movedUnits: 0, movedMembers: 1 })),
    );
    await open('/people?view=tree', worker, 'Tech Head');
    act(() => fireEvent.click(menuOf('Platform')));
    act(() => fireEvent.click(screen.getByRole('menuitem', { name: W.removePod })));
    const dialog = await screen.findByRole('alertdialog', { name: W.removePodConfirm.title('Platform') });
    expect(await within(dialog).findByText(W.move('Tech Engineer A', 'Tech Head'))).toBeTruthy();
    expect(posts(worker, `/api/v1/pilot/org/pods/${POD.id}/delete`)).toHaveLength(0);
  });

  it('holds the lead and the list as bars with the button waiting until the server\'s plan is in, then words the plan alone', async () => {
    let answer: (value: ReturnType<typeof planOf>) => void = () => undefined;
    const held = new Promise<ReturnType<typeof planOf>>((resolve) => {
      answer = resolve;
    });
    await open('/people?view=tree', workerOf(on(PILOT_ORG_ENDPOINTS['API-401'], () => held)), 'Tech Head');
    act(() => fireEvent.click(menuOf('Tech Head')));
    act(() => fireEvent.click(screen.getByRole('menuitem', { name: W.deactivate })));
    const dialog = await screen.findByRole('alertdialog', { name: W.deactivateConfirm.title('Tech Head') });
    // two reports in the tree size two bars; no words yet, and the danger button waits
    const list = dialog.querySelector(`ul[aria-label="${W.moveListLabel}"]`);
    expect(list?.querySelectorAll('[data-component="skeleton-bar"]')).toHaveLength(2);
    expect(within(dialog).queryByText(W.deactivateConfirm.becomeUnassigned(2, true))).toBeNull();
    expect(within(dialog).getByRole('button', { name: W.deactivateConfirm.checking })).toBeTruthy(); // the danger button waits, named for why
    expect(within(dialog).queryByRole('button', { name: W.deactivateConfirm.confirm })).toBeNull();
    // the server knows one more report (in another department): its plan is what shows
    const plan = planOf({ params: { personId: fakeId(1) } });
    await act(async () => answer({ ...plan, items: [...plan.items, { personId: fakeId(9), displayName: 'Product Engineer C', newManagerId: null, newManagerName: null }], unassignedCount: 3 }));
    expect(await within(dialog).findByText(W.move('Product Engineer C', null))).toBeTruthy();
    expect(within(dialog).getByText(W.deactivateConfirm.becomeUnassigned(3, true))).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: W.deactivateConfirm.confirm })).toBeTruthy();
    expect(within(dialog).getByRole('list', { name: W.moveListLabel }).querySelectorAll('[data-component="skeleton-bar"]')).toHaveLength(0);
  });

  it('says the rule in words, and lets the admin go on, when the plan cannot be read', async () => {
    await open('/people?view=tree', workerOf(on(PILOT_ORG_ENDPOINTS['API-401'], () => apiError('INTERNAL', 500))), 'Tech Head');
    act(() => fireEvent.click(menuOf('Tech Head')));
    act(() => fireEvent.click(screen.getByRole('menuitem', { name: W.deactivate })));
    const dialog = await screen.findByRole('alertdialog', { name: W.deactivateConfirm.title('Tech Head') });
    expect(await within(dialog).findByText(W.deactivateConfirm.planFailed)).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: W.deactivateConfirm.confirm })).toBeTruthy();
  });

  it('asks the same question from People admin: who moves where for a department head, from the server\'s plan', async () => {
    const worker = workerOf({ ...rosterOf([adminRow(1, 'Tech Head'), adminRow(2, 'Tech Manager A')]) });
    await open('/people?view=admin', worker, 'Tech Head');
    const menus = screen.getAllByRole('button', { name: new RegExp(`^${PEOPLE.actions.menuLabel}: `) });
    act(() => fireEvent.click(menus[0] as HTMLElement));
    const item = await screen.findByRole('menuitem', { name: PEOPLE.actions.deactivate });
    act(() => fireEvent.click(item));
    const dialog = await screen.findByRole('alertdialog', { name: PEOPLE.actions.deactivateConfirm.title('Tech Head') });
    expect(await within(dialog).findByText(W.move('Tech Manager A', null))).toBeTruthy();
    expect(within(dialog).getByText(PEOPLE.actions.deactivateConfirm.body)).toBeTruthy();
    expect(posts(worker, `/api/v1/people/person/${fakeId(1)}/deactivate`)).toHaveLength(0);
  });

  it('keeps a manager from another department when only another field is saved', async () => {
    const away = member(5, 'Tech Engineer C', { managerId: fakeId(77), designation: 'Engineer' }); // the manager is not in this department's tree
    const tree: PilotOrgTreeResponse = { ...TREE, members: [...MEMBERS, away], unassignedIds: [away.personId] };
    const worker = workerOf({
      ...on(PILOT_ORG_ENDPOINTS['API-390'], () => tree),
      ...on(WS_PEOPLE_ENDPOINTS['API-303'], () => ({ person: wsPerson(77, 'Leadership Member A'), manager: null, directReports: [], reportCount: 1, state: 'active' as const })),
      ...on(PILOT_ORG_ENDPOINTS['API-397'], () => ({ ok: true as const, overriddenFields: ['designation' as const] })),
    });
    await open('/people?view=tree&assign=' + fakeId(5), worker, 'Tech Head');
    const drawer = await screen.findByRole('dialog', { name: W.assignDrawer.title('Tech Engineer C') });
    // the picker names the manager from the other department
    await waitFor(() => expect((within(drawer).getByRole('combobox', { name: W.assignDrawer.manager }) as HTMLInputElement).value).toBe('Leadership Member A'));
    act(() => fireEvent.change(within(drawer).getByLabelText(W.assignDrawer.designation, { exact: false }), { target: { value: 'Staff engineer' } }));
    act(() => fireEvent.click(within(drawer).getByRole('button', { name: W.assignDrawer.save })));
    await waitFor(() => expect(posts(worker, `/api/v1/pilot/org/members/${fakeId(5)}/assign`)).toHaveLength(1));
    expect(JSON.parse(String(posts(worker, `/api/v1/pilot/org/members/${fakeId(5)}/assign`)[0]?.init.body))).toEqual({ designation: 'Staff engineer' });
  });

  it('never sends a manager when the name is not known yet', async () => {
    const away = member(5, 'Tech Engineer C', { managerId: fakeId(77), designation: 'Engineer' });
    const tree: PilotOrgTreeResponse = { ...TREE, members: [...MEMBERS, away], unassignedIds: [away.personId] };
    const worker = workerOf({
      ...on(PILOT_ORG_ENDPOINTS['API-390'], () => tree),
      ...on(WS_PEOPLE_ENDPOINTS['API-303'], () => apiError('NOT_FOUND', 404)),
      ...on(PILOT_ORG_ENDPOINTS['API-397'], () => ({ ok: true as const, overriddenFields: ['designation' as const] })),
    });
    await open('/people?view=tree&assign=' + fakeId(5), worker, 'Tech Head');
    const drawer = await screen.findByRole('dialog', { name: W.assignDrawer.title('Tech Engineer C') });
    act(() => fireEvent.change(within(drawer).getByLabelText(W.assignDrawer.designation, { exact: false }), { target: { value: 'Staff engineer' } }));
    act(() => fireEvent.click(within(drawer).getByRole('button', { name: W.assignDrawer.save })));
    await waitFor(() => expect(posts(worker, `/api/v1/pilot/org/members/${fakeId(5)}/assign`)).toHaveLength(1));
    expect(JSON.parse(String(posts(worker, `/api/v1/pilot/org/members/${fakeId(5)}/assign`)[0]?.init.body))).toEqual({ designation: 'Staff engineer' });
  });

  it('puts a refusal on its field in words, and shows who set a line by hand and why', async () => {
    const held = member(5, 'Tech Engineer C', { managerId: fakeId(1), overrides: [{ field: 'position', setByName: 'HR Admin A', setAt: '2026-12-01T05:30:00.000Z', reason: 'Stays with C until the migration ships', kekaValue: null }] });
    const tree: PilotOrgTreeResponse = { ...TREE, members: [...MEMBERS, held] };
    const worker = workerOf({ ...on(PILOT_ORG_ENDPOINTS['API-390'], () => tree), ...on(PILOT_ORG_ENDPOINTS['API-397'], () => apiError('VALIDATION_FAILED', 400, { fields: ['managerId'] })) });
    await open('/people?view=tree&assign=' + fakeId(5), worker, 'Tech Head');
    const drawer = await screen.findByRole('dialog', { name: W.assignDrawer.title('Tech Engineer C') });
    expect(within(drawer).getByText(/Stays with C until the migration ships/)).toBeTruthy();
    act(() => fireEvent.change(within(drawer).getByLabelText(W.assignDrawer.designation, { exact: false }), { target: { value: 'Staff engineer' } }));
    act(() => fireEvent.click(within(drawer).getByRole('button', { name: W.assignDrawer.save })));
    expect(await within(drawer).findByText(W.assignDrawer.errors.manager)).toBeTruthy();
  });

  it('asks before it archives a position, saying how many people hold it', async () => {
    const position = { id: fakeId(700), departmentId: DEPT.id, name: 'Engineer', tier: 2, description: null, metadata: {}, archived: false, assignedCount: 4, version: 1 };
    const worker = workerOf({
      ...on(PILOT_ORG_ENDPOINTS['API-394'], () => ({ items: [position, { ...position, id: fakeId(701), name: 'Intern', archived: true, assignedCount: 0 }] })),
      ...on(PILOT_ORG_ENDPOINTS['API-396'], () => ({ position: { ...position, archived: true, version: 2 } })),
    });
    await open('/people?view=tree', worker, 'Tech Head');
    const actions = await screen.findByRole('button', { name: W.positions.actionsFor('Engineer') });
    act(() => fireEvent.click(actions));
    act(() => fireEvent.click(screen.getByRole('menuitem', { name: W.positions.archive })));
    const dialog = await screen.findByRole('alertdialog', { name: W.positions.archiveConfirm.title('Engineer') });
    expect(within(dialog).getByText(W.positions.archiveConfirm.body(4))).toBeTruthy();
    expect(posts(worker, `/api/v1/pilot/org/positions/${position.id}/update`)).toHaveLength(0);
    // the archived one is in the card, so it can be restored
    expect(screen.getAllByText(`Intern · ${W.positions.archived}`).length).toBeGreaterThan(0);
  });

  it('asks for a change before it saves one', async () => {
    const worker = workerOf();
    await open('/people?view=tree&assign=' + fakeId(4), worker, 'Tech Head');
    const drawer = await screen.findByRole('dialog', { name: W.assignDrawer.title('Tech Engineer B') });
    act(() => fireEvent.click(within(drawer).getByRole('button', { name: W.assignDrawer.save })));
    expect(await within(drawer).findByText(W.assignDrawer.errors.nothing)).toBeTruthy();
    expect(posts(worker, `/api/v1/pilot/org/members/${fakeId(4)}/assign`)).toHaveLength(0);
  });
});

describe('the pilot org tree: drag to move', () => {
  // the tree's own keyboard drag, as a person without a pointer does it: the handle, then the row to drop on, then Enter
  const frame = async (): Promise<void> => {
    await act(async () => {
      await new Promise((done) => setTimeout(done, 50));
    });
  };
  const handle = (name: string): HTMLElement | null => screen.queryByRole('button', { name: `Drag ${name}` });
  const lift = async (name: string): Promise<void> => {
    const button = handle(name) as HTMLElement;
    act(() => button.focus());
    act(() => void fireEvent.click(button));
    await frame();
  };
  const targets = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="button"][aria-label^="Drop on"]')];
  const dropOn = async (name: string): Promise<void> => {
    const target = targets().find((el) => el.getAttribute('aria-label') === `Drop on ${name}`) as HTMLElement;
    act(() => target.focus());
    act(() => void fireEvent.click(target));
    await frame();
  };
  const assignUrl = (n: number): string => `/api/v1/pilot/org/members/${fakeId(n)}/assign`;
  const bodies = (worker: ReturnType<typeof workerOf>, url: string): unknown[] => posts(worker, url).map((post) => JSON.parse(String(post.init.body)));
  const assigns = () => on(PILOT_ORG_ENDPOINTS['API-397'], () => ({ ok: true as const, overriddenFields: ['manager' as const] }));
  const resets = () => on(PILOT_ORG_ENDPOINTS['API-398'], () => ({ ok: true as const, appliedKeka: false }));

  it('asks before it moves anyone, sends the new manager alone, and Undo puts the old one back without pinning the line', async () => {
    const worker = workerOf({ ...assigns(), ...resets() });
    await open('/people?view=tree', worker, 'Tech Head');
    await lift('Tech Engineer B');
    await dropOn('Tech Engineer A');
    const dialog = await screen.findByRole('alertdialog', { name: W.moveConfirm.title('Tech Engineer B', 'Tech Engineer A') });
    expect(within(dialog).getByText(W.moveConfirm.body('Tech Engineer A'))).toBeTruthy();
    expect(posts(worker, assignUrl(4))).toHaveLength(0);
    act(() => void fireEvent.click(within(dialog).getByRole('button', { name: W.moveConfirm.confirm })));
    await waitFor(() => expect(bodies(worker, assignUrl(4))).toEqual([{ managerId: fakeId(3) }]));
    expect((await screen.findAllByText(W.toasts.moved('Tech Engineer B', 'Tech Engineer A'))).length).toBeGreaterThan(0);
    act(() => void fireEvent.click(screen.getByRole('button', { name: UNDO })));
    await waitFor(() => expect(bodies(worker, assignUrl(4))).toEqual([{ managerId: fakeId(3) }, { managerId: fakeId(1) }]));
    await waitFor(() => expect(bodies(worker, `/api/v1/pilot/org/members/${fakeId(4)}/overrides/reset`)).toEqual([{ field: 'manager', applyKeka: false }]));
    expect((await screen.findAllByText(W.toasts.moveUndone('Tech Engineer B', 'Tech Head'))).length).toBeGreaterThan(0);
  });

  it('keeps a line that was already set by hand that way on Undo, and sends the reason typed', async () => {
    const worker = workerOf({ ...assigns(), ...resets() });
    await open('/people?view=tree', worker, 'Tech Head');
    await lift('Tech Engineer A'); // their manager is set by hand
    await dropOn('Tech Engineer B');
    const dialog = await screen.findByRole('alertdialog', { name: W.moveConfirm.title('Tech Engineer A', 'Tech Engineer B') });
    expect(within(dialog).getByText(W.moveConfirm.staysInPod('Platform'))).toBeTruthy();
    act(() => void fireEvent.change(within(dialog).getByLabelText(W.assignDrawer.reason, { exact: false }), { target: { value: ' Reorganisation ' } }));
    act(() => void fireEvent.click(within(dialog).getByRole('button', { name: W.moveConfirm.confirm })));
    await waitFor(() => expect(bodies(worker, assignUrl(3))).toEqual([{ managerId: fakeId(4), overrideReason: 'Reorganisation' }]));
    const undo = await screen.findByRole('button', { name: UNDO });
    act(() => void fireEvent.click(undo));
    await waitFor(() => expect(bodies(worker, assignUrl(3))).toHaveLength(2));
    expect(bodies(worker, assignUrl(3))[1]).toEqual({ managerId: fakeId(2) });
    expect((await screen.findAllByText(W.toasts.moveUndone('Tech Engineer A', 'Tech Manager A'))).length).toBeGreaterThan(0);
    expect(posts(worker, `/api/v1/pilot/org/members/${fakeId(3)}/overrides/reset`)).toHaveLength(0);
  });

  it('Undo gives someone who had no manager none again', async () => {
    const lone = { ...TREE, members: [...MEMBERS, member(5, 'Tech Engineer C')] };
    const worker = signedIn(ADMIN, { ...departmentsOf(), ...on(PILOT_ORG_ENDPOINTS['API-390'], () => lone), ...on(PILOT_ORG_ENDPOINTS['API-400'], () => ({ items: [] })), ...assigns(), ...resets() });
    await open('/people?view=tree', worker, 'Tech Head');
    await lift('Tech Engineer C');
    await dropOn('Tech Engineer B');
    const dialog = await screen.findByRole('alertdialog', { name: W.moveConfirm.title('Tech Engineer C', 'Tech Engineer B') });
    act(() => void fireEvent.click(within(dialog).getByRole('button', { name: W.moveConfirm.confirm })));
    const undo = await screen.findByRole('button', { name: UNDO });
    act(() => void fireEvent.click(undo));
    await waitFor(() => expect(bodies(worker, assignUrl(5))).toEqual([{ managerId: fakeId(4) }, { managerId: null }]));
    expect((await screen.findAllByText(W.toasts.moveUndone('Tech Engineer C', null))).length).toBeGreaterThan(0);
  });

  /** Moves `name` onto `onto` and confirms. */
  const moveOnto = async (name: string, onto: string): Promise<void> => {
    await lift(name);
    await dropOn(onto);
    const dialog = await screen.findByRole('alertdialog', { name: W.moveConfirm.title(name, onto) });
    act(() => void fireEvent.click(within(dialog).getByRole('button', { name: W.moveConfirm.confirm })));
  };
  const pressUndo = async (): Promise<void> => {
    const undo = await screen.findByRole('button', { name: UNDO });
    act(() => void fireEvent.click(undo));
  };

  it('names the Undo button after what it undoes, with the word shown first', async () => {
    await open('/people?view=tree', workerOf({ ...assigns(), ...resets() }), 'Tech Head');
    await moveOnto('Tech Engineer B', 'Tech Engineer A');
    const undo = await screen.findByRole('button', { name: W.moveConfirm.undoName('Tech Engineer B', 'Tech Engineer A') });
    expect(undo.textContent).toBe(W.moveConfirm.undo);
    expect(W.moveConfirm.undoName('X', 'Y').startsWith(W.moveConfirm.undo)).toBe(true);
  });

  it('names nobody after Undo when the previous manager is not in this tree', async () => {
    const outside = { ...TREE, members: [...MEMBERS, member(5, 'Tech Engineer C', { managerId: fakeId(900) })] };
    const worker = signedIn(ADMIN, { ...departmentsOf(), ...on(PILOT_ORG_ENDPOINTS['API-390'], () => outside), ...on(PILOT_ORG_ENDPOINTS['API-400'], () => ({ items: [] })), ...assigns(), ...resets() });
    await open('/people?view=tree', worker, 'Tech Head');
    await moveOnto('Tech Engineer C', 'Tech Engineer B');
    await pressUndo();
    await waitFor(() => expect(bodies(worker, assignUrl(5))).toEqual([{ managerId: fakeId(4) }, { managerId: fakeId(900) }]));
    expect((await screen.findAllByText(W.toasts.moveUndone('Tech Engineer C', null))).length).toBeGreaterThan(0);
  });

  it('holds the question while the move is on its way: it says so, and Escape does not close it', async () => {
    let answer: () => void = () => undefined;
    const held = new Promise<{ ok: true; overriddenFields: 'manager'[] }>((resolve) => {
      answer = () => resolve({ ok: true, overriddenFields: ['manager'] });
    });
    await open('/people?view=tree', workerOf(on(PILOT_ORG_ENDPOINTS['API-397'], () => held)), 'Tech Head');
    const asked = { name: W.moveConfirm.title('Tech Engineer B', 'Tech Engineer A') };
    const escape = (): void => act(() => void fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }));
    // before anything is sent Escape closes it, so the same key below does reach the question
    await lift('Tech Engineer B');
    await dropOn('Tech Engineer A');
    await screen.findByRole('alertdialog', asked);
    escape();
    await waitFor(() => expect(screen.queryByRole('alertdialog', asked)).toBeNull());
    await moveOnto('Tech Engineer B', 'Tech Engineer A');
    const dialog = screen.getByRole('alertdialog', asked);
    expect((await within(dialog).findAllByText(W.moveConfirm.working)).length).toBeGreaterThan(0);
    escape();
    await frame();
    expect(screen.getByRole('alertdialog', asked)).toBeTruthy();
    act(() => answer());
    // by name: the toast that follows is an alertdialog too
    await waitFor(() => expect(screen.queryByRole('alertdialog', asked)).toBeNull());
  });

  it('refuses a reason over the limit before anything is sent', async () => {
    const worker = workerOf(assigns());
    await open('/people?view=tree', worker, 'Tech Head');
    await lift('Tech Engineer B');
    await dropOn('Tech Engineer A');
    const dialog = await screen.findByRole('alertdialog', { name: W.moveConfirm.title('Tech Engineer B', 'Tech Engineer A') });
    act(() => void fireEvent.change(within(dialog).getByLabelText(W.assignDrawer.reason, { exact: false }), { target: { value: 'x'.repeat(PILOT_OVERRIDE_REASON_MAX + 1) } }));
    act(() => void fireEvent.click(within(dialog).getByRole('button', { name: W.moveConfirm.confirm })));
    expect(await within(dialog).findByText(W.assignDrawer.errors.long(PILOT_OVERRIDE_REASON_MAX))).toBeTruthy();
    expect(posts(worker, assignUrl(4))).toHaveLength(0);
  });

  describe('says how to finish by hand when Undo cannot', () => {
    // the first move succeeds; `fails` says which write of the Undo is then refused
    const moveAndUndo = async (fails: 'assign' | 'reset'): Promise<ReturnType<typeof workerOf>> => {
      let assigned = 0;
      const refused = (field: string) => apiError('VALIDATION_FAILED', 400, { fields: [field] });
      const worker = workerOf({
        ...on(PILOT_ORG_ENDPOINTS['API-397'], () => (++assigned === 2 && fails === 'assign' ? refused('managerId') : { ok: true as const, overriddenFields: ['manager' as const] })),
        ...on(PILOT_ORG_ENDPOINTS['API-398'], () => refused('field')),
      });
      await open('/people?view=tree', worker, 'Tech Head');
      await lift('Tech Engineer B');
      await dropOn('Tech Engineer A');
      const dialog = await screen.findByRole('alertdialog', { name: W.moveConfirm.title('Tech Engineer B', 'Tech Engineer A') });
      act(() => void fireEvent.click(within(dialog).getByRole('button', { name: W.moveConfirm.confirm })));
      const undo = await screen.findByRole('button', { name: UNDO });
      act(() => void fireEvent.click(undo));
      return worker;
    };

    it('when the move back is refused', async () => {
      const worker = await moveAndUndo('assign');
      expect((await screen.findAllByText(W.toasts.undoFailed('Tech Engineer B'))).length).toBeGreaterThan(0);
      expect(W.toasts.undoFailed('X')).toContain(W.changeLine);
      // the line never moved back, so the mark that holds it where it is stays
      expect(posts(worker, `/api/v1/pilot/org/members/${fakeId(4)}/overrides/reset`)).toHaveLength(0);
    });

    it('when the hand-set mark cannot be cleared', async () => {
      await moveAndUndo('reset');
      expect((await screen.findAllByText(W.toasts.stillByHand('Tech Engineer B', 'Tech Head'))).length).toBeGreaterThan(0);
      expect(W.toasts.stillByHand('X', 'Y')).toContain('set their manager');
      expect(W.toasts.stillByHand('X', 'Y')).toContain("row's menu");
    });
  });

  it('offers no row below the person, writes nothing on Keep, and shows a refusal inside the question', async () => {
    const worker = workerOf(on(PILOT_ORG_ENDPOINTS['API-397'], () => apiError('VALIDATION_FAILED', 400, { fields: ['managerId'] })));
    await open('/people?view=tree', worker, 'Tech Head');
    await lift('Tech Head'); // everyone here is below the head
    expect(targets()).toHaveLength(0);
    act(() => void fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }));
    await frame();
    await lift('Tech Engineer B');
    await dropOn('Tech Engineer A');
    let dialog = await screen.findByRole('alertdialog', { name: W.moveConfirm.title('Tech Engineer B', 'Tech Engineer A') });
    act(() => void fireEvent.click(within(dialog).getByRole('button', { name: W.moveConfirm.keep })));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(posts(worker, assignUrl(4))).toHaveLength(0);
    await lift('Tech Engineer B');
    await dropOn('Tech Engineer A');
    dialog = await screen.findByRole('alertdialog', { name: W.moveConfirm.title('Tech Engineer B', 'Tech Engineer A') });
    act(() => void fireEvent.click(within(dialog).getByRole('button', { name: W.moveConfirm.confirm })));
    expect(await within(dialog).findByText(W.assignDrawer.errors.manager)).toBeTruthy();
    expect(screen.queryByRole('button', { name: UNDO })).toBeNull();
  });

  it('has no drag at all for an admin viewing as someone else', async () => {
    const session = { ...ADMIN, viewingAs: { displayName: 'HR Admin A', startedAt: new Date(Date.now() - 1000).toISOString(), expiresAt: new Date(Date.now() + 600_000).toISOString() } };
    const viewing = signedIn(session, { ...departmentsOf(), ...on(PILOT_ORG_ENDPOINTS['API-390'], () => TREE), ...on(PILOT_ORG_ENDPOINTS['API-400'], () => ({ items: [] })) });
    await open('/people?view=tree', viewing, 'Tech Head');
    expect(screen.getByRole('treegrid', { name: W.treeLabel })).toBeTruthy();
    expect(handle('Tech Engineer B')).toBeNull();
  });

  it('has no handle when the server says the tree cannot be managed', async () => {
    await open('/people?view=tree', workerOf(on(PILOT_ORG_ENDPOINTS['API-390'], () => ({ ...TREE, canManage: false }))), 'Tech Head');
    expect(handle('Tech Engineer B')).toBeNull();
  });
});
