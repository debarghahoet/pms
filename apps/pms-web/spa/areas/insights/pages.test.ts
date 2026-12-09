// @vitest-environment happy-dom
// Insights through the fake Worker: the overview loaded, with every figure a link to the people behind it; the people
// table and its sort in the URL; a figure's drawer opened by its address; the designed empty states; a failed read and
// its reload; the page for a person with nobody to look at; the skeleton; and Download CSV, the one action, which makes a
// file in the browser (the page writes nothing, so there is no write flow to test). Synthetic people, named by role.
import { WS_INSIGHTS_ENDPOINTS, type WsInsightsOverview, type WsInsightsPerson } from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGE_STATES } from '../../shared/copy.ts';
import { announced, mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { type FakeWorker, apiError, fakeId, on, signedIn, wsPerson } from '../../testing/fakeWorker.ts';
import { INSIGHTS } from './copy.ts';

beforeAll(async () => {
  await Promise.all([
    import('./pages.tsx'),
    import('./components/people/PeopleTab.tsx'),
    import('./drawers/FigureDrawer.tsx'),
    import('./drawers/PersonDrawer.tsx'),
    import('../people/pages.tsx'),
    import('../goals/pages.tsx'),
  ]);
});
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  mountAnnouncer();
});
afterEach(() => {
  cleanup();
  toast.clear();
  unmountAnnouncer();
  document.title = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const MANAGER = { capabilities: ['workspace.manager'] as never[] };
const ADMIN = { capabilities: ['workspace.manager', 'workspace.admin'] as never[] };
const DEPT_A = { id: fakeId(101), name: 'Department A' };
const DEPT_B = { id: fakeId(102), name: 'Department B' };

const figures = (n: number, name: string, more: Partial<WsInsightsPerson> = {}): WsInsightsPerson => ({
  person: wsPerson(n, name, { designation: 'Engineer', department: DEPT_A }),
  goals: 0,
  goalsOnTrack: 0,
  goalsAtRisk: 0,
  goalsOffTrack: 0,
  goalsStale: 0,
  goalsAligned: 0,
  goalsAwaitingApproval: 0,
  alignedPercent: null,
  targets: 0,
  targetsBehind: 0,
  targetAchievement: null,
  oneOnOnesHeld: 0,
  lastOneOnOneOn: null,
  feedbackPending: 0,
  feedbackResponded: 0,
  feedbackReceived: 0,
  feedbackGiven: 0,
  reviewStage: null,
  ...more,
});

const ITEMS: WsInsightsPerson[] = [
  figures(1, 'Report A1', { goals: 3, goalsOnTrack: 1, goalsAtRisk: 1, goalsOffTrack: 1, goalsStale: 1, goalsAligned: 1, alignedPercent: 33, targets: 1, targetsBehind: 1, targetAchievement: 10, oneOnOnesHeld: 2, lastOneOnOneOn: '2026-12-02', feedbackGiven: 1, feedbackReceived: 2, feedbackPending: 1, reviewStage: 'awaiting_manager' }),
  figures(2, 'Report A2', { goals: 2, goalsOnTrack: 2, goalsAligned: 2, alignedPercent: 100, goalsAwaitingApproval: 1, targets: 1, targetAchievement: 100, lastOneOnOneOn: '2026-10-20', reviewStage: 'awaiting_self' }),
  figures(3, 'Report A3'),
];

const OVERVIEW: WsInsightsOverview = {
  people: 3,
  truncated: false,
  departments: [DEPT_A],
  departmentId: null,
  goals: { active: 5, onTrack: 3, atRisk: 1, offTrack: 1, stale: 1, aligned: 3, awaitingApproval: 1, alignedPercent: 60, weekly: [0, 1, 0, 2, 1, 0, 3, 2] },
  targets: { count: 2, behind: 1, averageAchievement: 55 },
  oneOnOnes: { held: 2, previousHeld: 1, peopleWithNone: 2, weekly: [0, 0, 1, 0, 0, 1, 0, 1] },
  feedback: { asked: 3, responded: 2, responseRate: 67 },
  reviews: { cycle: { id: fakeId(77), name: 'Second half 2026', state: 'manager_review' }, total: 2, awaitingSelf: 1, awaitingManager: 1, inCalibration: 0, published: 0, acknowledged: 0, managerDonePercent: 0 },
  items: ITEMS,
};

const EMPTY: WsInsightsOverview = {
  ...OVERVIEW,
  people: 1,
  items: [figures(1, 'HR Admin A')],
  goals: { active: 0, onTrack: 0, atRisk: 0, offTrack: 0, stale: 0, aligned: 0, awaitingApproval: 0, alignedPercent: null, weekly: [0, 0, 0, 0, 0, 0, 0, 0] },
  targets: { count: 0, behind: 0, averageAchievement: null },
  oneOnOnes: { held: 0, previousHeld: 0, peopleWithNone: 1, weekly: [0, 0, 0, 0, 0, 0, 0, 0] },
  feedback: { asked: 0, responded: 0, responseRate: null },
  reviews: { cycle: null, total: 0, awaitingSelf: 0, awaitingManager: 0, inCalibration: 0, published: 0, acknowledged: 0, managerDonePercent: null },
};

const read = (answer: (department: string | undefined) => WsInsightsOverview | Response) => on(WS_INSIGHTS_ENDPOINTS['API-350'], ({ query }) => answer(query.department));
const reads = (worker: FakeWorker) => worker.calls.filter((call) => call.startsWith('GET /api/v1/insights')).length;
const press = (name: string) => act(() => fireEvent.click(screen.getByRole('button', { name })));
const main = () => within(screen.getByRole('main'));
const personOf = (row: HTMLElement): string | null => within(row).getByRole('rowheader').querySelector('[class*="name"]')?.textContent ?? null;

/** `openApp` at /insights, once its read has answered: on a slow machine the first `<h1>` is the skeleton's. */
async function openInsights(worker: FakeWorker, path = '/insights') {
  const app = await openApp(path, worker);
  await waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());
  return app;
}

describe('Insights: the overview', () => {
  it('leads with what needs attention, then the figures, each with the people behind it one press away', async () => {
    const worker = signedIn(MANAGER, read(() => OVERVIEW));
    await openInsights(worker);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(INSIGHTS.title);
    expect(document.title).toBe('Insights · PMS');
    // the first section is what needs attention, as the UX rules ask
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h2) => h2.textContent);
    expect(headings[0]).toBe(INSIGHTS.attention.title);
    const attention = screen.getByRole('region', { name: INSIGHTS.attention.title });
    const lines = within(attention).getAllByRole('listitem');
    // a count animates up from 0 (its final figure is read from the start), so each line is checked for its label, its figure and its link
    const expected: [string, string][] = [
      [INSIGHTS.attention.rows.goals_stale, '1'],
      [INSIGHTS.attention.rows.goals_awaiting_approval, '1'],
      [INSIGHTS.attention.rows.goals_off_track, '1'],
      [INSIGHTS.attention.rows.meetings_none, '2'],
      [INSIGHTS.attention.rows.targets_behind, '1'],
      [INSIGHTS.attention.rows.feedback_pending, '1'],
    ];
    expect(lines).toHaveLength(expected.length);
    lines.forEach((line, index) => {
      const [label, count] = expected[index] as [string, string];
      expect(line.textContent?.startsWith(`${label}${count}`), label).toBe(true);
      // six lines share the words "See people", so each link's name says which line it opens
      expect(within(line).getByRole('link', { name: INSIGHTS.attention.seeLabel(label) }).textContent).toBe(INSIGHTS.attention.see);
    });
    // four tiles, each with a comparison that is the link to its people
    for (const label of [INSIGHTS.tiles.goals, INSIGHTS.tiles.aligned, INSIGHTS.tiles.targets, INSIGHTS.tiles.meetings]) {
      expect(main().getByRole('group', { name: label })).toBeTruthy();
    }
    expect(main().getByRole('link', { name: INSIGHTS.tiles.stale(1) }).getAttribute('href')).toBe('/insights?figure=goals_stale');
    expect(main().getByRole('link', { name: INSIGHTS.tiles.behind(1, 2) }).getAttribute('href')).toBe('/insights?figure=targets_behind');
    expect(main().getByRole('link', { name: /Up 1/ }).getAttribute('href')).toBe('/insights?figure=meetings_held');
    // the charts say their figures in words
    expect(main().getByRole('group', { name: INSIGHTS.goals.chart })).toBeTruthy();
    expect(main().getByRole('img', { name: INSIGHTS.feedback.chart })).toBeTruthy();
    expect(main().getByRole('img', { name: INSIGHTS.reviews.chart })).toBeTruthy();
    expect(screen.getByText(INSIGHTS.reviews.cycle('Second half 2026', 'manager review'))).toBeTruthy();
    expect(reads(worker)).toBe(1);
  });

  it('marks the three tour landmarks: the primary action, the views and the list', async () => {
    await openInsights(signedIn(MANAGER, read(() => OVERVIEW)));
    const primary = document.querySelector('[data-tour="insights.primary"]');
    expect(primary?.textContent).toBe(INSIGHTS.download);
    expect(document.querySelector('[data-tour="insights.views"] [role="tablist"]')).toBeTruthy();
    expect(document.querySelector('[data-tour="insights.list"]')).toBeTruthy();
  });

  it("opens the people behind a figure in a drawer by its address, over the page, and Back is its Close", async () => {
    const worker = signedIn(MANAGER, read(() => OVERVIEW));
    const { router } = await openInsights(worker, '/insights?figure=goals_stale');
    const drawer = await screen.findByRole('dialog', { name: INSIGHTS.drawer.titles.goals_stale });
    expect(within(drawer).getByText(INSIGHTS.drawer.count(1))).toBeTruthy();
    expect(within(drawer).getByText('Report A1')).toBeTruthy();
    expect(within(drawer).getByText(INSIGHTS.drawer.unit.goals_stale(1))).toBeTruthy();
    expect(within(drawer).queryByText('Report A2')).toBeNull();
    expect(reads(worker)).toBe(1); // the drawer reads nothing
    await act(() => fireEvent.click(within(drawer).getAllByRole('button', { name: INSIGHTS.drawer.close })[0] as HTMLElement));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(router.state.location.search).not.toHaveProperty('figure');
  });

  it('opens a figure from the page: the press changes the address, the list under it is not read again', async () => {
    const worker = signedIn(MANAGER, read(() => OVERVIEW));
    const { router } = await openInsights(worker);
    // the app's React Aria router provider turns a link press into this navigation (the fake app mounts without it)
    const link = within(screen.getByRole('region', { name: INSIGHTS.attention.title })).getByRole('link', { name: INSIGHTS.attention.seeLabel(INSIGHTS.attention.rows.meetings_none) });
    expect(link.getAttribute('href')).toBe('/insights?figure=meetings_none');
    await act(() => router.navigate({ href: link.getAttribute('href') ?? '' }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ figure: 'meetings_none' }));
    const drawer = await screen.findByRole('dialog', { name: INSIGHTS.drawer.titles.meetings_none });
    expect(within(drawer).getByText(INSIGHTS.drawer.count(2))).toBeTruthy();
    expect(within(drawer).getByText(INSIGHTS.drawer.lastOn('Tue 20 Oct'))).toBeTruthy();
    expect(within(drawer).getByText(INSIGHTS.drawer.noLast)).toBeTruthy();
    expect(reads(worker)).toBe(1);
  });
});

describe('Insights: the people', () => {
  it('lists each person with their figures, sorted by the URL, and a row opens that person in a drawer', async () => {
    const worker = signedIn(MANAGER, read(() => OVERVIEW));
    const { router } = await openInsights(worker, '/insights?tab=people&sort=goals&dir=desc');
    const table = screen.getByRole('table', { name: INSIGHTS.people.caption });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map(personOf)).toEqual(['Report A1', 'Report A2', 'Report A3']); // goals, most first
    const first = within(rows[0] as HTMLElement).getAllByRole('cell').map((cell) => cell.textContent);
    expect(first).toContain(`${INSIGHTS.people.columns.aligned}33%`);
    expect(first).toContain(`${INSIGHTS.people.columns.feedback}1 / 2`);
    expect(within(rows[0] as HTMLElement).getByText(INSIGHTS.reviews.stageShort.awaiting_manager)).toBeTruthy();
    expect(within(rows[2] as HTMLElement).getByText(INSIGHTS.people.noReview)).toBeTruthy();
    // a person with no one-on-one has "Never", not a blank
    expect(within(rows[2] as HTMLElement).getByText(INSIGHTS.people.never)).toBeTruthy();

    const link = within(rows[1] as HTMLElement).getByRole('link', { name: /Report A2/ });
    expect(link.getAttribute('href')).toBe(`/insights?tab=people&sort=goals&dir=desc&person=${fakeId(2)}`); // the tab and the sort stay
    await act(() => router.navigate({ href: link.getAttribute('href') ?? '' }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ tab: 'people', person: fakeId(2) }));
    const drawer = await screen.findByRole('dialog', { name: 'Report A2' });
    expect(within(drawer).getByText(INSIGHTS.person.goalsValue(2, 2, 0, 0))).toBeTruthy();
    expect(reads(worker)).toBe(1);
  });

  it('sorts the other way round, with people who have no value last', async () => {
    await openInsights(signedIn(MANAGER, read(() => OVERVIEW)), '/insights?tab=people&sort=aligned&dir=asc');
    const names = within(screen.getByRole('table')).getAllByRole('row').slice(1).map(personOf);
    expect(names).toEqual(['Report A1', 'Report A2', 'Report A3']); // 33, 100, none: the one with no value is last
  });

  it('reads again for a department, and only for a department', async () => {
    const worker = signedIn(ADMIN, read((department) => (department === DEPT_B.id ? { ...OVERVIEW, departmentId: DEPT_B.id, people: 0, items: [], departments: [DEPT_A, DEPT_B] } : { ...OVERVIEW, departments: [DEPT_A, DEPT_B] })));
    const { router, go } = await openInsights(worker);
    expect(reads(worker)).toBe(1);
    await act(() => router.navigate({ href: '/insights?tab=people&sort=goals' }));
    expect(reads(worker)).toBe(1); // a tab and a sort are views of the same answer
    await go(`/insights?tab=people&department=${DEPT_B.id}`);
    await waitFor(() => expect(reads(worker)).toBe(2));
    expect(worker.calls.at(-1)).toContain(`department=${DEPT_B.id}`);
    expect(await screen.findByText(INSIGHTS.people.none.title)).toBeTruthy();
    expect(screen.getByRole('button', { name: INSIGHTS.people.none.action })).toBeTruthy();
  });
});

/** The levels of the page's headings in reading order (the open drawer is a dialog of its own and not part of the page). */
const outline = (): number[] => [...document.querySelectorAll<HTMLElement>('main h1, main h2, main h3, main h4')].filter((heading) => heading.closest('[role="dialog"]') === null).map((heading) => Number(heading.tagName.slice(1)));

/** Each heading is at most one level below the one before it, and the first is the page's h1. */
const neverSkips = (levels: number[]): boolean => levels[0] === 1 && levels.every((level, index) => index === 0 || level <= (levels[index - 1] as number) + 1);

describe('Insights: accessibility', () => {
  it('has one h1, then headings that never skip: the cards are sections of their own beside "Needs attention"', async () => {
    await openInsights(signedIn(MANAGER, read(() => OVERVIEW)));
    const levels = outline();
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    expect(neverSkips(levels)).toBe(true);
    // needs attention and the four cards, each a topic of its own at the same level
    expect(levels).toEqual([1, 2, 2, 2, 2, 2]);
  });

  it('keeps the empty states of the People tab at the level right under the h1', async () => {
    await openInsights(signedIn(ADMIN, read(() => ({ ...EMPTY, people: 0, items: [] }))), '/insights?tab=people');
    expect(screen.getByText(INSIGHTS.people.none.addTitle)).toBeTruthy();
    expect(outline()).toEqual([1, 2]);
    cleanup();
    await openInsights(signedIn(MANAGER, read((department) => ({ ...EMPTY, people: 0, items: [], departmentId: department ?? null }))), `/insights?tab=people&department=${DEPT_B.id}`);
    expect(screen.getByText(INSIGHTS.people.none.title)).toBeTruthy();
    expect(outline()).toEqual([1, 2]);
  });

  it('returns focus to the link that opened a drawer when it closes', async () => {
    const { router } = await openInsights(signedIn(MANAGER, read(() => OVERVIEW)));
    const link = within(screen.getByRole('region', { name: INSIGHTS.attention.title })).getByRole('link', { name: INSIGHTS.attention.seeLabel(INSIGHTS.attention.rows.goals_stale) });
    act(() => link.focus());
    await act(() => router.navigate({ href: link.getAttribute('href') ?? '' }));
    const drawer = await screen.findByRole('dialog', { name: INSIGHTS.drawer.titles.goals_stale });
    await waitFor(() => expect(drawer.contains(document.activeElement)).toBe(true)); // focus moved in
    await act(() => fireEvent.click(within(drawer).getAllByRole('button', { name: INSIGHTS.drawer.close })[0] as HTMLElement));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(link));
  });
});

describe('Insights: nothing to show yet', () => {
  it('says there is nothing to measure, with one action: to add people, for an admin on their own', async () => {
    const { router } = await openInsights(signedIn(ADMIN, read(() => EMPTY)));
    expect(screen.getByRole('heading', { level: 2, name: INSIGHTS.empty.title })).toBeTruthy();
    // the buttons besides the filters' own: the page's one action and the empty state's
    const buttons = main().getAllByRole('button').filter((button) => button.closest('[data-component="select"]') === null);
    expect(buttons.map((button) => button.textContent)).toEqual([INSIGHTS.download, INSIGHTS.people.none.add]);
    expect(document.querySelector('[data-tour="insights.list"]')).toBeTruthy();
    await press(INSIGHTS.people.none.add);
    await waitFor(() => expect(router.state.location.pathname).toBe('/people'));
  });

  it('offers an admin on their own to add people from the empty People tab too, and nothing while viewing as someone', async () => {
    const alone = { ...EMPTY, people: 0, items: [] };
    await openInsights(signedIn(ADMIN, read(() => alone)), '/insights?tab=people');
    expect(screen.getByText(INSIGHTS.people.none.addTitle)).toBeTruthy();
    expect(main().getByRole('button', { name: INSIGHTS.people.none.add })).toBeTruthy();
    cleanup();
    const viewing = { ...ADMIN, viewingAs: { displayName: 'HR Admin A', startedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 1_800_000).toISOString() } };
    await openInsights(signedIn(viewing, read(() => alone)), '/insights?tab=people');
    expect(screen.getByText(INSIGHTS.people.none.addTitle)).toBeTruthy();
    expect(main().queryByRole('button', { name: INSIGHTS.people.none.add })).toBeNull();
  });

  it('gives a department with nobody in it a way back to every department on the overview too, not a dead end', async () => {
    const worker = signedIn(MANAGER, read((department) => (department === undefined ? OVERVIEW : { ...EMPTY, people: 0, items: [], departmentId: department })));
    const { router } = await openInsights(worker, `/insights?department=${DEPT_B.id}`);
    expect(screen.getByRole('heading', { level: 2, name: INSIGHTS.people.none.title })).toBeTruthy();
    expect(screen.queryByText(INSIGHTS.empty.title)).toBeNull();
    await press(INSIGHTS.people.none.action);
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('department'));
    expect(await screen.findByText(INSIGHTS.attention.rows.goals_stale)).toBeTruthy();
  });

  it('points a manager to the goals instead', async () => {
    const { router } = await openInsights(signedIn(MANAGER, read(() => ({ ...EMPTY, people: 2, items: [figures(1, 'Report A1'), figures(2, 'Report A2')] }))));
    await press(INSIGHTS.empty.action);
    await waitFor(() => expect(router.state.location.pathname).toBe('/goals'));
  });

  it('shows the review ring and its rows at zero when no cycle is running, in the same boxes', async () => {
    await openInsights(signedIn(MANAGER, read(() => ({ ...OVERVIEW, reviews: EMPTY.reviews }))));
    expect(screen.getByText(INSIGHTS.reviews.noCycle)).toBeTruthy();
    expect(main().getAllByRole('progressbar')).toHaveLength(5);
  });
});

describe('Insights: loading and errors', () => {
  it("shows its skeleton after 300 ms, in the page's own boxes and busy, then the page once", async () => {
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const worker = signedIn(MANAGER, on(WS_INSIGHTS_ENDPOINTS['API-350'], () => ready.then(() => OVERVIEW)));
    const { router } = await openApp('/home', worker);
    act(() => {
      void router.navigate({ to: '/insights' });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    const region = document.querySelector('main [aria-busy="true"]');
    expect(region?.getAttribute('data-skeleton')).toBe('shown');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(INSIGHTS.title);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h2) => h2.textContent)).toContain(INSIGHTS.attention.title);
    // the page's one action is not operable until there is something to download: pending, not a button that does nothing
    expect(screen.getByRole('button', { name: PAGE_STATES.reloading }).getAttribute('aria-disabled')).toBe('true');
    expect(region?.querySelectorAll('[data-component="stat-tile"]')).toHaveLength(4);
    expect(region?.querySelectorAll('[data-component="skeleton-bar"]').length).toBeGreaterThan(10);
    // the filter row is drawn while loading, so the figures under it do not move when the answer comes
    expect(within(region as HTMLElement).getByRole('group', { name: INSIGHTS.filters.label })).toBeTruthy();
    act(() => answer());
    await act(() => vi.advanceTimersByTimeAsync(250));
    await waitFor(() => expect(document.querySelector('main [aria-busy]')).toBeNull());
    expect(main().getByText(INSIGHTS.attention.rows.goals_stale)).toBeTruthy();
    expect(announced().filter((said) => said === INSIGHTS.title)).toHaveLength(1);
  });

  it('says it has nothing to show when the read fails on the first visit, and its button reads again', async () => {
    let up = false;
    const worker = signedIn(MANAGER, read(() => (up ? OVERVIEW : apiError('INTERNAL', 500))));
    await openInsights(worker);
    expect(screen.getByText(INSIGHTS.failed)).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    up = true;
    await press(PAGE_STATES.reload);
    expect(await screen.findByText(INSIGHTS.attention.title)).toBeTruthy();
    expect(reads(worker)).toBe(2);
  });

  it('is "Page not found" for a person with nobody to look at: the page has no basis to exist for them', async () => {
    await openApp('/insights', signedIn({}, read(() => apiError('NOT_FOUND', 404))));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/not found/i));
  });
});

describe('Insights: Download CSV', () => {
  it('makes a file of the people in the order on screen, and says so', async () => {
    const created: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      created.push(blob as Blob);
      return 'blob:synthetic';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clicked: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this.download);
    });
    const hostile = figures(4, '=HYPERLINK("x")', { person: wsPerson(4, '=HYPERLINK("x")', { designation: 'Lead, Platform', department: DEPT_A }) });
    await openInsights(signedIn(MANAGER, read(() => ({ ...OVERVIEW, people: 4, items: [...ITEMS, hostile] }))), '/insights?tab=people&sort=goals&dir=desc');
    await press(INSIGHTS.download);
    expect(clicked).toEqual([INSIGHTS.csv.file(clicked[0]?.slice(9, 19) ?? '')]);
    expect((await screen.findAllByText(INSIGHTS.csv.done(4))).length).toBeGreaterThan(0);
    expect(created).toHaveLength(1);
    const text = await created[0]!.text();
    expect(text.startsWith(String.fromCodePoint(0xfeff))).toBe(true); // a byte order mark, so a spreadsheet reads UTF-8
    const lines = text.slice(1).trimEnd().split('\r\n');
    expect(lines[0]).toBe(INSIGHTS.csv.header.join(','));
    expect(lines).toHaveLength(5);
    expect(lines[1]).toBe(`Report A1,Engineer,Department A,3,2,1,1,33,1,1,10,2,2026-12-02,1,2,${INSIGHTS.reviews.stageShort.awaiting_manager}`); // a stage in words
    expect(lines[3]).toBe('"\'=HYPERLINK(""x"")","Lead, Platform",Department A,0,0,0,0,,0,0,,0,,0,0,'); // a formula is kept as text; commas and quotes are quoted; the two with no goals follow by name
  });
});

describe('Insights: while viewing as someone', () => {
  it('keeps what is read and the download, and offers no write, since there is none', async () => {
    const worker = signedIn(
      { ...MANAGER, viewingAs: { displayName: 'HR Admin A', startedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 1_800_000).toISOString() } },
      read(() => OVERVIEW),
    );
    await openInsights(worker);
    expect(main().getByRole('button', { name: INSIGHTS.download }).getAttribute('aria-disabled')).toBeNull();
    expect(main().getByText(INSIGHTS.attention.rows.goals_stale)).toBeTruthy();
    expect(worker.calls.some((call) => call.startsWith('POST'))).toBe(false);
  });
});
