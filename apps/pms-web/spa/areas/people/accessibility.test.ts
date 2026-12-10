// @vitest-environment happy-dom
// What the people area does for a person who does not see the screen: a heading outline that never skips a level, a
// status that says where the list stands, a table's semantics, focus that follows a step, and a message that is read out
// when a read fails. Each check is one the area once failed. Synthetic people, named by role.
import { WS_PEOPLE_ENDPOINTS, type WsPeoplePerson } from '@pms/contracts/api';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { openApp } from '../../testing/app.ts';
import { expectOneLineRows } from '../../testing/oneLine.ts';
import { apiError, fakeId, on, signedIn, wsPerson } from '../../testing/fakeWorker.ts';
import { PEOPLE } from './copy.ts';
import { ADMIN, adminRow, departmentsOf, directoryOf, main, open, PEOPLE_CARDS, press, ROSTER, rosterOf, TECH, usePeopleTestSetup } from './fixtures.ts';

usePeopleTestSetup();

/** The levels of the headings inside `root`, in reading order. */
const outline = (root: HTMLElement): number[] => [...root.querySelectorAll('h1, h2, h3, h4, h5, h6')].map((heading) => Number(heading.tagName.slice(1)));

/** A heading outline starts at `first` and never goes down more than one level at a time. */
const skips = (levels: readonly number[], first: number): boolean => levels.some((level, at) => level > (at === 0 ? first : (levels[at - 1] as number)) + (at === 0 ? 0 : 1));

const PERSON: WsPeoplePerson = {
  person: wsPerson(2, 'Tech Engineer A', { designation: 'Engineer', department: TECH }),
  manager: wsPerson(1, 'Tech Manager A', { designation: 'Engineering manager', department: TECH }),
  directReports: [wsPerson(5, 'Tech Intern A', { designation: 'Intern' })],
  reportCount: 1,
  state: 'active',
};

describe('People: the heading outline', () => {
  it("never skips a level in the directory: the table's card is an <h2> under the page's one <h1>, empty or not, and an empty card has no heading of its own", async () => {
    const worker = signedIn({}, { ...directoryOf(PEOPLE_CARDS), ...departmentsOf() });
    await open('/people?q=zzz', worker, PEOPLE.directory.noMatch.title);
    expect(outline(main())).toEqual([1, 2]);
  });

  it('never skips a level in the people admin, empty or not', async () => {
    const worker = signedIn(ADMIN, { ...directoryOf(PEOPLE_CARDS), ...departmentsOf(), ...rosterOf([]) });
    await open('/people?view=admin&q=zzz', worker, PEOPLE.admin.noMatch.title);
    const levels = outline(main());
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    expect(skips(levels, 1)).toBe(false);
  });

  it("never skips a level on a person's page: the direct reports are an <h2> under the person's <h1>", async () => {
    const worker = signedIn({}, { ...on(WS_PEOPLE_ENDPOINTS['API-303'], () => PERSON) });
    await openApp(`/people/${fakeId(2)}`, worker);
    await screen.findByRole('heading', { level: 1, name: 'Tech Engineer A' });
    expect(outline(main())).toEqual([1, 2]);
    expect(screen.getByRole('heading', { level: 2, name: PEOPLE.details.reportsHeading })).toBeTruthy();
  });

  it("puts the same direct reports at <h3> in the drawer, under the drawer's <h2> title", async () => {
    const worker = signedIn({}, { ...directoryOf(PEOPLE_CARDS), ...departmentsOf(), ...on(WS_PEOPLE_ENDPOINTS['API-303'], () => PERSON) });
    await open(`/people?person=${fakeId(2)}`, worker);
    const drawer = await screen.findByRole('dialog', { name: 'Tech Engineer A' });
    await within(drawer).findByText('Tech Intern A');
    expect(outline(drawer)).toEqual([2, 3]);
  });

  it("puts the file drawer's steps at <h3> under its <h2> title", async () => {
    const worker = signedIn(ADMIN, { ...directoryOf(PEOPLE_CARDS), ...departmentsOf(), ...rosterOf(ROSTER) });
    await open('/people?view=admin&add=many', worker);
    const drawer = await screen.findByRole('dialog', { name: PEOPLE.bulk.title });
    expect(outline(drawer)).toEqual([2, 3]);
  });
});

describe('People: what the list says to a screen reader', () => {
  const polite = (): HTMLElement => document.querySelector('[data-politeness="polite"]') as HTMLElement;

  it('says where the person is in the list, politely, and says through the announcer that a search found no one', async () => {
    const worker = signedIn({}, { ...directoryOf(PEOPLE_CARDS), ...departmentsOf() });
    await open('/people', worker);
    expect(within(main()).getByRole('status').textContent).toBe(PEOPLE.pager.shown(1, 3, 3));
    expect(polite().textContent).not.toContain(PEOPLE.pager.none);
    act(() => fireEvent.change(within(main()).getByRole('searchbox'), { target: { value: 'zzz' } }));
    await waitFor(() => expect(polite().textContent).toContain(PEOPLE.pager.none));
    expect(within(main()).queryByRole('status')).toBeNull(); // the empty card is the visible words, and it has no range; nothing is said twice on screen
  });

  it('reads out that the list could not be read, offers to try again, and does not also say there is no one', async () => {
    const worker = signedIn({}, { ...on(WS_PEOPLE_ENDPOINTS['API-300'], () => apiError('INTERNAL', 500)), ...departmentsOf() });
    await openApp('/people', worker);
    const message = await screen.findByText(PEOPLE.failed);
    expect(message.closest('[role="status"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: PEOPLE.tryAgain })).toBeTruthy();
    expect(polite().textContent).not.toContain(PEOPLE.pager.none);
  });

  it("reads out that a person's details could not be found, in the drawer", async () => {
    const worker = signedIn({}, { ...directoryOf(PEOPLE_CARDS), ...departmentsOf(), ...on(WS_PEOPLE_ENDPOINTS['API-303'], () => apiError('NOT_FOUND', 404)) });
    await open(`/people?person=${fakeId(2)}`, worker);
    const drawer = await screen.findByRole('dialog');
    const message = await within(drawer).findByText(PEOPLE.details.missing);
    expect(message.closest('[role="status"]')).not.toBeNull();
  });
});

describe('People: the forms', () => {
  it('exposes a required field to assistive technology, and every field has its visible label', async () => {
    const worker = signedIn(ADMIN, { ...directoryOf(PEOPLE_CARDS), ...departmentsOf(), ...rosterOf(ROSTER) });
    await open('/people?add=one', worker);
    const drawer = await screen.findByRole('dialog', { name: PEOPLE.form.addTitle });
    expect(within(drawer).getByRole('textbox', { name: PEOPLE.form.workEmail }).getAttribute('aria-required')).toBe('true');
    expect(within(drawer).getByRole('textbox', { name: PEOPLE.form.name }).getAttribute('aria-required')).toBe('true');
  });

  it("reads out that the person being edited could not be read, in the drawer", async () => {
    const worker = signedIn(ADMIN, { ...directoryOf(PEOPLE_CARDS), ...departmentsOf(), ...rosterOf(ROSTER), ...on(WS_PEOPLE_ENDPOINTS['API-304'], () => apiError('INTERNAL', 500)) });
    await open(`/people?edit=${fakeId(2)}`, worker);
    const drawer = await screen.findByRole('dialog');
    const message = await within(drawer).findByText(PEOPLE.details.failed);
    expect(message.closest('[role="status"]')).not.toBeNull();
  });
});

describe('People: adding several people from a file', () => {
  const FILE = ['Work email,Name,Designation,Department,Manager work email', 'tech.engineer.d@synthetic.example,Tech Engineer D,Engineer,Technology,', 'not-an-address,Tech Engineer E,,,'].join('\n');
  const added = on(WS_PEOPLE_ENDPOINTS['API-305'], () => ({ personId: fakeId(41), invitation: { sendState: 'not_configured' as const, invitedAt: '2026-12-01T05:30:00.000Z', lastSentAt: null } }));

  async function toCheck() {
    const worker = signedIn(ADMIN, { ...directoryOf(PEOPLE_CARDS), ...departmentsOf(), ...rosterOf(ROSTER), ...added });
    await open('/people?view=admin&add=many', worker);
    const drawer = await screen.findByRole('dialog', { name: PEOPLE.bulk.title });
    act(() => fireEvent.change(within(drawer).getByLabelText(PEOPLE.bulk.pasteLabel, { exact: false }), { target: { value: FILE } }));
    act(() => fireEvent.click(within(drawer).getByRole('button', { name: PEOPLE.bulk.check })));
    await within(drawer).findByText(PEOPLE.bulk.preview.summary(1, 1));
    return drawer;
  }

  it('shows the lines as a table with a caption and a header for each column, a row for each line', async () => {
    const drawer = await toCheck();
    const table = within(drawer).getByRole('table', { name: PEOPLE.bulk.preview.caption });
    expect(within(table).getAllByRole('columnheader').map((header) => header.textContent)).toEqual([PEOPLE.bulk.table.line, PEOPLE.bulk.table.person, PEOPLE.bulk.table.detail, PEOPLE.bulk.table.result]);
    expect(within(table).getAllByRole('row')).toHaveLength(3); // the header and the two lines
    // one line a row: a person's details are a column of their own, not a second line under the name
    expect(expectOneLineRows(table, { inline: [PEOPLE.bulk.table.result] })).toHaveLength(2);
    expect(within(table).getByText(PEOPLE.bulk.problems.email)).toBeTruthy();
  });

  it("moves focus to each step's heading, as the button that was pressed is gone", async () => {
    const drawer = await toCheck();
    expect(document.activeElement).toBe(within(drawer).getByRole('heading', { name: PEOPLE.bulk.preview.heading }));
    await act(async () => fireEvent.click(within(drawer).getByRole('button', { name: PEOPLE.bulk.start(1) })));
    await waitFor(() => expect(document.activeElement).toBe(within(drawer).getByRole('heading', { name: PEOPLE.bulk.running.doneHeading })));
  });

  it('reads out what the run did, in the status line that is always there', async () => {
    const drawer = await toCheck();
    act(() => fireEvent.click(within(drawer).getByRole('button', { name: PEOPLE.bulk.start(1) })));
    const summary = await within(drawer).findByText(PEOPLE.bulk.result.summary(1, 0, 0));
    expect(summary.getAttribute('role')).toBe('status');
  });

  it('puts focus back on the button that opened the drawer when it closes', async () => {
    const worker = signedIn(ADMIN, { ...directoryOf(PEOPLE_CARDS), ...departmentsOf(), ...rosterOf(ROSTER) });
    await open('/people', worker);
    const opener = within(main()).getAllByRole('button', { name: PEOPLE.admin.add })[0] as HTMLElement;
    opener.focus();
    press(PEOPLE.admin.add);
    const drawer = await screen.findByRole('dialog', { name: PEOPLE.form.addTitle });
    act(() => fireEvent.click(within(drawer).getByRole('button', { name: PEOPLE.cancel })));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: PEOPLE.form.addTitle })).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
});

describe('People: returning from an overlay', () => {
  it("takes the person back to the details they pressed Edit from, with focus inside the drawer and not lost, when they cancel", async () => {
    const worker = signedIn(ADMIN, {
      ...directoryOf(PEOPLE_CARDS),
      ...departmentsOf(),
      ...rosterOf(ROSTER),
      ...on(WS_PEOPLE_ENDPOINTS['API-303'], () => PERSON),
      ...on(WS_PEOPLE_ENDPOINTS['API-304'], () => ({ person: adminRow(2, 'Tech Engineer A'), reportCount: 1 })),
    });
    await open(`/people?person=${fakeId(2)}`, worker);
    const details = await screen.findByRole('dialog', { name: 'Tech Engineer A' });
    const editButton = await within(details).findByRole('button', { name: PEOPLE.actions.edit });
    act(() => fireEvent.click(editButton));
    const edit = await screen.findByRole('dialog', { name: PEOPLE.form.editTitle('Tech Engineer A') });
    act(() => fireEvent.click(within(edit).getByRole('button', { name: PEOPLE.cancel })));
    const back = await screen.findByRole('dialog', { name: 'Tech Engineer A' });
    await waitFor(() => expect(back.contains(document.activeElement)).toBe(true));
  });
});
