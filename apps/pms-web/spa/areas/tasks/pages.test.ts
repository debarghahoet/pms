// @vitest-environment happy-dom
// SCR-02 My tasks (09 §3.3, §3.4, W-01, W-02) on API-007, through the fake Worker (../../testing/checkins.ts), and the
// proof of concept's loop from it: a manager starts and submits the check-in from their list, and the employee
// acknowledges it from theirs. The clock is IST's Wed 24 Feb, 10:42. Synthetic data only.
import type { Task } from '@pms/contracts/api';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROUTE_OUTCOMES } from '../../routing/routeOutcomes.ts';
import { announced, heading, mountAnnouncer, mountApp, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { IDS, PEOPLE, checkinWorker, submittedRecord } from '../../testing/checkins.ts';
import { SESSION, apiError, json, signedIn, type Answer, type FakeWorker } from '../../testing/fakeWorker.ts';
import { ACKNOWLEDGE, EDITOR, RECORD, WRITE } from '../checkins/copy.ts';
import { KEPT_FRESH_MS } from '../../shared/load.ts';
import { SESSION_ENDED_PAGE, SIGN_IN_PAGE } from '../sign-in/copy.ts';
import { TASKS } from './copy.ts';

// The chunks these tests visit, imported before them: on a busy machine a first import can outlast a findBy's second.
beforeAll(async () => {
  await Promise.all([import('./pages.tsx'), import('../checkins/start/StartPage.tsx'), import('../checkins/record/RecordPage.tsx'), import('../checkins/drawer/WriteDrawer.tsx'), import('../checkins/drawer/WriteForm.tsx'), import('../sign-in/pages.tsx')]);
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(Date.parse('2027-02-24T05:12:00.000Z'));
  mountAnnouncer();
});
afterEach(() => {
  cleanup();
  unmountAnnouncer();
  document.title = '';
  vi.useRealTimers();
});

const PROGRAMME = { id: IDS.programme, title: 'Tech growth check-ins' };
const HOLD = TASKS.hold(PEOPLE.subject.displayName);
const RECORD_PATH = `/check-ins/${IDS.record}`;
const WRITE_PATH = `/tasks?write=${IDS.record}`;

/** The manager's own check-in of Fri 29 Jan, still to acknowledge, overdue (D88: it stays until it's done). */
const OVERDUE_ACKNOWLEDGEMENT: Task = {
  kind: 'acknowledge_checkin',
  recordId: '8e9f0a1b-2c3d-4e5f-a6b7-c8d9e0f1a2b3',
  programme: PROGRAMME,
  recordOn: '2027-01-29',
  dueOn: '2027-02-05',
};

/** March's check-in with another report, which the manager runs as the department head's delegate. */
const LATER_DELEGATED: Task = {
  kind: 'hold_checkin',
  state: 'pending',
  assignmentId: '1b2c3d4e-5f60-4718-8293-a4b5c6d7e8f9',
  recordId: null,
  programme: PROGRAMME,
  cycle: { id: '3c4d5e6f-7081-4923-8a4b-5c6d7e8f9a0b', periodKey: '2027-03' },
  subject: { id: '4d5e6f70-8192-4a3b-9c4d-5e6f7a8b9c0e', displayName: 'Engineer F' },
  onBehalfOf: PEOPLE.departmentHead,
  dueOn: '2027-03-31',
  closesOn: '2027-04-05',
};

const reads = (worker: { calls: string[] }) => worker.calls.filter((call) => call === 'GET /api/v1/me/tasks').length;
const startsWith = (text: string) => (content: string) => content.startsWith(text);
/**
 * A task's link, by the words it starts with: the link is named by what it shows (its verb and object, then its line), and has no label of
 * its own that could differ from them (WCAG 2.5.3).
 */
const startsWithName = (name: string) => (accessible: string) => accessible.startsWith(name);
const link = (name: string) => screen.getByRole('link', { name: startsWithName(name) });
const described = (element: Element) =>
  (element.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent)
    .join(' ');
/** The one card of open tasks. */
const card = () => screen.getByRole('region', { name: TASKS.card.heading });
/** The levels of the page's headings, in reading order. */
const headingLevels = () => [...document.querySelectorAll('main h1, main h2, main h3, main h4')].map((node) => Number(node.tagName.slice(1)));
const press = (name: string) => act(() => fireEvent.click(screen.getByRole('button', { name })));
const type = (label: string, value: string) => act(() => fireEvent.change(screen.getByLabelText(label), { target: { value } }));

/** Which of `texts` show on the page at any moment while `run` goes on. */
async function shownDuring(texts: readonly string[], run: () => Promise<unknown>): Promise<string[]> {
  const seen = new Set<string>();
  const observer = new MutationObserver(() => {
    const page = document.body.textContent ?? '';
    for (const text of texts) if (page.includes(text)) seen.add(text);
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  await run();
  observer.disconnect();
  return [...seen];
}

/** Whether `text` shows on the page at any moment while `run` goes on. */
const showsDuring = async (text: string, run: () => Promise<unknown>) => (await shownDuring([text], run)).length > 0;

/**
 * `openApp` at /tasks, once the list has loaded: when the page's chunk is slow to load, as on a busy machine, the
 * first `<h1>` is the skeleton's.
 */
async function openTasks(worker: FakeWorker, path = '/tasks') {
  const app = await openApp(path, worker);
  await waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());
  return app;
}

describe('SCR-02: the list', () => {
  it('lists the open tasks, most urgent first, in one card, each task one link described by its line', async () => {
    const worker = checkinWorker({ assignment: 'pending', otherTasks: [OVERDUE_ACKNOWLEDGEMENT, LATER_DELEGATED] });
    await openTasks(worker);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(TASKS.title);
    const rows = within(card()).getAllByRole('link');
    // each link is named by its words as they show, the verb and object first, then its line: no label of its own, so nothing differs from the visible text
    expect(rows.map((row) => row.hasAttribute('aria-label'))).toEqual([false, false, false]);
    const verbs = ['Acknowledge your check-in of Fri 29 Jan', HOLD, TASKS.hold('Engineer F')];
    expect(rows.map((row, n) => row.textContent?.startsWith(verbs[n] ?? '|'))).toEqual([true, true, true]);

    const overdue = rows[0] as HTMLElement;
    expect(overdue.getAttribute('href')).toBe(`/check-ins/${OVERDUE_ACKNOWLEDGEMENT.recordId}`);
    expect(described(overdue)).toBe('Tech growth check-ins · Overdue by 19 days (was due Fri 5 Feb)');
    // the date is said once, in the line; how late it is shows in the glyph's colour (the same red as Home's), not in a second figure at the row's end
    expect(overdue.textContent).toContain('Was due Fri 5 Feb');
    expect(overdue.textContent).not.toContain('19 days overdue');
    expect(overdue.querySelector('[data-component="icon"]')).toBeTruthy(); // a bare glyph beside the words
    expect(overdue.querySelector('[data-urgency="overdue"] [data-component="icon"]')).toBeTruthy();

    const hold = rows[1] as HTMLElement;
    expect(hold.textContent).not.toMatch(/In \d+ days|Tomorrow/);
    expect(hold.querySelector('[data-urgency="soon"] [data-component="icon"]')).toBeTruthy(); // due in 2 days: the glyph is amber, as on Home
    expect(hold.getAttribute('href')).toBe(`/check-ins/${IDS.assignment}/edit`);
    expect(described(hold)).toBe('Not started · Tech growth check-ins · February 2027 · Due Fri 26 Feb · in 2 days');

    const delegated = rows[2] as HTMLElement;
    expect(described(delegated)).toBe('Not started · Tech growth check-ins · March 2027 · for Department head E · Due Wed 31 Mar · in 35 days');
    expect(reads(worker)).toBe(1);
  });

  it('says once what every row shares, in the card foot, and leaves it off the rows', async () => {
    await openTasks(checkinWorker({ assignment: 'pending', otherTasks: [OVERDUE_ACKNOWLEDGEMENT, LATER_DELEGATED] }));
    expect(within(card()).getByText(TASKS.card.sharedFoot('Tech growth check-ins'))).toBeTruthy();
    const first = within(card()).getAllByRole('link')[0] as HTMLElement;
    expect(first.textContent).not.toContain('Tech growth check-ins');
    expect(first.textContent).toContain('Was due Fri 5 Feb');
  });

  it('leads with how many are overdue, due this week and later, each with a line saying what it means, and no link', async () => {
    const worker = checkinWorker({ assignment: 'pending', otherTasks: [OVERDUE_ACKNOWLEDGEMENT, LATER_DELEGATED] });
    await openTasks(worker);
    const figure = (label: string) => screen.getByRole('group', { name: label }).textContent ?? '';
    expect(figure(TASKS.tiles.overdue)).toContain(TASKS.tiles.overdueSome);
    expect(figure(TASKS.tiles.thisWeek)).toContain(TASKS.tiles.ofOpen(3));
    expect(figure(TASKS.tiles.later)).toContain(TASKS.tiles.laterHelp);
    expect(within(screen.getByRole('group', { name: TASKS.tiles.label })).queryAllByRole('link')).toHaveLength(0); // the filter chooses, not the tiles
  });

  it('colours the figures by what they count: overdue red, due this week amber, later and zero neutral', async () => {
    await openTasks(checkinWorker({ assignment: 'pending', otherTasks: [OVERDUE_ACKNOWLEDGEMENT, LATER_DELEGATED] }));
    const tone = (label: string) => screen.getByRole('group', { name: label }).getAttribute('data-tone');
    expect(tone(TASKS.tiles.overdue)).toBe('danger');
    expect(tone(TASKS.tiles.thisWeek)).toBe('warning');
    expect(tone(TASKS.tiles.later)).toBeNull();
  });

  it('shows one group alone when the filter asks for it, kept in the address', async () => {
    const worker = checkinWorker({ assignment: 'pending', otherTasks: [OVERDUE_ACKNOWLEDGEMENT, LATER_DELEGATED] });
    await openTasks(worker, '/tasks?due=overdue');
    expect(within(card()).getAllByRole('link').map((row) => row.textContent)).toEqual([expect.stringMatching(/^Acknowledge your check-in of Fri 29 Jan /)]);
    // the due filter is the kit's FilterSelect, its label inside ("Due: Overdue"), not a segmented control
    expect(screen.queryByRole('radio')).toBeNull();
    const filter = screen.getByRole('button', { name: `${TASKS.filters.label}: ${TASKS.filters.overdue}` });
    await act(async () => {
      fireEvent.click(filter);
    });
    const choices = within(await screen.findByRole('menu')).getAllByRole('menuitemradio');
    expect(choices.map((choice) => choice.textContent)).toEqual([TASKS.filters.all, TASKS.filters.overdue, TASKS.filters.thisWeek, TASKS.filters.later]);
    expect(choices.map((choice) => choice.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false', 'false']);
    await act(async () => {
      fireEvent.click(choices[0] as HTMLElement);
    });
    await waitFor(() => expect(within(card()).getAllByRole('link')).toHaveLength(3));
    expect(screen.getByRole('button', { name: `${TASKS.filters.label}: ${TASKS.filters.all}` })).toBeTruthy();
    expect(reads(worker)).toBeGreaterThanOrEqual(1);
  });

  it('opens a draft in progress in its drawer over this list, marked as a draft, keeping the list as it is shown', async () => {
    await openTasks(checkinWorker());
    const hold = link(HOLD);
    expect(hold.getAttribute('href')).toBe(`/tasks?write=${IDS.record}`);
    expect(described(hold)).toMatch(/^Draft · /);
    expect(hold.textContent).toContain(TASKS.row.glyph.in_progress); // a draft is the one row that says its state in words
  });

  it('says there is nothing to do, with no list, when API-007 sends none', async () => {
    await openTasks(signedIn());
    expect(screen.getByText(startsWith(TASKS.empty))).toBeTruthy();
    // the card's heading is the h2 and its empty line has none, so the outline has no level missing
    expect(headingLevels()).toEqual([1, 2]);
    expect(within(card()).queryByRole('list')).toBeNull();
  });

  it('keeps the card, and says so, when the filter opens a group that has nothing in it', async () => {
    const worker = checkinWorker({ assignment: 'pending', otherTasks: [] });
    await openTasks(worker, '/tasks?due=overdue');
    expect(headingLevels()).toEqual([1, 2]);
    expect(within(card()).getByText(TASKS.tiles.nothingHere)).toBeTruthy();
  });

  it('has an h1, then the card as an h2, with no heading level missing', async () => {
    await openTasks(checkinWorker({ assignment: 'pending', otherTasks: [OVERDUE_ACKNOWLEDGEMENT, LATER_DELEGATED] }));
    expect(headingLevels()).toEqual([1, 2]);
  });

  it("offers no link to a check-in not started in read-only mode, which can't start it; a draft still opens", async () => {
    const session = { ...SESSION, person: { ...PEOPLE.manager, status: 'active' as const }, mode: 'read_only' as const };
    const draftId = '5e6f7081-92a3-4b4c-8d5e-6f7a8b9c0d1e';
    const draft: Task = { ...LATER_DELEGATED, state: 'in_progress', recordId: draftId };
    const worker = checkinWorker({ assignment: 'pending', otherTasks: [draft], answers: { 'GET /api/v1/session': () => json(session) } });
    await openTasks(worker);
    expect(screen.queryByRole('link', { name: startsWithName(HOLD) })).toBeNull();
    expect(screen.getByRole('group', { name: HOLD })).toBeTruthy();
    expect(link(TASKS.hold('Engineer F')).getAttribute('href')).toBe(`/tasks?write=${draftId}`);
  });
});

describe('SCR-02: while an admin views as the person (view only)', () => {
  const VIEWING = { displayName: 'HR Admin A', startedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 1_800_000).toISOString() };

  it("offers no link to a check-in not started, which would start it, and ties its line to the bar's visible reason; a draft still opens", async () => {
    const draftId = '5e6f7081-92a3-4b4c-8d5e-6f7a8b9c0d1e';
    const draft: Task = { ...LATER_DELEGATED, state: 'in_progress', recordId: draftId };
    const session = { ...SESSION, person: { ...PEOPLE.manager, status: 'active' as const }, viewingAs: VIEWING };
    const worker = checkinWorker({ assignment: 'pending', otherTasks: [draft], answers: { 'GET /api/v1/session': () => json(session) } });
    await openTasks(worker);
    expect(screen.queryByRole('link', { name: startsWithName(HOLD) })).toBeNull();
    const held = screen.getByRole('group', { name: HOLD });
    expect(described(held)).toContain('Not started');
    expect(described(held)).toContain('view only');
    expect(link(TASKS.hold('Engineer F')).getAttribute('href')).toBe(`/tasks?write=${draftId}`);
  });
});

describe('SCR-02: loading and errors (09 §3.7; 11 §11.4, §11.6)', () => {
  it('shows its skeleton after 300 ms, in the page\'s boxes and busy, then the list once, focused and announced once', async () => {
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const worker = checkinWorker({ assignment: 'pending', answers: { 'GET /api/v1/me/tasks': () => ready.then(() => json({ tasks: [] })) } });
    const { router } = await openApp('/nowhere', worker);
    act(() => {
      void router.navigate({ to: '/tasks' });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    const region = document.querySelector('main [aria-busy="true"]');
    expect(region?.getAttribute('data-skeleton')).toBe('shown');
    expect(region?.querySelectorAll('li')).toHaveLength(5);
    expect(region?.querySelectorAll('[data-component="skeleton-bar"]')).toHaveLength(16); // two per row, and two in each of the three figures (the figure and its comparison)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(TASKS.title); // the route's title, shown at once
    act(() => answer());
    await act(() => vi.advanceTimersByTimeAsync(250)); // the skeleton's least time (11 §11.4 rule 4)
    await waitFor(() => expect(document.querySelector('main [aria-busy]')).toBeNull());
    expect(screen.getByText(startsWith(TASKS.empty))).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })));
    expect(announced().filter((said) => said === TASKS.title)).toHaveLength(1);
  });

  it('says it has no list when API-007 fails on the first visit, and its button loads it again', async () => {
    let up = false;
    const tasks: Answer = () => (up ? json({ tasks: [] }) : Promise.reject(new TypeError('Failed to fetch')));
    await openTasks(checkinWorker({ assignment: 'pending', answers: { 'GET /api/v1/me/tasks': tasks } }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(TASKS.title);
    expect(screen.getByText(TASKS.failed)).toBeTruthy();
    up = true;
    await press(TASKS.reload);
    expect(await screen.findByText(startsWith(TASKS.empty))).toBeTruthy();
    expect(screen.queryByText(TASKS.failed)).toBeNull();
  });

  it('keeps the last list, marked as possibly out of date, when a later visit fails to read it', async () => {
    let up = true;
    const tasks: Answer = () => (up ? json({ tasks: [LATER_DELEGATED] }) : Promise.reject(new TypeError('Failed to fetch')));
    const { go } = await openTasks(checkinWorker({ assignment: 'pending', answers: { 'GET /api/v1/me/tasks': tasks } }));
    expect(link(TASKS.hold('Engineer F'))).toBeTruthy();
    await go('/nowhere');
    up = false;
    ageKept(); // what this visit read is fresh for a minute: after it, the visit reads again, and this read fails
    await go('/tasks');
    expect(screen.getByText(TASKS.outOfDate)).toBeTruthy();
    expect(link(TASKS.hold('Engineer F'))).toBeTruthy();
    up = true;
    await press(TASKS.reload);
    await waitFor(() => expect(screen.queryByText(TASKS.outOfDate)).toBeNull());
  });

  /** Moves the clock past the minute data read in this visit stays fresh for (shared/load.ts). */
  const ageKept = (): void => void vi.setSystemTime(Date.now() + KEPT_FRESH_MS + 1);

  // A 401 isn't the list's to show: the session flow takes the person to sign in, as from any page (09 §4.1).
  const ENDINGS = [
    ['UNAUTHENTICATED', '/sign-in', SIGN_IN_PAGE.title],
    ['SESSION_ENDED', '/session-ended', SESSION_ENDED_PAGE.title],
  ] as const;

  /**
   * A Worker whose session ends at `end()`, or right after its first read with `atFirstRead`: from then on API-005
   * and API-007 answer `code`, as a real one does.
   */
  function ending(code: (typeof ENDINGS)[number][0], atFirstRead = false) {
    let ended = false;
    const end = () => void (ended = true);
    const worker = signedIn(
      {},
      {
        'GET /api/v1/session': () => {
          if (ended) return apiError(code, 401);
          if (atFirstRead) end();
          return json(SESSION);
        },
        'GET /api/v1/me/tasks': () => (ended ? apiError(code, 401) : json({ tasks: [LATER_DELEGATED] })),
      },
    );
    return { worker, end };
  }

  // what the page could say on the way: the list's failure or the list it kept, or the route's error page
  const ON_THE_WAY = [TASKS.failed, TASKS.outOfDate, TASKS.hold('Engineer F'), ROUTE_OUTCOMES.unreachable.title];

  it.each(ENDINGS)('after a %s on the first visit, goes to %s, saying nothing of the list on the way', async (code, path, title) => {
    const { worker } = ending(code, true); // the session's read answers, and the session ends before the list's
    let router: ReturnType<typeof mountApp>['router'] | undefined;
    const shown = await shownDuring(ON_THE_WAY, async () => {
      router = mountApp('/tasks', worker).router;
      await heading(title);
    });
    expect(shown).toEqual([]);
    expect(router?.state.location.pathname).toBe(path);
    expect(router?.state.location.search).toEqual({ return: '/tasks' });
  });

  it.each(ENDINGS)('after a %s on a later visit, goes to %s, never showing the list it kept', async (code, path, title) => {
    const { worker, end } = ending(code);
    const { go, router, queryClient } = await openTasks(worker);
    expect(link(TASKS.hold('Engineer F'))).toBeTruthy();
    await go('/nowhere');
    end();
    ageKept();
    const shown = await shownDuring(ON_THE_WAY, async () => {
      await act(() => router.navigate({ to: '/tasks' }));
      await heading(title);
    });
    expect(shown).toEqual([]);
    expect(router.state.location.pathname).toBe(path);
    expect(router.state.location.search).toEqual({ return: '/tasks' });
    await waitFor(() => expect(queryClient.getQueryData(['tasks', 'mine'])).toBeUndefined());
  });
});

describe('the loop: hold a check-in from My tasks, then acknowledge it from My tasks', () => {
  it("the manager starts it from the list and submits it in the drawer; back on My tasks, it's gone, and the old list never showed", async () => {
    const worker = checkinWorker({ assignment: 'pending' });
    const { go, router } = await openTasks(worker);
    await go(link(HOLD).getAttribute('href') ?? ''); // the start address starts it and opens the draft's drawer over this list
    const drawer = await screen.findByRole('dialog', { name: WRITE.title });
    expect(router.state.location.pathname).toBe('/tasks');
    expect(router.state.location.search).toMatchObject({ write: IDS.record });
    expect(within(drawer).getByText(EDITOR.title('Engineer C', 'Tech growth check-ins'))).toBeTruthy();
    type('Pointer 1 of 3', 'Shipped the billing retry fix');
    type('Pointer 2 of 3', 'Led the design review');
    // the write drawer is in parts: the send is on the last one
    while (screen.queryByRole('button', { name: 'Next' }) !== null) await press('Next');
    await press(EDITOR.submit('Engineer C'));
    expect(await heading(RECORD.titleFor('Engineer C', 'Wed 24 Feb'))).toBeTruthy();
    expect(router.state.location.pathname).toBe(RECORD_PATH);
    expect(await showsDuring(HOLD, () => go('/tasks'))).toBe(false);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(TASKS.title);
    expect(screen.getByText(startsWith(TASKS.empty))).toBeTruthy();
    expect(reads(worker)).toBe(2); // read again on arrival
  });

  it("opens a draft's drawer from its address over the list, without reading the list again, and the list's filter stays", async () => {
    const worker = checkinWorker();
    const { router } = await openTasks(worker, `/tasks?due=thisWeek&write=${IDS.record}`);
    const drawer = await screen.findByRole('dialog', { name: WRITE.title });
    expect(within(drawer).getByText(EDITOR.title('Engineer C', 'Tech growth check-ins'))).toBeTruthy();
    expect(reads(worker)).toBe(1);
    expect(router.state.location.search).toMatchObject({ due: 'thisWeek', write: IDS.record });
    // closing leaves the page as it was, and the address without the key
    await act(() => fireEvent.keyDown(drawer, { key: 'Escape' }));
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('write'));
    expect(router.state.location.search).toMatchObject({ due: 'thisWeek' });
    expect(reads(worker)).toBe(1); // closing reads nothing again: the list was read a moment ago and nothing was written (a write marks it stale, routing/keptFresh.ts)
  });

  it("a draft's own record address, and the old start address, both open the drawer over this list in place of their own history entry", async () => {
    const { router, history } = await openTasks(checkinWorker(), RECORD_PATH);
    await screen.findByRole('dialog', { name: WRITE.title });
    expect([router.state.location.pathname, history.length]).toEqual(['/tasks', 1]);
    cleanup();
    const started = await openTasks(checkinWorker({ assignment: 'pending' }), `/check-ins/${IDS.assignment}/edit`);
    await screen.findByRole('dialog', { name: WRITE.title });
    expect(started.router.state.location.search).toMatchObject({ write: IDS.record });
    expect(started.history.length).toBe(1);
  });

  it('starts a check-in from a filtered list and opens its drawer over that list, with the filter kept', async () => {
    const worker = checkinWorker({ assignment: 'pending' });
    const { router } = await openTasks(worker, '/tasks?due=thisWeek');
    const href = link(HOLD).getAttribute('href') ?? '';
    expect(href).toBe(`/check-ins/${IDS.assignment}/edit?over=${encodeURIComponent('/tasks?due=thisWeek')}`);
    await act(() => router.navigate({ href }));
    await screen.findByRole('dialog', { name: WRITE.title });
    expect(router.state.location.search).toMatchObject({ due: 'thisWeek', write: IDS.record });
  });

  it('follows only the pages a draft may open over: any other `over` is My tasks', async () => {
    const { router } = await openTasks(checkinWorker({ assignment: 'pending' }), `/check-ins/${IDS.assignment}/edit?over=${encodeURIComponent('https://example.org/x')}`);
    await screen.findByRole('dialog', { name: WRITE.title });
    expect(router.state.location.pathname).toBe('/tasks');
  });

  it('discards the draft from the drawer: it closes over the list, which is read again with the task not started', async () => {
    const worker = checkinWorker();
    const { router } = await openTasks(worker, WRITE_PATH);
    const drawer = await screen.findByRole('dialog', { name: WRITE.title });
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: EDITOR.discard })));
    const confirm = await screen.findByRole('alertdialog');
    await act(() => fireEvent.click(within(confirm).getByRole('button', { name: 'Discard draft' })));
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('write'));
    expect(router.state.location.pathname).toBe('/tasks');
    await waitFor(() => expect(reads(worker)).toBe(2));
    expect(worker.state.record.state).toBe('discarded');
  });

  it('the employee opens it from their list and acknowledges it; back on My tasks, it has gone', async () => {
    const worker = checkinWorker({ viewer: PEOPLE.subject, record: submittedRecord() });
    const { go } = await openTasks(worker);
    const acknowledge = within(card()).getByRole('link', { name: startsWithName('Acknowledge your check-in of Wed 24 Feb') });
    expect(described(acknowledge)).toBe('Tech growth check-ins · Due Wed 3 Mar · in 7 days');
    expect(await go(acknowledge.getAttribute('href') ?? '')).toBeTruthy();
    await press(ACKNOWLEDGE.button);
    expect(await screen.findByText(ACKNOWLEDGE.done('Wed 24 Feb', false), { selector: 'p' })).toBeTruthy();
    expect(await showsDuring('Acknowledge your check-in', () => go('/tasks'))).toBe(false);
    expect(screen.getByText(startsWith(TASKS.empty))).toBeTruthy();
    expect(reads(worker)).toBe(2);
  });
});
