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
import { expectOneLineRows } from '../../testing/oneLine.ts';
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
  targets: { count: 2, behind: 1, averageAchievement: 55, averageElapsed: 80 },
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
  targets: { count: 0, behind: 0, averageAchievement: null, averageElapsed: null },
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

describe('Insights: who may open it', () => {
  it('shows an employee the app\'s "Page not found" without asking the API (no refused read, no console error)', async () => {
    const worker = signedIn({ capabilities: ['tasks.checkins'] as never[] }, read(() => OVERVIEW));
    await openApp('/insights', worker);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Page not found'));
    expect(reads(worker)).toBe(0);
    expect(document.title).toBe('Page not found · PMS');
  });
});

describe('Insights: the overview', () => {
  it('leads with the figures, then the week and what needs attention, each with the people behind it one press away', async () => {
    const worker = signedIn(MANAGER, read(() => OVERVIEW));
    await openInsights(worker);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(INSIGHTS.title);
    expect(document.title).toBe('Insights · PMS');
    // the chart row: the week's activity, then what needs attention; the panel row: goals, feedback and reviews
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h2) => h2.textContent);
    expect(headings).toEqual([INSIGHTS.activity.title, INSIGHTS.attention.title, INSIGHTS.goals.title, INSIGHTS.feedback.title, 'Second half 2026']); // the reviews card is titled by its cycle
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
      expect(line.textContent?.startsWith(`${label} ${count}`), label).toBe(true);
      // the whole row is the link: its name starts with the words and figure it shows (WCAG 2.5.3), then says where it goes
      const row = within(line).getByRole('link', { name: INSIGHTS.attention.rowName(label, Number(count)) });
      // (as axe reads it, punctuation set aside)
      const plain = (text: string | null | undefined): string => (text ?? '|').replace(/[^\p{L}\p{N} ]/gu, '').toLowerCase();
      expect(plain(row.getAttribute('aria-label')).startsWith(plain(row.textContent)), label).toBe(true);
    });
    // four tiles; a figure with people behind it is the link to them, and its line adds a fact the value does not say
    for (const label of [INSIGHTS.tiles.goals, INSIGHTS.tiles.aligned, INSIGHTS.tiles.targets, INSIGHTS.tiles.meetings]) {
      expect(main().getByRole('group', { name: label })).toBeTruthy();
    }
    const strip = within(screen.getByRole('group', { name: INSIGHTS.tiles.label }));
    expect(strip.getByText(INSIGHTS.tiles.stale(1, 5))).toBeTruthy();
    // the average's line says what the average is over, not how many are behind: that is the attention list's row, so it is said once
    expect(strip.getByText(INSIGHTS.tiles.across(2))).toBeTruthy();
    expect(strip.queryByText(/\d+ (of \d+ )?behind/)).toBeNull();
    expect(strip.getByRole('link', { name: INSIGHTS.tiles.showUnaligned }).getAttribute('href')).toBe('/insights?figure=goals_unaligned');
    expect(strip.getByRole('link', { name: INSIGHTS.tiles.showBehind }).getAttribute('href')).toBe('/insights?figure=targets_behind');
    expect(strip.getByRole('link', { name: INSIGHTS.tiles.showHeld }).getAttribute('href')).toBe('/insights?figure=meetings_held');
    // the charts say their figures in words, and the legend carries the totals
    expect(main().getByRole('group', { name: INSIGHTS.activity.chart })).toBeTruthy();
    const legend = document.querySelector('[data-component="chart-legend"]')?.textContent ?? '';
    expect(legend).toContain(`${INSIGHTS.activity.goals}9`);
    expect(legend).toContain(`${INSIGHTS.activity.meetings}3`);
    expect(main().getByRole('list', { name: INSIGHTS.goals.chart })).toBeTruthy(); // the kit's bar list: a row for each status
    expect(main().getByRole('img', { name: INSIGHTS.feedback.chart })).toBeTruthy();
    expect(main().getByRole('list', { name: INSIGHTS.reviews.chart })).toBeTruthy();
    // the cycle's state is the card's one chip, its name the foot
    const cycle = screen.getByRole('region', { name: INSIGHTS.reviews.cycleName('Second half 2026') });
    const chip = within(cycle).getByText(INSIGHTS.reviews.cycleStates.manager_review);
    // ... which sits in the card's body: a chip is not one of the header's slots (title, info, view switch, filter, expand, menu)
    expect(cycle.querySelector('[data-slot="actions"]')).toBeNull();
    expect(cycle.firstElementChild?.contains(chip)).toBe(false); // the card's first child is its header
    expect(reads(worker)).toBe(1);
  });

  it('marks the three tour landmarks: the primary action, the views and the list', async () => {
    await openInsights(signedIn(MANAGER, read(() => OVERVIEW)));
    const primary = document.querySelector('[data-tour="insights.primary"]');
    expect(primary?.textContent).toBe(INSIGHTS.download);
    expect(document.querySelector('[data-tour="insights.views"][role="tablist"]')).toBeTruthy();
    expect(document.querySelector('[data-tour="insights.list"]')).toBeTruthy();
  });

  it('gives a count of none no link and the muted words of a row with nothing behind it, and no figure a colour of its own', async () => {
    await openInsights(signedIn(MANAGER, read(() => ({ ...OVERVIEW, goals: { ...OVERVIEW.goals, stale: 0 } }))));
    const row = within(screen.getByRole('region', { name: INSIGHTS.attention.title })).getByText(INSIGHTS.attention.rows.goals_stale).closest('li') as HTMLElement;
    expect(within(row).queryByRole('link')).toBeNull();
    expect(row.textContent).toBe(`${INSIGHTS.attention.rows.goals_stale} 0`);
    // only the average achievement is coloured (by pace, as the Targets page colours it): no count here is good or bad on its own
    const coloured = [...document.querySelectorAll('[data-component="kpi-strip-item"][data-tone]')];
    expect(coloured).toHaveLength(1);
    expect(coloured[0]?.getAttribute('aria-labelledby')).toBeTruthy();
    // a count is ink, of none or of some: only a glyph takes its state's colour, and a row of none keeps it muted
    expect(row.querySelector('[data-tone]')).toBeNull();
    expect(document.querySelectorAll('[data-urgency]')).toHaveLength(0);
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
    const link = within(screen.getByRole('region', { name: INSIGHTS.attention.title })).getByRole('link', { name: INSIGHTS.attention.rowName(INSIGHTS.attention.rows.meetings_none, 2) });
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
    expect(expectOneLineRows(table)).toHaveLength(3); // 44 high: the person's role is in their drawer, not under their name
    const first = within(rows[0] as HTMLElement).getAllByRole('cell').map((cell) => cell.textContent);
    expect(first).toContain(`${INSIGHTS.people.columns.aligned}33%`);
    expect(first).toContain(`${INSIGHTS.people.columns.feedback}${INSIGHTS.people.feedbackPair('1', '2')}`); // each count with its word, not "1 / 2"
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

  it('sorts by a column header, in the address, and the other way round on a second press', async () => {
    const { router } = await openInsights(signedIn(MANAGER, read(() => OVERVIEW)), '/insights?tab=people');
    const header = (name: string) => within(screen.getByRole('table')).getByRole('button', { name: new RegExp(name) });
    await act(() => fireEvent.click(header(INSIGHTS.people.columns.goals)));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ tab: 'people', sort: 'goals' }));
    expect(router.state.location.search).not.toHaveProperty('dir');
    await act(() => fireEvent.click(header(INSIGHTS.people.columns.goals)));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ sort: 'goals', dir: 'desc' }));
  });

  it('pages a long list: 10 rows at a time under the header, with the range and the buttons in the card foot', async () => {
    const many = Array.from({ length: 25 }, (_, index) => figures(index + 1, `Report B${String(index + 1).padStart(2, '0')}`));
    await openInsights(signedIn(MANAGER, read(() => ({ ...OVERVIEW, people: 25, items: many }))), '/insights?tab=people');
    const card = screen.getByRole('region', { name: INSIGHTS.people.cardTitle });
    expect(within(screen.getByRole('table')).getAllByRole('row').slice(1)).toHaveLength(10);
    expect(within(card).getByText(INSIGHTS.people.pager.range(1, 10, 25))).toBeTruthy();
    await act(() => fireEvent.click(within(card).getByRole('button', { name: INSIGHTS.people.pager.next })));
    await waitFor(() => expect(within(card).getByText(INSIGHTS.people.pager.range(11, 20, 25))).toBeTruthy());
    expect(personOf(within(screen.getByRole('table')).getAllByRole('row')[1] as HTMLElement)).toBe('Report B11');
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
    expect(await screen.findByText(INSIGHTS.people.none.message)).toBeTruthy();
    expect(screen.getByRole('button', { name: INSIGHTS.people.none.action })).toBeTruthy();
    expect(screen.getByRole('region', { name: INSIGHTS.people.cardTitle })).toBeTruthy(); // the empty state is in the card, which keeps its place
  });
});

/** The levels of the page's headings in reading order (the open drawer is a dialog of its own and not part of the page). */
const outline = (): number[] => [...document.querySelectorAll<HTMLElement>('main h1, main h2, main h3, main h4')].filter((heading) => heading.closest('[role="dialog"]') === null).map((heading) => Number(heading.tagName.slice(1)));

/** Each heading is at most one level below the one before it, and the first is the page's h1. */
const neverSkips = (levels: number[]): boolean => levels[0] === 1 && levels.every((level, index) => index === 0 || level <= (levels[index - 1] as number) + 1);

describe('Insights: accessibility', () => {
  it('has one h1, then headings that never skip: five cards, each a topic of its own at the same level', async () => {
    await openInsights(signedIn(MANAGER, read(() => OVERVIEW)));
    const levels = outline();
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    expect(neverSkips(levels)).toBe(true);
    expect(levels).toEqual([1, 2, 2, 2, 2, 2]);
  });

  it('keeps the empty states of the People tab in the card, as one muted line under its heading', async () => {
    await openInsights(signedIn(ADMIN, read(() => ({ ...EMPTY, people: 0, items: [] }))), '/insights?tab=people');
    expect(screen.getByText(INSIGHTS.people.none.addMessage)).toBeTruthy();
    expect(outline()).toEqual([1, 2]);
    cleanup();
    await openInsights(signedIn(MANAGER, read((department) => ({ ...EMPTY, people: 0, items: [], departmentId: department ?? null }))), `/insights?tab=people&department=${DEPT_B.id}`);
    expect(screen.getByText(INSIGHTS.people.none.message)).toBeTruthy();
    expect(outline()).toEqual([1, 2]);
  });

  it('returns focus to the link that opened a drawer when it closes', async () => {
    const { router } = await openInsights(signedIn(MANAGER, read(() => OVERVIEW)));
    const link = within(screen.getByRole('region', { name: INSIGHTS.attention.title })).getByRole('link', { name: INSIGHTS.attention.rowName(INSIGHTS.attention.rows.goals_stale, 1) });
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
    expect(screen.getByText(INSIGHTS.empty.message(true))).toBeTruthy(); // an admin leads no one directly: the line speaks of people, not "the people you lead"
    expect(screen.getByRole('main').textContent).not.toMatch(/\bof 0\b|\b0%/); // a figure over nothing is not a zero
    // the buttons besides the department filter and the info tips: the page's one action and the empty state's
    const buttons = main().getAllByRole('button').filter((button) => !(button.textContent ?? '').startsWith(INSIGHTS.filters.department) && !(button.getAttribute('aria-label') ?? '').startsWith('About '));
    expect(buttons.map((button) => button.textContent)).toEqual([INSIGHTS.download, INSIGHTS.people.none.add]);
    expect(document.querySelector('[data-tour="insights.list"]')).toBeTruthy();
    await press(INSIGHTS.people.none.add);
    await waitFor(() => expect(router.state.location.pathname).toBe('/people'));
  });

  it('says the people a manager leads, for a manager who is not an admin', async () => {
    await openInsights(signedIn(MANAGER, read(() => EMPTY)));
    expect(screen.getByText(INSIGHTS.empty.message(false))).toBeTruthy();
    expect(INSIGHTS.empty.message(false)).toContain('the people you lead');
    expect(INSIGHTS.empty.message(true)).not.toContain('you lead');
  });

  it('offers an admin on their own to add people from the empty People tab too, and nothing while viewing as someone', async () => {
    const alone = { ...EMPTY, people: 0, items: [] };
    await openInsights(signedIn(ADMIN, read(() => alone)), '/insights?tab=people');
    expect(screen.getByText(INSIGHTS.people.none.addMessage)).toBeTruthy();
    expect(main().getByRole('button', { name: INSIGHTS.people.none.add })).toBeTruthy();
    cleanup();
    const viewing = { ...ADMIN, viewingAs: { displayName: 'HR Admin A', startedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 1_800_000).toISOString() } };
    await openInsights(signedIn(viewing, read(() => alone)), '/insights?tab=people');
    expect(screen.getByText(INSIGHTS.people.none.addMessage)).toBeTruthy();
    expect(main().queryByRole('button', { name: INSIGHTS.people.none.add })).toBeNull();
  });

  it('gives a department with nobody in it a way back to every department on the overview too, not a dead end', async () => {
    const worker = signedIn(MANAGER, read((department) => (department === undefined ? OVERVIEW : { ...EMPTY, people: 0, items: [], departmentId: department })));
    const { router } = await openInsights(worker, `/insights?department=${DEPT_B.id}`);
    expect(screen.getByText(INSIGHTS.people.none.message)).toBeTruthy();
    expect(screen.queryByText(INSIGHTS.empty.message(false))).toBeNull();
    await press(INSIGHTS.people.none.action);
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('department'));
    expect(await screen.findByText(INSIGHTS.attention.rows.goals_stale)).toBeTruthy();
  });

  it('points a manager to the goals instead', async () => {
    const { router } = await openInsights(signedIn(MANAGER, read(() => ({ ...EMPTY, people: 2, items: [figures(1, 'Report A1'), figures(2, 'Report A2')] }))));
    await press(INSIGHTS.empty.action);
    await waitFor(() => expect(router.state.location.pathname).toBe('/goals'));
  });

  it('says no review cycle is running, in the reviews card, which keeps its place', async () => {
    await openInsights(signedIn(MANAGER, read(() => ({ ...OVERVIEW, reviews: EMPTY.reviews }))));
    const card = screen.getByRole('region', { name: INSIGHTS.reviews.title });
    expect(within(card).getByText(INSIGHTS.reviews.noCycle)).toBeTruthy();
    expect(within(card).queryByRole('list', { name: INSIGHTS.reviews.chart })).toBeNull();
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
    expect(document.querySelector('main [data-component="page-header"] [inert]')?.textContent).toContain(INSIGHTS.download);
    expect(region?.querySelectorAll('[data-component="kpi-strip-item"]')).toHaveLength(4);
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

describe('Insights: words that read like a person wrote them', () => {
  it('names what the two figures of the feedback column are, and what a person\'s goals and targets are counted in', () => {
    expect(INSIGHTS.people.feedbackPair('1', '3')).toBe('1 given · 3 received');
    expect(INSIGHTS.person.goalsValue(1, 1, 0, 0)).toBe('1 goal: 1 on track, 0 at risk, 0 off track');
    expect(INSIGHTS.person.goalsValue(3, 1, 1, 1)).toMatch(/^3 goals: /);
    expect(INSIGHTS.person.targetsValue(2, 1, 40)).toBe('2 targets: 1 behind pace, 40% achieved on average');
    expect(INSIGHTS.person.targetsValue(1, 0, null)).toBe('1 target: 0 behind pace');
  });
});
