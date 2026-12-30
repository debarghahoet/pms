// @vitest-environment happy-dom
// People through the fake Worker: the directory for everyone (loaded, empty, failed, searched), a person's details by
// their address, the admin table with its states and row actions, adding one person (success and refusal), deactivating
// with a confirmation, adding several from a file, the departments, a person's own page, view-only and the skeleton.
// Synthetic people, named by role.
import { WS_PEOPLE_ENDPOINTS, type WsPeopleAdminRow, type WsPeopleDepartment, type WsPeoplePerson } from '@pms/contracts/api';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PAGE_STATES } from '../../shared/copy.ts';
import { openApp } from '../../testing/app.ts';
import { expectOneLineRows } from '../../testing/oneLine.ts';
import { apiError, fakeId, on, signedIn, wsPerson } from '../../testing/fakeWorker.ts';
import { BULK_REQUESTS_PER_MINUTE, BULK_RETRY_WAIT_MS } from './bulk/pacing.ts';
import { invitationMessage, PEOPLE, refusalText, testEmailFailure } from './copy.ts';
import { ADMIN, adminRow, AT, DEPARTMENTS, departmentsOf, directoryOf, main, OPS, open, PEOPLE_CARDS, posts, press, reads, ROSTER, rosterOf, TECH, usePeopleTestSetup } from './fixtures.ts';

usePeopleTestSetup();

/** The row menus of the admin table: a quiet round button for each person, named "Actions: <name>". */
const rowMenus = () => screen.getAllByRole('button', { name: new RegExp(`^${PEOPLE.actions.menuLabel}: `) });
/** Opens the table card's own menu, where the test email is. */
const openCardMenu = () => act(() => fireEvent.click(screen.getByRole('button', { name: PEOPLE.cards.more })));
/** Chooses "Send a test email" from the card's menu. */
async function sendTestEmail(): Promise<void> {
  openCardMenu();
  const item = await screen.findByRole('menuitem', { name: PEOPLE.admin.testEmail.action });
  act(() => fireEvent.click(item));
}

describe('People: the directory', () => {
  it('shows everyone the people, each with their designation, department and manager, and no address', async () => {
    const worker = signedIn({}, { ...directoryOf(PEOPLE_CARDS), ...departmentsOf() });
    await open('/people', worker);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(PEOPLE.title);
    expect(document.title).toBe('People · PMS');
    const table = within(main()).getByRole('table', { name: PEOPLE.directory.caption });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Tech Manager A'),
      expect.stringContaining('Tech Engineer A'),
      expect.stringContaining('Tech Engineer B'),
    ]);
    expect(within(rows[1] as HTMLElement).getByText('Engineer')).toBeTruthy(); // the designation is a column of its own: the directory is for comparing it
    expect(within(rows[1] as HTMLElement).getByText('Technology')).toBeTruthy();
    expect(expectOneLineRows(table)).toHaveLength(3); // one line a row, 44 high (every table's rows are 44)
    expect(table.closest<HTMLElement>('[data-component="data-table"]')?.dataset['density']).toBe('regular');
    expect(within(rows[2] as HTMLElement).getByText(PEOPLE.noDepartment)).toBeTruthy();
    expect(main().textContent).not.toContain('@synthetic.example');
    // not an admin: no tabs, no add button, and the tour's landmarks all on screen
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByRole('button', { name: PEOPLE.admin.add })).toBeNull();
    for (const landmark of ['people.primary', 'people.views', 'people.list']) expect(document.querySelector(`[data-tour="${landmark}"]`), landmark).not.toBeNull();
  });

  it('searches by name after a pause, keeping the search in the address', async () => {
    const seen: (string | undefined)[] = [];
    const worker = signedIn({}, { ...directoryOf(PEOPLE_CARDS, (q) => seen.push(q)), ...departmentsOf() });
    const { router } = await open('/people', worker);
    const search = screen.getByRole('searchbox', { name: PEOPLE.filters.search });
    act(() => fireEvent.change(search, { target: { value: 'engineer b' } }));
    expect(seen).toEqual([undefined]); // nothing is sent for the typing itself
    await act(() => vi.advanceTimersByTimeAsync(300));
    await waitFor(() => expect(screen.queryByText('Tech Engineer A')).toBeNull());
    expect(screen.getByText('Tech Engineer B')).toBeTruthy();
    expect(seen.at(-1)).toBe('engineer b');
    expect(router.state.location.search).toMatchObject({ q: 'engineer b' });
    expect(reads(worker, '/api/v1/people/departments')).toBe(1); // the page's own read is not repeated for a search
  });

  it('says nobody matches, with one action that clears the filters', async () => {
    const worker = signedIn({}, { ...directoryOf(PEOPLE_CARDS), ...departmentsOf() });
    await open('/people?q=zzz', worker, PEOPLE.directory.noMatch);
    // the empty card keeps the table card's header (its h2) and says it in one line: no heading of its own
    expect(within(main()).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([PEOPLE.cards.directory]);
    expect(within(main()).getByText(PEOPLE.directory.noMatch)).toBeTruthy();
    await press(PEOPLE.filters.clear);
    expect(await screen.findByText('Tech Engineer A')).toBeTruthy();
  });

  it('says there is nobody yet, with nothing to press for someone who cannot add people', async () => {
    const worker = signedIn({}, { ...directoryOf([]), ...departmentsOf([]) });
    await open('/people', worker, PEOPLE.directory.empty);
    expect(screen.getByText(PEOPLE.directory.empty)).toBeTruthy();
    expect(within(main()).queryByRole('button', { name: PEOPLE.admin.add })).toBeNull();
  });

  it('gives an admin one primary action, in the header only (the empty card has no button), which opens the add drawer', async () => {
    const worker = signedIn(ADMIN, { ...directoryOf([]), ...departmentsOf([]), ...rosterOf([]) });
    const { router } = await open('/people', worker, PEOPLE.directory.empty);
    expect(screen.getByText(PEOPLE.directory.empty)).toBeTruthy();
    const buttons = screen.getAllByRole('button', { name: PEOPLE.admin.add });
    expect(buttons).toHaveLength(1);
    expect(buttons.map((button) => button.getAttribute('data-variant'))).toEqual(['primary']);
    expect(within(main().querySelector('[data-component="empty-card"]') as HTMLElement).queryByRole('button')).toBeNull();
    expect(document.querySelectorAll('[data-tour="people.primary"]')).toHaveLength(1);
    expect(main().textContent).not.toMatch(/\bof 0\b|\b0%/); // a figure over nothing is not a zero
    act(() => fireEvent.click(buttons[0] as HTMLElement));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ add: 'one' }));
    expect(await screen.findByRole('dialog', { name: PEOPLE.form.addTitle })).toBeTruthy();
  });

  it('says it could not read the people, and its button reads again', async () => {
    let up = false;
    const worker = signedIn(
      {},
      { ...on(WS_PEOPLE_ENDPOINTS['API-300'], () => (up ? { items: PEOPLE_CARDS, total: 3 } : apiError('INTERNAL', 500))), ...departmentsOf() },
    );
    await openApp('/people', worker);
    expect(await screen.findByText(PEOPLE.failed)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(PEOPLE.title);
    up = true;
    await press(PEOPLE.tryAgain);
    expect(await screen.findByText('Tech Engineer A')).toBeTruthy();
  });

  it('says it has nothing to show when the departments cannot be read, and the page reads again', async () => {
    let up = false;
    const worker = signedIn({}, { ...directoryOf(PEOPLE_CARDS), ...on(WS_PEOPLE_ENDPOINTS['API-301'], () => (up ? { items: DEPARTMENTS } : apiError('INTERNAL', 500))) });
    await openApp('/people', worker);
    expect(await screen.findByText(PEOPLE.failed)).toBeTruthy();
    up = true;
    await press(PAGE_STATES.reload);
    expect(await screen.findByText('Tech Engineer A')).toBeTruthy();
  });

  it("shows its skeleton after 300 ms, in the page's own boxes and busy, then the people once", async () => {
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const worker = signedIn({}, { ...directoryOf(PEOPLE_CARDS), ...on(WS_PEOPLE_ENDPOINTS['API-301'], () => ready.then(() => ({ items: DEPARTMENTS }))) });
    const { router } = await openApp('/home', worker);
    act(() => {
      void router.navigate({ to: '/people' });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    const region = document.querySelector('main [aria-busy="true"]');
    expect(region?.getAttribute('data-skeleton')).toBe('shown');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(PEOPLE.title);
    expect(region?.querySelectorAll('[data-component="skeleton-bar"]').length).toBeGreaterThan(0);
    expect(region?.querySelector('table')).not.toBeNull(); // the table's boxes are there already
    act(() => answer());
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(await screen.findByText('Tech Engineer A')).toBeTruthy();
    expect(document.querySelector('main [aria-busy="true"]')).toBeNull();
  });
});

describe('People: a person over the list', () => {
  const PAGE: WsPeoplePerson = {
    person: wsPerson(2, 'Tech Engineer A', { designation: 'Engineer', department: TECH }),
    manager: wsPerson(1, 'Tech Manager A', { designation: 'Engineering manager', department: TECH }),
    directReports: [wsPerson(5, 'Tech Intern A', { designation: 'Intern' })],
    reportCount: 1,
    state: 'active',
  };

  it("opens from the address, with the person's rows and their reports, and closes back to the list", async () => {
    const worker = signedIn({}, { ...directoryOf(PEOPLE_CARDS), ...departmentsOf(), ...on(WS_PEOPLE_ENDPOINTS['API-303'], () => PAGE) });
    const { router } = await open(`/people?person=${fakeId(2)}`, worker);
    const drawer = await screen.findByRole('dialog', { name: 'Tech Engineer A' });
    expect(await within(drawer).findByText('Tech Manager A')).toBeTruthy();
    expect(within(drawer).getAllByText('Technology').length).toBeGreaterThan(0);
    expect(within(drawer).getByText('Tech Intern A')).toBeTruthy();
    expect(within(drawer).queryByText(PEOPLE.details.email)).toBeNull(); // the address is the admin's
    expect(within(drawer).getByRole('link', { name: PEOPLE.actions.openPage }).getAttribute('href')).toBe(`/people/${fakeId(2)}`);
    expect(reads(worker, '/api/v1/people/directory')).toBe(1); // opening a person does not read the list again
    act(() => fireEvent.click(within(drawer).getByRole('button', { name: PEOPLE.close }))); // the drawer's own close button
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('person'));
  });

  it('says so, in the drawer, when the person cannot be found', async () => {
    const worker = signedIn({}, { ...directoryOf(PEOPLE_CARDS), ...departmentsOf(), ...on(WS_PEOPLE_ENDPOINTS['API-303'], () => apiError('NOT_FOUND', 404)) });
    await open(`/people?person=${fakeId(77)}`, worker);
    expect(await screen.findByText(PEOPLE.details.missing)).toBeTruthy();
  });
});

describe('People: the admin table', () => {
  const adminWorker = (extra: Record<string, never> | Parameters<typeof signedIn>[1] = {}) =>
    signedIn(ADMIN, { ...directoryOf(PEOPLE_CARDS), ...departmentsOf(), ...rosterOf(ROSTER), ...extra });

  it('has tabs, counts of each state with a way to see them, and a state and invitation for each person', async () => {
    const worker = adminWorker();
    const { router } = await open('/people?view=admin', worker);
    expect(within(screen.getByRole('tablist')).getAllByRole('tab').map((tab) => tab.textContent)).toEqual([PEOPLE.tabs.directory, PEOPLE.tabs.admin, PEOPLE.tabs.departments]);
    const tiles = [PEOPLE.admin.tiles.invited, PEOPLE.admin.tiles.active, PEOPLE.admin.tiles.deactivated].map((tile) => tile.label);
    for (const label of tiles) expect(within(main()).getAllByText(label).length).toBeGreaterThan(0);
    const roster = within(main()).getByRole('table', { name: PEOPLE.admin.caption });
    const rows = within(roster).getAllByRole('row').slice(1);
    // the roster's rows hold a menu button, so they are 44 (regular), as every table's rows are; and each is one line: a name with its "Admin" tag, an invitation with its date
    expect(roster.closest<HTMLElement>('[data-component="data-table"]')?.dataset['density']).toBe('regular');
    expect(expectOneLineRows(roster, { inline: [PEOPLE.admin.columns.person, PEOPLE.admin.columns.invitation] })).toHaveLength(rows.length);
    expect(rows[0]?.textContent).toContain('tech.manager.a@synthetic.example');
    expect(rows[0]?.textContent).toContain(PEOPLE.admin.adminChip);
    expect(rows[1]?.textContent).toContain('Invited');
    expect(rows[1]?.textContent).toContain(PEOPLE.admin.sendStates.not_configured); // the invitation's send state is its own chip
    expect(rows[2]?.textContent).toContain('Deactivated');
    expect(document.querySelectorAll('[data-tour="people.list"]')).toHaveLength(1);
    // no action button sits in the toolbar: "Add several people" is in the header's More actions menu
    expect(within(screen.getByRole('group', { name: PEOPLE.filters.adminLabel })).queryByRole('button', { name: PEOPLE.admin.addMany })).toBeNull();

    // a tile opens the people behind it, in the address
    // the app's React Aria router provider turns a link press into this navigation (the fake app mounts without it)
    const link = screen.getByRole('link', { name: PEOPLE.admin.tiles.invited.see });
    expect(link.getAttribute('href')).toBe('/people?view=admin&state=invited');
    await act(() => router.navigate({ href: link.getAttribute('href') ?? '' }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ view: 'admin', state: 'invited' }));
    await waitFor(() => expect(within(within(main()).getByRole('table', { name: PEOPLE.admin.caption })).getAllByRole('row')).toHaveLength(2)); // the header and the one invited person
    // an empty company code reads as an empty value does in a person's details
    expect(within(roster).getAllByText(PEOPLE.noValue).length).toBeGreaterThanOrEqual(rows.length);
  });

  it('leads every view with active, invited, departments and deactivated, each opening the people behind it', async () => {
    const worker = adminWorker();
    await open('/people', worker); // the directory, not the admin table: the figures are above all three views
    const strip = (label: string) => screen.getByRole('group', { name: label });
    expect(strip(PEOPLE.admin.tiles.active.label).textContent).toContain(PEOPLE.admin.tiles.of(3));
    expect(within(strip(PEOPLE.admin.tiles.invited.label)).getByRole('button', { name: `About ${PEOPLE.admin.tiles.invited.label}` })).toBeTruthy(); // the definition is in the info tooltip, not a line under the figure
    expect(strip(PEOPLE.admin.tiles.departments.label).textContent).toContain(PEOPLE.admin.tiles.departments.largest('Technology', 2));
    const links = (name: string) => within(main()).getByRole('link', { name }).getAttribute('href');
    expect(links(PEOPLE.admin.tiles.active.see)).toBe('/people?view=admin&state=active');
    expect(links(PEOPLE.admin.tiles.departments.see)).toBe('/people?view=departments');
    expect(links(PEOPLE.admin.tiles.deactivated.see)).toBe('/people?view=admin&state=deactivated');
  });

  it('offers each person the actions that fit their state', async () => {
    const worker = adminWorker();
    await open('/people?view=admin', worker);
    const menus = rowMenus();
    expect(menus).toHaveLength(3);
    const labelsFor = async (button: HTMLElement) => {
      act(() => fireEvent.click(button));
      const items = (await screen.findAllByRole('menuitem')).map((item) => item.textContent ?? '');
      act(() => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }));
      await waitFor(() => expect(screen.queryByRole('menuitem')).toBeNull());
      return items;
    };
    expect((await labelsFor(menus[1] as HTMLElement)).join('|')).toContain(PEOPLE.actions.resend);
    expect((await labelsFor(menus[1] as HTMLElement)).join('|')).toContain(PEOPLE.actions.copy);
    expect((await labelsFor(menus[2] as HTMLElement)).join('|')).toContain(PEOPLE.actions.reactivate);
    expect((await labelsFor(menus[0] as HTMLElement)).join('|')).toContain(PEOPLE.actions.removeAdmin);
  });

  it('adds a person from the drawer: the request, the result in a toast, and the table read again', async () => {
    const roster = [...ROSTER];
    const worker = signedIn(ADMIN, {
      ...directoryOf(PEOPLE_CARDS),
      ...departmentsOf(),
      ...rosterOf(roster),
      ...on(WS_PEOPLE_ENDPOINTS['API-305'], ({ body }) => {
        roster.push(adminRow(8, body.displayName, { workEmail: body.workEmail, state: 'invited', invitation: { sendState: 'not_configured', invitedAt: AT, lastSentAt: null } }));
        return { personId: fakeId(8), invitation: { sendState: 'not_configured' as const, invitedAt: AT, lastSentAt: null } };
      }),
    });
    const { router } = await open('/people?view=admin', worker);
    await press(PEOPLE.admin.add);
    const drawer = await screen.findByRole('dialog', { name: PEOPLE.form.addTitle });
    // the form checks what it can before sending
    act(() => fireEvent.click(within(drawer).getByRole('button', { name: PEOPLE.form.add })));
    expect(await within(drawer).findByText(PEOPLE.form.errors.email)).toBeTruthy();
    expect(posts(worker, '/api/v1/people/add')).toHaveLength(0);

    act(() => fireEvent.change(within(drawer).getByLabelText(PEOPLE.form.workEmail, { exact: false }), { target: { value: 'tech.engineer.c@synthetic.example' } }));
    act(() => fireEvent.change(within(drawer).getByLabelText(PEOPLE.form.name, { exact: false }), { target: { value: 'Tech Engineer C' } }));
    act(() => fireEvent.click(within(drawer).getByRole('button', { name: PEOPLE.form.add })));
    expect((await screen.findAllByText(PEOPLE.form.added('Tech Engineer C'))).length).toBeGreaterThan(0);
    expect(screen.getAllByText(PEOPLE.form.addedNotSent).length).toBeGreaterThan(0);
    expect(posts(worker, '/api/v1/people/add')[0]?.body).toEqual({ workEmail: 'tech.engineer.c@synthetic.example', displayName: 'Tech Engineer C', employmentType: 'employee', isAdmin: false });
    expect(new Headers(posts(worker, '/api/v1/people/add')[0]?.init.headers).get('Idempotency-Key')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: PEOPLE.form.addTitle })).toBeNull());
    expect(await screen.findByText('Tech Engineer C')).toBeTruthy(); // the table was read again
    expect(router.state.location.search).not.toHaveProperty('add');
  });

  it('picks the department with a search, not a plain select, and sends the one chosen (clearing it means none)', async () => {
    const worker = signedIn(ADMIN, {
      ...directoryOf(PEOPLE_CARDS),
      ...departmentsOf(),
      ...rosterOf([...ROSTER]),
      ...on(WS_PEOPLE_ENDPOINTS['API-305'], () => ({ personId: fakeId(8), invitation: { sendState: 'not_configured' as const, invitedAt: AT, lastSentAt: null } })),
    });
    await open('/people?view=admin', worker);
    await press(PEOPLE.admin.add);
    const drawer = await screen.findByRole('dialog', { name: PEOPLE.form.addTitle });
    expect(within(drawer).queryByRole('button', { name: new RegExp(`^${PEOPLE.form.department}`) })).toBeNull(); // not the kit's Select
    const field = within(drawer).getByRole<HTMLInputElement>('combobox', { name: PEOPLE.form.department });
    expect(field.value).toBe(PEOPLE.form.none);
    act(() => field.focus());
    act(() => fireEvent.change(field, { target: { value: 'Oper' } }));
    const options = await screen.findAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['Operations']);
    act(() => fireEvent.click(options[0] as HTMLElement));
    act(() => fireEvent.change(within(drawer).getByLabelText(PEOPLE.form.workEmail, { exact: false }), { target: { value: 'tech.engineer.c@synthetic.example' } }));
    act(() => fireEvent.change(within(drawer).getByLabelText(PEOPLE.form.name, { exact: false }), { target: { value: 'Tech Engineer C' } }));
    act(() => fireEvent.click(within(drawer).getByRole('button', { name: PEOPLE.form.add })));
    await waitFor(() => expect(posts(worker, '/api/v1/people/add')).toHaveLength(1));
    expect(posts(worker, '/api/v1/people/add')[0]?.body).toMatchObject({ departmentId: OPS.id });
  });

  it('edits a person in a drawer from the address: Save waits for the person, and only the changed field is sent', async () => {
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const worker = signedIn(ADMIN, {
      ...directoryOf(PEOPLE_CARDS),
      ...departmentsOf(),
      ...rosterOf(ROSTER),
      ...on(WS_PEOPLE_ENDPOINTS['API-304'], async () => {
        await held;
        return { person: adminRow(2, 'Tech Engineer A'), reportCount: 0 };
      }),
      ...on(WS_PEOPLE_ENDPOINTS['API-306'], ({ body }) => ({ person: adminRow(2, 'Tech Engineer A', { designation: body.designation ?? null }) })),
    });
    const { router } = await open(`/people?view=admin&edit=${fakeId(2)}`, worker);
    const drawer = await screen.findByRole('dialog');
    const save = () => drawer.querySelector('button[type="submit"]') as HTMLButtonElement;
    // nothing to save yet: the button waits, in its place, and a press sends nothing
    expect(save().getAttribute('data-pending')).toBe('true');
    act(() => fireEvent.click(save()));
    expect(posts(worker, `/api/v1/people/person/${fakeId(2)}/update`)).toHaveLength(0);

    release();
    const field = await within(drawer).findByLabelText(PEOPLE.form.designation, { exact: false });
    expect(save().getAttribute('data-pending')).toBeNull();
    act(() => fireEvent.change(field, { target: { value: 'Senior engineer' } }));
    act(() => fireEvent.click(save()));
    expect((await screen.findAllByText(PEOPLE.form.saved('Tech Engineer A'))).length).toBeGreaterThan(0);
    expect(posts(worker, `/api/v1/people/person/${fakeId(2)}/update`)[0]?.body).toEqual({ designation: 'Senior engineer' });
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('edit'));
  });

  it('keeps what was typed and names the field when the address is taken', async () => {
    const worker = signedIn(ADMIN, {
      ...directoryOf(PEOPLE_CARDS),
      ...departmentsOf(),
      ...rosterOf(ROSTER),
      ...on(WS_PEOPLE_ENDPOINTS['API-305'], () => apiError('CONFLICT_DUPLICATE', 409, { refusal: 'email_in_use', fields: ['workEmail'] })),
    });
    await open('/people?view=admin&add=one', worker);
    const drawer = await screen.findByRole('dialog', { name: PEOPLE.form.addTitle });
    act(() => fireEvent.change(within(drawer).getByLabelText(PEOPLE.form.workEmail, { exact: false }), { target: { value: 'tech.engineer.a@synthetic.example' } }));
    act(() => fireEvent.change(within(drawer).getByLabelText(PEOPLE.form.name, { exact: false }), { target: { value: 'Tech Engineer A' } }));
    act(() => fireEvent.click(within(drawer).getByRole('button', { name: PEOPLE.form.add })));
    expect((await within(drawer).findAllByText(refusalText('email_in_use') ?? '')).length).toBeGreaterThan(0);
    expect((within(drawer).getByLabelText(PEOPLE.form.workEmail, { exact: false }) as HTMLInputElement).value).toBe('tech.engineer.a@synthetic.example');
    expect(screen.getByRole('dialog', { name: PEOPLE.form.addTitle })).toBeTruthy(); // still open
  });

  it('asks before deactivating, names what happens, and says so when it is done', async () => {
    const roster = [...ROSTER];
    const worker = signedIn(ADMIN, {
      ...directoryOf(PEOPLE_CARDS),
      ...departmentsOf(),
      ...rosterOf(roster),
      ...on(WS_PEOPLE_ENDPOINTS['API-308'], ({ params }) => {
        const at = roster.findIndex((p) => p.id === params.id);
        roster[at] = { ...(roster[at] as WsPeopleAdminRow), state: 'deactivated', exitedOn: '2026-12-09' };
        return { person: roster[at] as WsPeopleAdminRow };
      }),
    });
    await open('/people?view=admin', worker);
    act(() => fireEvent.click(rowMenus()[1] as HTMLElement));
    const item = await screen.findByRole('menuitem', { name: PEOPLE.actions.deactivate });
    act(() => fireEvent.click(item));
    const dialog = await screen.findByRole('alertdialog', { name: PEOPLE.actions.deactivateConfirm.title('Tech Engineer A') });
    expect(within(dialog).getByText(PEOPLE.actions.deactivateConfirm.body)).toBeTruthy();
    expect(posts(worker, `/api/v1/people/person/${fakeId(2)}/deactivate`)).toHaveLength(0);
    act(() => fireEvent.click(within(dialog).getByRole('button', { name: PEOPLE.actions.deactivateConfirm.confirm })));
    expect((await screen.findAllByText(PEOPLE.actions.deactivated('Tech Engineer A'))).length).toBeGreaterThan(0);
    expect(posts(worker, `/api/v1/people/person/${fakeId(2)}/deactivate`)).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole('alertdialog', { name: PEOPLE.actions.deactivateConfirm.title('Tech Engineer A') })).toBeNull());
  });

  it('shows the reason inside the confirmation when the server refuses, and leaves it open', async () => {
    const worker = signedIn(ADMIN, {
      ...directoryOf(PEOPLE_CARDS),
      ...departmentsOf(),
      ...rosterOf(ROSTER),
      ...on(WS_PEOPLE_ENDPOINTS['API-307'], () => apiError('CONFLICT_STATE', 409, { refusal: 'last_admin' })),
    });
    await open('/people?view=admin', worker);
    act(() => fireEvent.click(rowMenus()[0] as HTMLElement));
    act(() => fireEvent.click(screen.getByRole('menuitem', { name: PEOPLE.actions.removeAdmin })));
    const dialog = await screen.findByRole('alertdialog');
    act(() => fireEvent.click(within(dialog).getByRole('button', { name: PEOPLE.actions.removeAdminConfirm.confirm })));
    expect(await within(dialog).findByText(/one admin who can sign in/)).toBeTruthy();
  });

  /** Opens the actions of the invited person's row (the second) and chooses one. */
  async function chooseForInvited(name: string): Promise<void> {
    act(() => fireEvent.click(rowMenus()[1] as HTMLElement));
    const item = await screen.findByRole('menuitem', { name });
    act(() => fireEvent.click(item));
  }

  it('sends the invitation again, and says whether a message went out', async () => {
    const worker = signedIn(ADMIN, {
      ...directoryOf(PEOPLE_CARDS),
      ...departmentsOf(),
      ...rosterOf(ROSTER),
      ...on(WS_PEOPLE_ENDPOINTS['API-310'], () => ({ invitation: { sendState: 'sent' as const, invitedAt: AT, lastSentAt: AT } })),
    });
    await open('/people?view=admin', worker);
    await chooseForInvited(PEOPLE.actions.resend);
    expect((await screen.findAllByText(PEOPLE.actions.resent('Tech Engineer A'))).length).toBeGreaterThan(0);
    expect(posts(worker, `/api/v1/people/person/${fakeId(2)}/invite`)).toHaveLength(1);
  });

  it('says why, in a toast, when sending the invitation again is refused', async () => {
    const worker = signedIn(ADMIN, {
      ...directoryOf(PEOPLE_CARDS),
      ...departmentsOf(),
      ...rosterOf(ROSTER),
      ...on(WS_PEOPLE_ENDPOINTS['API-310'], () => apiError('CONFLICT_STATE', 409, { refusal: 'not_invited' })),
    });
    await open('/people?view=admin', worker);
    await chooseForInvited(PEOPLE.actions.resend);
    expect((await screen.findAllByText(refusalText('not_invited') ?? '')).length).toBeGreaterThan(0);
  });

  it('steps back to the last page that has people when the address names a page past the end', async () => {
    const worker = signedIn(ADMIN, { ...directoryOf(PEOPLE_CARDS), ...departmentsOf(), ...rosterOf(ROSTER) });
    const { router } = await openApp('/people?view=admin&page=4', worker);
    await screen.findAllByText('Tech Engineer A');
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('page'));
  });

  it('copies a ready invitation with the address of the app, which always works: by the clipboard, or shown to select', async () => {
    const worker = signedIn(ADMIN, { ...directoryOf(PEOPLE_CARDS), ...departmentsOf(), ...rosterOf(ROSTER) });
    await open('/people?view=admin', worker);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await chooseForInvited(PEOPLE.actions.copy);
    expect((await screen.findAllByText(PEOPLE.actions.copied)).length).toBeGreaterThan(0);
    expect(writeText).toHaveBeenCalledWith(invitationMessage(window.location.origin));
    expect(String(writeText.mock.calls[0]?.[0])).toContain("You're invited to the performance workspace");

    // where the clipboard refuses, the message is shown, ready to select
    writeText.mockRejectedValueOnce(new Error('refused'));
    await chooseForInvited(PEOPLE.actions.copy);
    const dialog = await screen.findByRole('dialog', { name: PEOPLE.actions.copy });
    expect((within(dialog).getByLabelText(PEOPLE.actions.copyFallbackLabel) as HTMLTextAreaElement).value).toBe(invitationMessage(window.location.origin));
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  });

  it('says there is nobody yet in one line, and the header holds the one action that adds a person', async () => {
    const worker = signedIn(ADMIN, { ...directoryOf([]), ...departmentsOf([]), ...rosterOf([]) });
    await open('/people?view=admin', worker, PEOPLE.admin.empty);
    const empty = main().querySelector('[data-component="empty-card"]') as HTMLElement;
    expect(within(empty).getByText(PEOPLE.admin.empty)).toBeTruthy();
    expect(within(empty).queryByRole('button')).toBeNull();
    expect(screen.getAllByRole('button', { name: PEOPLE.admin.add })).toHaveLength(1);
  });

  it('says it could not read the table, and its button reads again', async () => {
    let up = false;
    const worker = signedIn(ADMIN, {
      ...directoryOf(PEOPLE_CARDS),
      ...departmentsOf(),
      ...on(WS_PEOPLE_ENDPOINTS['API-302'], () => (up ? { items: ROSTER, total: 3, counts: { all: 3, invited: 1, active: 1, deactivated: 1 } } : apiError('INTERNAL', 500))),
    });
    await openApp('/people?view=admin', worker);
    expect(await screen.findByText(PEOPLE.failed)).toBeTruthy();
    up = true;
    await press(PEOPLE.tryAgain);
    expect(await screen.findByText('Tech Engineer A')).toBeTruthy();
  });

  it('disables every write, with the reason, while an admin views as someone', async () => {
    const worker = signedIn(
      { ...ADMIN, viewingAs: { displayName: 'HR Admin A', startedAt: AT, expiresAt: '2099-01-01T00:00:00.000Z' } },
      { ...directoryOf(PEOPLE_CARDS), ...departmentsOf(), ...rosterOf(ROSTER) },
    );
    await open('/people?view=admin', worker);
    const add = screen.getByRole('button', { name: PEOPLE.admin.add });
    expect(add.getAttribute('aria-disabled')).toBe('true');
    act(() => fireEvent.click(screen.getByRole('button', { name: PEOPLE.moreActions })));
    expect((await screen.findByRole('menuitem', { name: PEOPLE.admin.addMany })).getAttribute('aria-disabled')).toBe('true');
    act(() => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }));
    openCardMenu();
    expect((await screen.findByRole('menuitem', { name: PEOPLE.admin.testEmail.action })).getAttribute('aria-disabled')).toBe('true');
    expect(screen.queryByRole('menuitem', { name: /View as/ })).toBeNull();
  });
});

describe('People: the test email', () => {
  const setup = (answer: { result: 'sent' | 'not_configured' | 'failed'; step: string | null; code: number | null }) =>
    signedIn(ADMIN, { ...directoryOf(PEOPLE_CARDS), ...departmentsOf(), ...rosterOf(ROSTER), ...on(WS_PEOPLE_ENDPOINTS['API-313'], () => answer) });

  it('sends one and says it went', async () => {
    const worker = setup({ result: 'sent', step: null, code: null });
    await open('/people?view=admin', worker);
    await sendTestEmail();
    expect((await screen.findAllByText(PEOPLE.admin.testEmail.sent)).length).toBeGreaterThan(0);
    expect(posts(worker, '/api/v1/people/test-email')).toHaveLength(1);
  });

  it('says when email is not set up, with no code', async () => {
    await open('/people?view=admin', setup({ result: 'not_configured', step: null, code: null }));
    await sendTestEmail();
    expect((await screen.findAllByText(PEOPLE.admin.testEmail.notConfigured)).length).toBeGreaterThan(0);
  });

  it("gives the server's reply code in plain words when it refuses", async () => {
    await open('/people?view=admin', setup({ result: 'failed', step: 'auth', code: 535 }));
    await sendTestEmail();
    expect((await screen.findAllByText(PEOPLE.admin.testEmail.failed)).length).toBeGreaterThan(0);
    expect((await screen.findAllByText(testEmailFailure('auth', 535))).length).toBeGreaterThan(0);
    expect(testEmailFailure('auth', 535)).toBe('The mail server refused the sign-in (reply 535). Check the username and password.');
  });

  it('words each kind of failure, and never shows what the server said', () => {
    expect(testEmailFailure('recipient', 550)).toBe('The mail server rejected the message (reply 550). Check the sender address and your own address.');
    expect(testEmailFailure('auth', 454)).toBe('The mail server could not take the message just now (reply 454). Try again in a few minutes.');
    expect(testEmailFailure('auth', 554)).toBe('The mail server refused the sign-in (reply 554). Check the username and password.');
    expect(testEmailFailure('connect', 421)).toBe('The mail server could not take the message just now (reply 421). Try again in a few minutes.');
    expect(testEmailFailure('connect', null)).toBe("The mail server couldn't be reached. Check the host and port.");
    expect(testEmailFailure('starttls', null)).toBe("The mail server didn't offer a secure connection. Check the port.");
    expect(testEmailFailure('hello', null)).toBe("The mail server didn't answer in time. Try again in a few minutes.");
    expect(testEmailFailure('send', 403)).toBe("The email couldn't be sent. Check the mail settings.");
    expect(testEmailFailure('deadline', null)).toBe("The mail server didn't answer in time. Try again in a few minutes.");
    expect(testEmailFailure(null, null)).toBe("The email couldn't be sent.");
  });
});

describe('People: adding several from a file', () => {
  const FILE = [
    'Work email,Name,Designation,Department,Manager work email',
    'tech.engineer.d@synthetic.example,Tech Engineer D,Engineer,Technology,tech.manager.d@synthetic.example',
    'tech.manager.d@synthetic.example,Tech Manager D,Manager,Technology,',
    'tech.engineer.a@synthetic.example,Tech Engineer A,,,',
    'not-an-address,Tech Engineer E,,,',
  ].join('\n');

  it('checks every line, then adds one request at a time and sets managers after, with a result for each line', async () => {
    const order: string[] = [];
    const worker = signedIn(ADMIN, {
      ...directoryOf(PEOPLE_CARDS),
      ...departmentsOf(),
      ...rosterOf(ROSTER),
      ...on(WS_PEOPLE_ENDPOINTS['API-305'], ({ body }) => {
        order.push(`add ${body.workEmail}`);
        if (body.workEmail === 'tech.engineer.a@synthetic.example') return apiError('CONFLICT_DUPLICATE', 409, { refusal: 'email_in_use', fields: ['workEmail'] });
        return { personId: fakeId(order.length + 40), invitation: { sendState: 'not_configured' as const, invitedAt: AT, lastSentAt: null } };
      }),
      ...on(WS_PEOPLE_ENDPOINTS['API-306'], ({ params, body }) => {
        order.push(`manager ${params.id} ${body.managerEmail}`);
        return { person: adminRow(41, 'Tech Engineer D') };
      }),
    });
    await open('/people?view=admin&add=many', worker);
    const drawer = await screen.findByRole('dialog', { name: PEOPLE.bulk.title });
    expect(within(drawer).getByRole('button', { name: PEOPLE.bulk.template })).toBeTruthy();

    act(() => fireEvent.change(within(drawer).getByLabelText(PEOPLE.bulk.pasteLabel, { exact: false }), { target: { value: FILE } }));
    act(() => fireEvent.click(within(drawer).getByRole('button', { name: PEOPLE.bulk.check })));
    // the preview: three lines ready, one to fix, and nothing sent yet
    expect(await within(drawer).findByText(PEOPLE.bulk.preview.summary(3, 1))).toBeTruthy();
    expect(within(drawer).getByText(PEOPLE.bulk.problems.email)).toBeTruthy();
    expect(order).toEqual([]);

    act(() => fireEvent.click(within(drawer).getByRole('button', { name: PEOPLE.bulk.start(3) })));
    expect(await within(drawer).findByText(PEOPLE.bulk.result.summary(2, 1, 0))).toBeTruthy();
    // everyone is added in file order before any manager is set; the manager named later in the file is set by address
    expect(order).toEqual([
      'add tech.engineer.d@synthetic.example',
      'add tech.manager.d@synthetic.example',
      'add tech.engineer.a@synthetic.example',
      `manager ${fakeId(41)} tech.manager.d@synthetic.example`,
    ]);
    expect(within(drawer).getByText(PEOPLE.bulk.result.exists)).toBeTruthy();
    expect(within(drawer).getByText(PEOPLE.bulk.result.managerSet)).toBeTruthy();
    expect(within(drawer).getByText(PEOPLE.bulk.result.skipped)).toBeTruthy();
    expect(within(drawer).getByRole('progressbar').getAttribute('aria-valuetext')).toBe(PEOPLE.bulk.running.progress(4, 4));
    expect((await screen.findAllByText(PEOPLE.bulk.finishedToast(2))).length).toBeGreaterThan(0);
    // the page is read again once, at the end
    expect(reads(worker, '/api/v1/people/roster')).toBeLessThanOrEqual(3);
  });
});

describe('People: adding several, the managers a file names', () => {
  const MANAGERS = [
    'Work email,Name,Designation,Department,Manager work email',
    'tech.engineer.g1@synthetic.example,Tech Engineer G1,,,tech.manager.g@synthetic.example',
    'tech.engineer.g2@synthetic.example,Tech Engineer G2,,,Tech.Manager.Elsewhere@synthetic.example',
    'tech.engineer.g3@synthetic.example,Tech Engineer G3,,,tech.manager.typo@synthetic.example',
    'tech.manager.g@synthetic.example,Tech Manager G,,,',
    'tech.engineer.g4@synthetic.example,,,,tech.engineer.g4@synthetic.example',
  ].join('\n');

  it('flags, per line, a manager who is neither in the file nor in the people list, and adds that line without one', async () => {
    const order: string[] = [];
    const asked: string[][] = [];
    const worker = signedIn(ADMIN, {
      ...directoryOf(PEOPLE_CARDS),
      ...departmentsOf(),
      ...rosterOf(ROSTER),
      // one request for every manager the file does not hold itself; only one of the two exists
      ...on(WS_PEOPLE_ENDPOINTS['API-314'], ({ body }) => {
        asked.push([...body.emails]);
        return { found: ['tech.manager.elsewhere@synthetic.example'] };
      }),
      ...on(WS_PEOPLE_ENDPOINTS['API-305'], ({ body }) => {
        order.push(`add ${body.workEmail}`);
        return { personId: fakeId(order.length + 60), invitation: { sendState: 'not_configured' as const, invitedAt: AT, lastSentAt: null } };
      }),
      ...on(WS_PEOPLE_ENDPOINTS['API-306'], ({ params, body }) => {
        order.push(`manager ${params.id} ${body.managerEmail}`);
        return { person: adminRow(41, 'Tech Engineer G') };
      }),
    });
    await open('/people?view=admin&add=many', worker);
    const drawer = await screen.findByRole('dialog', { name: PEOPLE.bulk.title });
    act(() => fireEvent.change(within(drawer).getByLabelText(PEOPLE.bulk.pasteLabel, { exact: false }), { target: { value: MANAGERS } }));
    act(() => fireEvent.click(within(drawer).getByRole('button', { name: PEOPLE.bulk.check })));

    // four lines are ready and one needs fixing; one line names a manager nobody knows
    expect(await within(drawer).findByText(PEOPLE.bulk.preview.summary(4, 1))).toBeTruthy();
    expect(asked).toEqual([['tech.manager.elsewhere@synthetic.example', 'tech.manager.typo@synthetic.example']]);
    expect(within(drawer).getAllByText(PEOPLE.bulk.managerFindings.unknown)).toHaveLength(1);
    expect(within(drawer).getAllByText(PEOPLE.bulk.managerFindings.without)).toHaveLength(1);
    expect(within(drawer).getByText(PEOPLE.bulk.preview.managersHint(1))).toBeTruthy();
    expect(order).toEqual([]); // still nothing sent

    act(() => fireEvent.click(within(drawer).getByRole('button', { name: PEOPLE.bulk.start(4) })));
    expect(await within(drawer).findByText(PEOPLE.bulk.result.summary(4, 0, 0))).toBeTruthy();
    // the unknown manager is not tried; the others are set after everyone is added
    expect(order.filter((entry) => entry.startsWith('manager'))).toEqual([
      `manager ${fakeId(61)} tech.manager.g@synthetic.example`,
      `manager ${fakeId(62)} tech.manager.elsewhere@synthetic.example`,
    ]);
    expect(within(drawer).getByText(PEOPLE.bulk.result.managerLeft)).toBeTruthy();
    expect(within(drawer).getByRole('progressbar').getAttribute('aria-valuetext')).toBe(PEOPLE.bulk.running.progress(6, 6));
  });

  const PROBLEM = ['Work email,Name,Designation,Department,Manager work email', 'tech.engineer.h1@synthetic.example,Tech Engineer H1,,,tech.manager.h@synthetic.example', 'tech.manager.h@synthetic.example,,,,'].join('\n');

  it('names the line of a manager whose own line has a problem', async () => {
    const worker = signedIn(ADMIN, { ...directoryOf(PEOPLE_CARDS), ...departmentsOf(), ...rosterOf(ROSTER), ...on(WS_PEOPLE_ENDPOINTS['API-314'], () => ({ found: [] })) });
    await open('/people?view=admin&add=many', worker);
    const drawer = await screen.findByRole('dialog', { name: PEOPLE.bulk.title });
    act(() => fireEvent.change(within(drawer).getByLabelText(PEOPLE.bulk.pasteLabel, { exact: false }), { target: { value: PROBLEM } }));
    act(() => fireEvent.click(within(drawer).getByRole('button', { name: PEOPLE.bulk.check })));
    expect(await within(drawer).findByText(PEOPLE.bulk.managerFindings.fileLine(3))).toBeTruthy();
  });

  it('claims nothing about the people list when the server could not be asked', async () => {
    const worker = signedIn(ADMIN, { ...directoryOf(PEOPLE_CARDS), ...departmentsOf(), ...rosterOf(ROSTER), ...on(WS_PEOPLE_ENDPOINTS['API-314'], () => apiError('INTERNAL', 500)) });
    await open('/people?view=admin&add=many', worker);
    const drawer = await screen.findByRole('dialog', { name: PEOPLE.bulk.title });
    act(() => fireEvent.change(within(drawer).getByLabelText(PEOPLE.bulk.pasteLabel, { exact: false }), { target: { value: PROBLEM } }));
    act(() => fireEvent.click(within(drawer).getByRole('button', { name: PEOPLE.bulk.check })));
    expect(await within(drawer).findByText(PEOPLE.bulk.preview.summary(1, 1))).toBeTruthy();
    expect(within(drawer).queryByText(PEOPLE.bulk.managerFindings.fileLine(3))).toBeNull();
    expect(within(drawer).queryByText(PEOPLE.bulk.managerFindings.unknown)).toBeNull();
  });
});

describe('People: adding several, upload and the request limit', () => {
  const ONE = ['Work email,Name', 'tech.engineer.f@synthetic.example,Tech Engineer F'].join('\n');
  const added = (n: number) => ({ personId: fakeId(n), invitation: { sendState: 'not_configured' as const, invitedAt: AT, lastSentAt: null } });

  it('reads an uploaded file in the browser and goes straight to the check', async () => {
    const worker = signedIn(ADMIN, { ...directoryOf(PEOPLE_CARDS), ...departmentsOf(), ...rosterOf(ROSTER) });
    await open('/people?view=admin&add=many', worker);
    const drawer = await screen.findByRole('dialog', { name: PEOPLE.bulk.title });
    const input = drawer.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([ONE], 'people.csv', { type: 'text/csv' });
    Object.defineProperty(file, 'text', { value: () => Promise.resolve(ONE) }); // the fake DOM's File has no text()
    act(() => fireEvent.change(input, { target: { files: [file] } }));
    expect(await within(drawer).findByText(PEOPLE.bulk.preview.summary(1, 0))).toBeTruthy();
    expect(within(drawer).getByText('Tech Engineer F')).toBeTruthy();
    expect(posts(worker, '/api/v1/people/add')).toHaveLength(0); // nothing is sent before the person says so
  });

  it('waits and sends the same line again when the request limit turns it away, and still adds it', async () => {
    let turned = 0;
    const worker = signedIn(ADMIN, {
      ...directoryOf(PEOPLE_CARDS),
      ...departmentsOf(),
      ...rosterOf(ROSTER),
      ...on(WS_PEOPLE_ENDPOINTS['API-305'], () => {
        turned += 1;
        return turned === 1 ? apiError('RATE_LIMITED', 429) : added(60);
      }),
    });
    await open('/people?view=admin&add=many', worker);
    const drawer = await screen.findByRole('dialog', { name: PEOPLE.bulk.title });
    act(() => fireEvent.change(within(drawer).getByLabelText(PEOPLE.bulk.pasteLabel, { exact: false }), { target: { value: ONE } }));
    act(() => fireEvent.click(within(drawer).getByRole('button', { name: PEOPLE.bulk.check })));
    const start = await within(drawer).findByRole('button', { name: PEOPLE.bulk.start(1) });
    act(() => fireEvent.click(start));
    expect(await within(drawer).findByText(PEOPLE.bulk.running.waiting)).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(BULK_RETRY_WAIT_MS + 100));
    expect(await within(drawer).findByText(PEOPLE.bulk.result.summary(1, 0, 0))).toBeTruthy();
    expect(turned).toBe(2); // the same line, twice: refused once, then added
    expect(posts(worker, '/api/v1/people/add').map((request) => (request.body as { workEmail: string }).workEmail)).toEqual([
      'tech.engineer.f@synthetic.example',
      'tech.engineer.f@synthetic.example',
    ]);
  });

  it('keeps to the request limit: a long file pauses before the minute is full, and goes on after it', async () => {
    const lines = ['Work email,Name', ...Array.from({ length: BULK_REQUESTS_PER_MINUTE + 2 }, (_, i) => `person.${i}@synthetic.example,Person ${i}`)].join('\n');
    let count = 0;
    const worker = signedIn(ADMIN, {
      ...directoryOf(PEOPLE_CARDS),
      ...departmentsOf(),
      ...rosterOf(ROSTER),
      ...on(WS_PEOPLE_ENDPOINTS['API-305'], () => added(100 + count++)),
    });
    await open('/people?view=admin&add=many', worker);
    const drawer = await screen.findByRole('dialog', { name: PEOPLE.bulk.title });
    act(() => fireEvent.change(within(drawer).getByLabelText(PEOPLE.bulk.pasteLabel, { exact: false }), { target: { value: lines } }));
    act(() => fireEvent.click(within(drawer).getByRole('button', { name: PEOPLE.bulk.check })));
    const start = await within(drawer).findByRole('button', { name: PEOPLE.bulk.start(BULK_REQUESTS_PER_MINUTE + 2) });
    act(() => fireEvent.click(start));
    await waitFor(() => expect(count).toBe(BULK_REQUESTS_PER_MINUTE));
    expect(await within(drawer).findByText(PEOPLE.bulk.running.waiting)).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(61_000));
    expect(await within(drawer).findByText(PEOPLE.bulk.result.summary(BULK_REQUESTS_PER_MINUTE + 2, 0, 0))).toBeTruthy();
  }, 30_000);
});

describe('People: departments', () => {
  it('lists them with their parent, head and people, and adds one in a dialog', async () => {
    const items = [...DEPARTMENTS];
    const worker = signedIn(ADMIN, {
      ...directoryOf(PEOPLE_CARDS),
      ...on(WS_PEOPLE_ENDPOINTS['API-301'], () => ({ items })),
      ...rosterOf(ROSTER),
      ...on(WS_PEOPLE_ENDPOINTS['API-311'], ({ body }) => {
        const made: WsPeopleDepartment = { id: fakeId(950), name: body.name, parent: null, head: null, peopleCount: 0 };
        items.push(made);
        return { department: made };
      }),
    });
    const { router } = await open('/people?view=departments', worker, 'Operations');
    const table = within(main()).getByRole('table', { name: PEOPLE.departments.caption });
    expect(within(table).getAllByRole('row').slice(1).map((row) => row.textContent)).toEqual([
      expect.stringContaining('Technology'),
      expect.stringContaining('Tech Manager A'),
    ]);
    expect(within(table).getAllByText(PEOPLE.departments.topLevel)).toHaveLength(2);
    expect(expectOneLineRows(table)).toHaveLength(2);
    // a count opens the people behind it
    expect(within(table).getByRole('link', { name: PEOPLE.count(2) }).getAttribute('href')).toBe(`/people?department=${TECH.id}`);

    await press(PEOPLE.departments.add);
    const dialog = await screen.findByRole('dialog', { name: PEOPLE.departments.dialog.addTitle });
    expect(router.state.location.search).toMatchObject({ dept: 'new' });
    // where it sits is one department picked from data: a searchable combobox that starts at top level, never a plain select
    const parent = within(dialog).getByRole<HTMLInputElement>('combobox', { name: PEOPLE.departments.dialog.parent });
    expect(parent.value).toBe(PEOPLE.departments.topLevel);
    expect(within(dialog).queryByRole('button', { name: new RegExp(`^${PEOPLE.departments.dialog.parent}`) })).toBeNull();
    act(() => fireEvent.change(within(dialog).getByLabelText(PEOPLE.departments.dialog.name, { exact: false }), { target: { value: 'Design' } }));
    act(() => fireEvent.click(within(dialog).getByRole('button', { name: PEOPLE.departments.dialog.add })));
    expect((await screen.findAllByText(PEOPLE.departments.dialog.added('Design'))).length).toBeGreaterThan(0);
    expect(worker.requests.find((r) => r.url === '/api/v1/people/departments/add')?.body).toEqual({ name: 'Design', parentId: null, headPersonId: null });
    expect(await screen.findByText('Design')).toBeTruthy();
  });

  it('says there are none yet in one line, and the header holds the one filled action, which adds one', async () => {
    const worker = signedIn(ADMIN, { ...directoryOf([]), ...departmentsOf([]), ...rosterOf([]) });
    await open('/people?view=departments', worker, PEOPLE.departments.empty);
    const empty = main().querySelector('[data-component="empty-card"]') as HTMLElement;
    expect(within(empty).getByText(PEOPLE.departments.empty)).toBeTruthy();
    expect(within(empty).queryByRole('button')).toBeNull();
    const add = screen.getAllByRole('button', { name: PEOPLE.departments.add });
    expect(add).toHaveLength(1);
    expect(add[0]?.getAttribute('data-variant')).toBe('primary');
  });
});

describe("People: a person's own page", () => {
  const PAGE: WsPeoplePerson = {
    person: wsPerson(2, 'Tech Engineer A', { designation: 'Engineer', department: TECH }),
    manager: wsPerson(1, 'Tech Manager A', { designation: 'Engineering manager', department: TECH }),
    directReports: [wsPerson(5, 'Tech Intern A', { designation: 'Intern' })],
    reportCount: 1,
    state: 'active',
  };

  it('names the person, their manager and their reports, with links to each', async () => {
    const worker = signedIn({}, { ...on(WS_PEOPLE_ENDPOINTS['API-303'], () => PAGE) });
    await openApp(`/people/${fakeId(2)}`, worker);
    expect((await screen.findByRole('heading', { level: 1, name: 'Tech Engineer A' })).textContent).toBe('Tech Engineer A');
    expect(screen.getByRole('link', { name: 'Tech Manager A' }).getAttribute('href')).toBe(`/people/${fakeId(1)}`);
    expect(screen.getByRole('link', { name: /Tech Intern A/ }).getAttribute('href')).toBe(`/people/${fakeId(5)}`);
    const header = document.querySelector('[data-component="page-header"]') as HTMLElement;
    expect(within(header).getByRole('link', { name: PEOPLE.details.page.back.label }).getAttribute('href')).toBe('/people');
    expect(main().textContent).not.toContain('@synthetic.example');
  });

  it("gives an admin the person's address, state and invitation, and the way to view as them", async () => {
    const worker = signedIn(ADMIN, {
      ...on(WS_PEOPLE_ENDPOINTS['API-303'], () => PAGE),
      ...on(WS_PEOPLE_ENDPOINTS['API-304'], () => ({ person: adminRow(2, 'Tech Engineer A', { state: 'invited', invitation: { sendState: 'sent', invitedAt: AT, lastSentAt: AT } }), reportCount: 1 })),
    });
    await openApp(`/people/${fakeId(2)}`, worker);
    expect(await screen.findByText('tech.engineer.a@synthetic.example')).toBeTruthy();
    expect(screen.getByText(PEOPLE.admin.sendStates.sent)).toBeTruthy(); // the send state is a chip
    expect(screen.getByRole('button', { name: /View as/ })).toBeTruthy();
    expect(screen.getByText(PEOPLE.details.roles.member)).toBeTruthy();
  });

  it("reads an admin's row with the page, so the state and the actions are there at first paint", async () => {
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const worker = signedIn(ADMIN, {
      ...on(WS_PEOPLE_ENDPOINTS['API-303'], () => PAGE),
      ...on(WS_PEOPLE_ENDPOINTS['API-304'], async () => {
        await held;
        return { person: adminRow(2, 'Tech Engineer A'), reportCount: 1 };
      }),
    });
    const opening = openApp(`/people/${fakeId(2)}`, worker);
    // while the admin's row is on its way, the person is not shown without it (which would push the page down later)
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.queryByRole('heading', { level: 1, name: 'Tech Engineer A' })).toBeNull();
    release();
    await opening;
    await screen.findByRole('heading', { level: 1, name: 'Tech Engineer A' });
    const header = document.querySelector('[data-component="page-header"]') as HTMLElement;
    expect(within(header).getByRole('button', { name: PEOPLE.actions.edit })).toBeTruthy();
    expect(within(screen.getByRole('group', { name: PEOPLE.details.summary })).getByText(PEOPLE.admin.states.active)).toBeTruthy(); // the state is in the summary row, once
  });

  it('is "Page not found" for a person nobody may see', async () => {
    const worker = signedIn({}, { ...on(WS_PEOPLE_ENDPOINTS['API-303'], () => apiError('NOT_FOUND', 404)) });
    await openApp(`/people/${fakeId(9)}`, worker);
    await waitFor(() => expect(screen.queryByRole('heading', { level: 1, name: 'Tech Engineer A' })).toBeNull());
    expect(screen.getByText(/not found/i)).toBeTruthy();
  });
});
