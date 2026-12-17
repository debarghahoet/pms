// @vitest-environment happy-dom
// Home, the dashboard, on API-330 through the fake Worker: its data (what needs the person, the figures and the cards
// with their links), the empty workspace, a failed read, the skeleton, the period in the URL, the getting-started
// list and the one write it has (hiding it), and view-only mode. Synthetic people, named by role.
import { type Session, TASK_ENDPOINTS, type Task, WS_HOME_ENDPOINTS, type WsHome, type WsHomeChecklist, WS_HOME_CHECKLIST_STEPS } from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGE_STATES } from '../../shared/copy.ts';
import { KEPT_FRESH_MS } from '../../shared/load.ts';
import { VIEW_AS } from '../../shared/viewAs/index.ts';
import { announced, mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { type FakeWorker, SESSION, apiError, fakeId, on, signedIn } from '../../testing/fakeWorker.ts';
import { IDS, checkinWorker } from '../../testing/checkins.ts';
import { WRITE } from '../checkins/copy.ts';
import { HOME_PAGE } from './copy.ts';

// The chunks these tests visit, imported before them: on a busy machine a first import can outlast a findBy's second.
beforeAll(async () => {
  await Promise.all([import('./pages.tsx'), import('../tasks/pages.tsx')]);
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  mountAnnouncer();
});
afterEach(() => {
  toast.clear();
  cleanup();
  unmountAnnouncer();
  document.title = '';
  vi.useRealTimers();
});

const H = HOME_PAGE;
const TODAY = '2026-12-09';
const PERIOD = { key: '2026-Q4', from: '2026-10-01', to: '2026-12-31', previousFrom: '2026-07-01', previousTo: '2026-09-30' } as const;

/** The quarters on offer: from the first of 2025 to the current one. */
const QUARTERS = Array.from({ length: 8 }, (_, i) => `${2025 + Math.floor(i / 4)}-Q${(i % 4) + 1}`);
const PERIODS = { current: '2026-Q4', quarters: QUARTERS };

const list = (audience: WsHomeChecklist['audience'], done: readonly string[] = []): WsHomeChecklist => ({
  audience,
  dismissed: false,
  steps: WS_HOME_CHECKLIST_STEPS[audience].map((id) => ({ id, done: done.includes(id), progress: null })),
});

/** A workspace with nothing in it, as the first person to sign in finds it. */
const NO_ATTENTION = { checkinsOverdue: 0, goalsNotUpdated: 0, reviewsWaiting: 0, actionsOverdue: 0, goalsAtRisk: 0, targetsBehind: 0 };

const EMPTY: WsHome = {
  today: TODAY,
  greeting: 'morning',
  me: { id: SESSION.person.id, displayName: 'Tech Engineer A' },
  period: PERIOD,
  periods: PERIODS,
  isManager: false,
  isAdmin: false,
  attention: [],
  goals: { total: 0, onTrack: 0, atRisk: 0, offTrack: 0, closed: 0, averageProgress: null, previousTotal: 0, progressChange: null, trend: [], series: { weeks: [], mine: [], compare: null }, top: [], drafts: { total: 0, returned: 0, items: [] } },
  targets: { total: 0, behind: 0, averageAchievement: null, previousTotal: 0, previousBehind: null, achievementChange: null, trend: [], byMonth: [], top: [] },
  oneOnOnes: { upcoming: [], held: 0, previousHeld: 0, openActions: 0, overdueActions: 0, heldByMonth: [{ month: '2026-07', count: 0 }, { month: '2026-08', count: 0 }, { month: '2026-09', count: 0 }, { month: '2026-10', count: 0 }, { month: '2026-11', count: 0 }, { month: '2026-12', count: 0 }] },
  feedback: { requested: 0, previousRequested: 0, toGive: 0, received: 0, previousReceived: 0, given: 0, previousGiven: 0, receivedByMonth: [{ month: '2026-07', count: 0 }, { month: '2026-08', count: 0 }, { month: '2026-09', count: 0 }, { month: '2026-10', count: 0 }, { month: '2026-11', count: 0 }, { month: '2026-12', count: 0 }] },
  review: null,
  cycle: null,
  team: null,
  setup: null,
  checklists: [list('everyone')],
};

/** A person with work in flight. */
const BUSY: WsHome = {
  ...EMPTY,
  attention: [
    { kind: 'action_items_due', id: fakeId(10), title: null, detail: 'Tech Manager A', dueOn: '2026-12-08', count: 2 },
    { kind: 'feedback_to_give', id: fakeId(11), title: 'Q4 peer view', detail: 'Tech Engineer B', dueOn: '2026-12-12', count: 1 },
    { kind: 'key_result_stale', id: fakeId(12), title: 'Renewal rate', detail: 'Grow renewals', dueOn: null, count: 1 },
    { kind: 'target_behind', id: null, title: null, detail: null, dueOn: '2026-12-31', count: 4 },
  ],
  goals: {
    total: 3,
    onTrack: 1,
    atRisk: 1,
    offTrack: 0,
    closed: 1,
    averageProgress: 62,
    previousTotal: 2,
    progressChange: 12,
    trend: [40, 48, 55, 62],
    series: { weeks: ['2026-11-18', '2026-11-25', '2026-12-02', '2026-12-09'], mine: [40, 48, 55, 62], compare: { kind: 'company', values: [30, 35, 41, 50] } },
    top: [
      { id: fakeId(12), title: 'Grow renewals', progress: 35, status: 'at_risk', closed: false, keyResults: 2 },
      { id: fakeId(13), title: 'Cut onboarding time', progress: 80, status: 'on_track', closed: false, keyResults: 1 },
    ],
    drafts: { total: 1, returned: 1, items: [{ id: fakeId(14), title: 'Mentoring', state: 'returned' }] },
  },
  targets: {
    total: 2,
    behind: 1,
    averageAchievement: 55,
    previousTotal: 1,
    previousBehind: 1,
    achievementChange: -5,
    trend: [60, 58, 55],
    byMonth: [{ month: '2026-10', achievement: 60 }, { month: '2026-11', achievement: 58 }, { month: '2026-12', achievement: 55 }],
    top: [{ id: fakeId(20), metricName: 'Calls made', periodLabel: 'Q4', achievement: 30, pace: 'behind' }],
  },
  oneOnOnes: { upcoming: [{ id: fakeId(10), with: { id: fakeId(1), displayName: 'Tech Manager A' }, scheduledOn: '2026-12-10', startTime: '15:30' }], held: 2, previousHeld: 1, openActions: 3, overdueActions: 1, heldByMonth: [{ month: '2026-07', count: 0 }, { month: '2026-08', count: 0 }, { month: '2026-09', count: 1 }, { month: '2026-10', count: 0 }, { month: '2026-11', count: 1 }, { month: '2026-12', count: 2 }] },
  feedback: { requested: 1, previousRequested: 1, toGive: 2, received: 3, previousReceived: 1, given: 4, previousGiven: 1, receivedByMonth: [{ month: '2026-07', count: 0 }, { month: '2026-08', count: 0 }, { month: '2026-09', count: 0 }, { month: '2026-10', count: 1 }, { month: '2026-11', count: 1 }, { month: '2026-12', count: 1 }] },
  review: { cycleId: fakeId(30), reviewId: fakeId(31), cycleName: 'Half-year review', cycleState: 'self_review', selfDueOn: '2026-12-15', selfSubmitted: false, next: 'write_self', grade: null },
  cycle: { cycleId: fakeId(30), name: 'Half-year review', scope: 'self', total: 1, selfDone: 0, managerDone: 0, published: 0 },
  checklists: [list('everyone', ['first_goal', 'key_result'])],
};

const MANAGER: WsHome = {
  ...BUSY,
  isManager: true,
  attention: [...BUSY.attention, { kind: 'approvals_waiting', id: null, title: null, detail: null, dueOn: null, count: 2 }],
  team: {
    reports: 3,
    averageProgress: 48,
    goalsAtRisk: 1,
    targetsBehind: 1,
    approvalsWaiting: 2,
    assessmentsWaiting: 0,
    people: [{ person: { id: fakeId(2), displayName: 'Tech Engineer B' }, goals: 2, averageProgress: 30, targetsBehind: 1, attention: { ...NO_ATTENTION, targetsBehind: 1 } }],
  },
  checklists: [list('everyone', ['first_goal']), list('manager')],
};

const ADMIN_NEW: WsHome = {
  ...EMPTY,
  isAdmin: true,
  setup: { people: 1, departments: 0, companyGoals: 0, reviewCycleStarted: false, reviewCycleActive: false, canInvite: false },
  checklists: [list('everyone'), list('admin')],
};

const CHECKIN: Task = {
  kind: 'hold_checkin',
  state: 'pending',
  assignmentId: fakeId(40),
  recordId: null,
  programme: { id: fakeId(41), title: 'Tech growth check-ins' },
  cycle: { id: fakeId(42), periodKey: '2026-12' },
  subject: { id: fakeId(2), displayName: 'Tech Engineer B' },
  onBehalfOf: null,
  dueOn: '2026-12-11',
  closesOn: '2026-12-18',
};

const dashboard = (answer: (query: { period?: string | undefined }) => WsHome | Response) => on(WS_HOME_ENDPOINTS['API-330'], ({ query }) => answer(query));
const reads = (worker: FakeWorker) => worker.calls.filter((call) => call.startsWith('GET /api/v1/home'));

async function openHome(worker: FakeWorker, path = '/home') {
  const app = await openApp(path, worker);
  await waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());
  return app;
}

const press = (name: string | RegExp) => act(() => fireEvent.click(screen.getByRole('button', { name })));
const section = (name: string) => screen.getByRole('region', { name });
/** Opens a card's overflow menu ("More for …") and chooses one of its items. */
const choose = async (card: HTMLElement, menu: string, item: string | RegExp) => {
  await act(() => fireEvent.click(within(card).getByRole('button', { name: menu })));
  const entry = await screen.findByRole('menuitem', { name: item });
  await act(() => fireEvent.click(entry));
};
const hrefOf = (name: string | RegExp, within_: HTMLElement | null = null) =>
  (within_ ? within(within_) : screen).getByRole('link', { name }).getAttribute('href');

describe('Home: the data', () => {
  it('lists what needs the person in one compact row each, every row a link into its module, the overdue first', async () => {
    await openHome(signedIn({}, dashboard(() => BUSY)));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(H.title);
    expect(document.title).toBe('Home · PMS');
    expect(screen.getByText(H.greeting.morning)).toBeTruthy(); // the greeting adds no name
    expect(screen.queryByText(/Good morning,/)).toBeNull();
    const attention = section(H.attention.title);
    const items = within(within(attention).getByRole('list')).getAllByRole('listitem');
    expect(items.map((item) => item.querySelector('a')?.getAttribute('href'))).toEqual([
      `/one-on-ones/meetings/${fakeId(10)}`,
      `/feedback?tab=give&respond=${fakeId(11)}`,
      `/goals?objective=${fakeId(12)}`,
      '/targets?pace=behind',
    ]);
    // what to do, said once; the kind and the one form of the date under it. The words shown are the link's whole name: it has no label of
    // its own that could differ from them (WCAG 2.5.3, axe's label-content-name-mismatch), and no second "in 3 days" or "1 day late" beside the date.
    const name = (n: number): string => items[n]?.querySelector('a')?.textContent ?? '';
    expect(name(0)).toBe('2 action items with Tech Manager A 1:1 · Was due Tue 8 Dec');
    expect(name(1)).toBe('Q4 peer view Feedback · Due Sat 12 Dec');
    expect(name(2)).toBe('“Renewal rate” needs an update Goal');
    expect(name(3)).toBe('4 targets are behind pace Target');
    for (const [n, item] of items.entries()) {
      expect(item.querySelector('a')?.hasAttribute('aria-label')).toBe(false);
      expect(within(item).getByRole('link', { name: name(n) })).toBeTruthy();
    }
    expect(items[1]?.textContent).not.toContain('Tech Engineer B'); // the person is named once, in the request's own title
    // urgency is the glyph's colour, not a third ink: the late row's glyph says so, and no row has a word at its end for it
    expect(items[0]?.querySelector('[data-urgency="overdue"]')?.getAttribute('aria-hidden')).toBe('true');
    expect(items[1]?.querySelector('[data-urgency]')).toBeNull();
  });

  it('shows the four figures with their changes against the last period, each with its small chart, and every figure opens its records', async () => {
    await openHome(signedIn({}, dashboard(() => BUSY)));
    const progress = screen.getByRole('group', { name: H.kpis.progress });
    expect(progress.textContent).toContain('62');
    expect(progress.textContent).toContain('+12 pts');
    expect(progress.textContent).toContain(H.period.vs);
    expect(progress.querySelector('[data-component="sparkline"]')).not.toBeNull();
    expect(hrefOf(H.tiles.viewGoals, progress)).toBe('/goals?view=mine');
    const achievement = screen.getByRole('group', { name: H.kpis.achievement });
    expect(achievement.textContent).toContain('−5 pts');
    expect(hrefOf(H.tiles.viewTargets, achievement)).toBe('/targets');
    const held = screen.getByRole('group', { name: H.kpis.held });
    expect(held.textContent).toContain('+1');
    expect(held.querySelector('svg[role="img"]')?.getAttribute('aria-label')).toBe(H.kpis.byMonth(H.kpis.held)); // its months, as columns
    expect(hrefOf(H.kpis.viewHeld, held)).toBe('/one-on-ones');
    const feedback = screen.getByRole('group', { name: H.kpis.feedback });
    expect(feedback.textContent).toContain('+2');
    expect(hrefOf(H.feedback.viewReceived, feedback)).toBe('/feedback');
  });

  it('says there is no earlier quarter, with no change chip, when nothing of the person was in it, even if the server counted from zero', async () => {
    const first: WsHome = {
      ...BUSY,
      goals: { ...BUSY.goals, previousTotal: 0, progressChange: 57 },
      targets: { ...BUSY.targets, previousTotal: 0, achievementChange: 14 },
    };
    await openHome(signedIn({}, dashboard(() => first)));
    for (const name of [H.kpis.progress, H.kpis.achievement]) {
      const tile = screen.getByRole('group', { name });
      expect(tile.textContent).toContain(name === H.kpis.progress ? H.period.noGoalsBefore : H.period.noTargetsBefore);
      expect(tile.querySelector('[data-component="delta"]')).toBeNull();
    }
    // the counts have an earlier quarter of their own to compare with
    expect(screen.getByRole('group', { name: H.kpis.held }).querySelector('[data-component="delta"]')).not.toBeNull();
  });

  it('colours the two averages by the share of the quarter gone and leaves the counts in the neutral ink', async () => {
    await openHome(signedIn({}, dashboard(() => BUSY)));
    expect(screen.getByRole('group', { name: H.kpis.progress }).getAttribute('data-tone')).not.toBeNull();
    expect(screen.getByRole('group', { name: H.kpis.held }).getAttribute('data-tone')).toBeNull();
    expect(screen.getByRole('group', { name: H.kpis.feedback }).getAttribute('data-tone')).toBeNull();
  });

  it('draws the progress chart, mine against the company, as a line or as columns, named and summarised in words', async () => {
    await openHome(signedIn({}, dashboard(() => BUSY)));
    const card = section(H.progress.title);
    const chart = card.querySelector('[data-component="area-chart"]') as HTMLElement;
    expect(chart.getAttribute('aria-label')).toBe(H.progress.title);
    expect(chart.getAttribute('data-kind')).toBe('area');
    expect(within(card).getByText(H.progress.mine)).toBeTruthy();
    expect(within(card).getByText(H.progress.compare.company)).toBeTruthy(); // not a manager: the second line is the company's
    expect(chart.textContent).toContain('Mine went from 40% on 18 Nov to 62% on 9 Dec.');
    await act(() => fireEvent.click(within(card).getByRole('radio', { name: H.progress.asColumns })));
    expect(card.querySelector('[data-component="area-chart"]')?.getAttribute('data-kind')).toBe('columns');
    expect(card.querySelectorAll('[data-motion]').length).toBe(0); // data arriving only fades in, at the page: no column grows
  });

  it('shows the review cycle as a gauge, the achievement by month, and who is next, each card with its menu', async () => {
    await openHome(signedIn({}, dashboard(() => BUSY)));
    const cycle = section(H.cycle.title);
    expect(within(cycle).getByRole('img', { name: H.cycle.gauge }).textContent).toContain(H.cycle.summary('Half-year review', 0, 0, 0, 1));
    expect(within(cycle).getAllByText(H.cycle.of(0, 1))).toHaveLength(2);
    const months = section(H.byMonth.title);
    expect(months.querySelector('[data-component="column-chart"]')).not.toBeNull();
    expect(months.textContent).toContain('October 2026: 60%');
    // the latest month's column is solid at rest, with its callout, as the grade distribution's largest is; the others are the pale hatch (never all pale, never all solid)
    const columns = [...months.querySelectorAll('[data-component="column-chart"] svg path[d]:not([class*="outline"])')];
    expect(columns.filter((c) => c.getAttribute('fill') === null)).toHaveLength(1);
    expect(columns.at(-1)?.getAttribute('fill')).toBeNull();
    // a chart card's legend line, with its total: how far the columns moved over the months shown (60% in October, 55% now), not the achievement tile's own figure (rule 5.3)
    const legend = months.querySelector('[data-component="chart-legend"]') as HTMLElement;
    expect(legend.textContent).toBe(`${H.byMonth.series}-5 pts since Oct`);
    const next = section(H.upNext.title);
    expect(hrefOf(/Tech Manager A/, next)).toBe(`/one-on-ones/meetings/${fakeId(10)}`);
    expect(within(next).getByText('Tomorrow, 15:30 IST')).toBeTruthy();
    // the action items and the overdue count are rows of "Needs your attention", not figures here again (ui-standards 5.3)
    expect(next.textContent).not.toMatch(/action item|overdue/i);
    // every card's menu is its round three-dot button, at its top right
    for (const card of [cycle, months, next, section(H.progress.title), section(H.attention.title)]) expect(within(card).getAllByRole('button', { name: /^More for/ })).toHaveLength(1);
  });

  it("puts the person's check-in tasks in the same list, from the existing My tasks read", async () => {
    await openHome(signedIn({ capabilities: ['tasks.checkins'] }, { ...dashboard(() => BUSY), ...on(TASK_ENDPOINTS['API-007'], () => ({ tasks: [CHECKIN] })) }));
    // five rows show, so a list that fits never scrolls; "View all" opens the rest
    const items = within(within(section(H.attention.title)).getByRole('list')).getAllByRole('listitem');
    expect(items).toHaveLength(5);
    const task = items.at(-1);
    expect(task?.querySelector('a')?.textContent).toContain('Hold the check-in with Tech Engineer B');
    expect(task?.querySelector('a')?.textContent).toMatch(/^Hold the check-in with Tech Engineer B Check-in · (Due|Was due) \w{3} \d+ \w{3}$/); // one form of the date
    expect(task?.querySelector('a')?.getAttribute('href')).toBe(`/check-ins/${fakeId(40)}/edit?over=%2Fhome`);
    expect(within(section(H.attention.title)).queryByRole('button', { name: /^View all/ })).toBeNull();
  });

  it('does not ask for check-in tasks without the capability, as while viewing as someone, and says once on the card that they are left out', async () => {
    const VIEWING: Partial<Session> = { capabilities: [], viewingAs: { displayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z', expiresAt: '2026-12-09T05:30:00.000Z' } };
    const worker = signedIn(VIEWING, { ...dashboard(() => BUSY), ...on(TASK_ENDPOINTS['API-007'], () => ({ tasks: [CHECKIN] })) });
    await openHome(worker);
    expect(worker.requests.some((request) => request.url?.includes('/me/tasks'))).toBe(false);
    const card = section(H.attention.title);
    expect(within(card).getAllByText(H.attention.checkinsHidden)).toHaveLength(1);
    expect(card.textContent).not.toContain('Hold the check-in');
  });

  it('says nothing about check-in to-dos on the attention card when nobody is viewing', async () => {
    await openHome(signedIn({ capabilities: ['tasks.checkins'] }, { ...dashboard(() => BUSY), ...on(TASK_ENDPOINTS['API-007'], () => ({ tasks: [] })) }));
    expect(within(section(H.attention.title)).queryByText(H.attention.checkinsHidden)).toBeNull();
  });

  it("opens a check-in's drawer over Home when it was started from here, and its address keeps Home as it is", async () => {
    const worker = checkinWorker({ assignment: 'pending', answers: dashboard(() => BUSY) });
    const { router, history } = await openApp(`/check-ins/${IDS.assignment}/edit?over=${encodeURIComponent('/home?period=2026-Q3')}`, worker);
    await screen.findByRole('dialog', { name: WRITE.title });
    expect(router.state.location.pathname).toBe('/home');
    expect(router.state.location.search).toMatchObject({ period: '2026-Q3', write: IDS.record });
    expect(history.length).toBe(1);
    expect(reads(worker)).toHaveLength(1); // Home was read once, with the drawer open over it
    expect(document.querySelector('main h1')).not.toBeNull();
  });

  it("shows a manager's team, goals waiting for them and a way into Insights, and no one else's", async () => {
    await openHome(signedIn({}, dashboard(() => MANAGER)));
    const team = section(H.team.lookFirst);
    expect(within(team).getByText('Tech Engineer B')).toBeTruthy();
    expect(hrefOf('Tech Engineer B', team)).toBe(`/people?person=${fakeId(2)}`); // a compact table: the row is the link
    expect(within(team).getByRole('button', { name: H.team.more })).toBeTruthy(); // Insights is in the card's menu
    // goals to approve are a row of the attention list, so the figures do not count them again
    expect(within(screen.getByRole('group', { name: H.team.figures })).queryByText(/to approve|to write/)).toBeNull();
    expect(within(section(H.attention.title)).getByRole('link', { name: /2 goals are waiting for your approval/ })).toBeTruthy();
    expect(screen.queryByRole('group', { name: H.setup.title })).toBeNull();
    expect(screen.getByRole('group', { name: H.kpis.progress })).toBeTruthy();
  });

  it("puts one filled action in the header and the other in a quiet \"More actions\" menu", async () => {
    await openHome(signedIn({}, dashboard(() => BUSY)));
    const header = document.querySelector('header') as HTMLElement;
    expect(within(header).getAllByRole('button').map((button) => button.textContent || button.getAttribute('aria-label'))).toEqual([H.primary.updateProgress, H.moreActions]);
    await act(() => fireEvent.click(within(header).getByRole('button', { name: H.moreActions })));
    expect((await screen.findAllByRole('menuitem')).map((item) => item.textContent)).toEqual([H.secondary]);
    expect(screen.getByRole('menuitem', { name: H.secondary }).getAttribute('href')).toBe('/one-on-ones?schedule=new');
  });

  it("gives each line of the progress chart its total, how far it moved over the weeks shown, never an average of the line and never the figure the tile above shows (rule 5.3)", async () => {
    await openHome(signedIn({}, dashboard(() => MANAGER)));
    const legend = within(section(H.progress.title)).getByRole('list');
    const items = within(legend).getAllByRole('listitem');
    expect(items.length).toBeGreaterThan(0);
    expect(items.map((item) => item.textContent)).toEqual([`${H.progress.mine}+22 pts since 18 Nov`, `${H.progress.compare.company}+20 pts since 18 Nov`]);
    expect(legend.textContent).not.toMatch(/average/);
    expect(legend.textContent).not.toContain(`${MANAGER.goals.averageProgress}%`);
    expect(screen.getByRole('group', { name: H.kpis.progress }).textContent).toContain(String(MANAGER.goals.averageProgress));
  });

  it('leaves a line with no data out of the chart and out of its legend', async () => {
    const noCompany = { ...MANAGER, goals: { ...MANAGER.goals, series: { ...MANAGER.goals.series, compare: { kind: 'company' as const, values: [null, null, null, null] } } } };
    await openHome(signedIn({}, dashboard(() => noCompany)));
    const card = section(H.progress.title);
    expect(within(card).getAllByRole('listitem')).toHaveLength(1);
    expect(within(card).queryByText(H.progress.compare.company)).toBeNull();
  });

  it('marks the three tour landmarks', async () => {
    await openHome(signedIn({}, dashboard(() => BUSY)));
    expect(document.querySelector('[data-tour="home.primary"]')?.textContent).toBe(H.primary.updateProgress);
    expect(document.querySelector('[data-tour="home.views"]')?.getAttribute('data-component')).toBe('period-picker'); // the period control, not the page under it
    expect(document.querySelector('[data-tour="home.list"]')?.textContent).toContain('Q4 peer view');
  });

});

describe('Home: the empty workspace', () => {
  it('looks finished: every card says what goes there and links to the action, and nothing needs anyone', async () => {
    await openHome(signedIn({}, dashboard(() => EMPTY)));
    const attention = section(H.attention.title);
    expect(within(attention).getByText(H.attention.empty)).toBeTruthy();
    expect(within(attention).queryByRole('list')).toBeNull();

    // each empty card is one muted line, and nothing to press: the person cannot fix it, or the header offers the action
    for (const [name, message] of [
      [H.cycle.title, H.cycle.empty('current', 'Q4 2026')],
      [H.byMonth.title, H.byMonth.empty('current', 'Q4 2026')],
      [H.upNext.title, H.upNext.empty],
      [H.attention.title, H.attention.empty],
    ] as const) {
      const card = section(name);
      expect(within(card).getByText(message)).toBeTruthy();
      expect(within(card).queryAllByRole('button').filter((button) => (button.textContent ?? '') !== '')).toEqual([]);
    }
    // an average over nothing is a dash with its reason in words, not a zero (ui-standards 4)
    expect(screen.getByRole('group', { name: H.kpis.progress }).textContent).toContain(H.kpis.noGoals('current', 'Q4 2026'));
    expect(screen.getByRole('group', { name: H.kpis.achievement }).textContent).toContain(H.kpis.noTargets('current', 'Q4 2026'));
  });

  it('gives an admin the one quiet button an empty review cycle card may have: to start a cycle', async () => {
    const { router } = await openHome(signedIn({}, dashboard(() => ({ ...EMPTY, isAdmin: true }))));
    const card = section(H.cycle.title);
    expect(within(card).getByText(H.cycle.empty('current', 'Q4 2026'))).toBeTruthy();
    expect(within(card).getAllByRole('button').map((button) => button.textContent).filter(Boolean)).toEqual([H.cycle.startCycle]);
    await press(H.cycle.startCycle);
    await waitFor(() => expect(router.state.location.pathname).toBe('/reviews'));
  });

  it('shows a figure over nothing as a dash with no unit, no colour and no "0%" or "of 0", in the figures, the team row and the cycle card', async () => {
    const quiet: WsHome = {
      ...EMPTY,
      isManager: true,
      team: { reports: 0, averageProgress: null, goalsAtRisk: 0, targetsBehind: 0, approvalsWaiting: 0, assessmentsWaiting: 0, people: [] },
      cycle: { cycleId: fakeId(30), name: 'Half-year review', scope: 'company', total: 0, selfDone: 0, managerDone: 0, published: 0 },
    };
    await openHome(signedIn({}, dashboard(() => quiet)));
    const tiles = [...document.querySelectorAll('[data-component="kpi-strip-item"]')];
    for (const label of [H.kpis.progress, H.kpis.achievement]) {
      const tile = screen.getByRole('group', { name: label });
      expect(tile.querySelector('[class*="value"]')?.textContent).toBe(H.noFigure);
      expect(tile.querySelector('[class*="unit"]')).toBeNull();
      expect(tile.dataset['tone']).toBeUndefined();
    }
    const text = [...tiles, document.querySelector('[data-component="summary-row"]'), section(H.cycle.title)].map((node) => node?.textContent ?? '').join(' | ');
    expect(text).toContain(H.noFigure);
    expect(text).not.toMatch(/(^|\D)0%/);
    expect(text).not.toMatch(/\bof 0\b/);
  });

  it("offers a person with no goal one primary action, to set the first, and a getting-started list that is all to do", async () => {
    await openHome(signedIn({}, dashboard(() => EMPTY)));
    expect(within(screen.getByRole('main')).getAllByRole('button', { name: H.primary.firstGoal })).toHaveLength(1);
    expect(document.querySelector('[data-tour="home.primary"]')?.textContent).toBe(H.primary.firstGoal);
    const start = section(H.gettingStarted.title);
    expect(within(start).getByRole('progressbar').getAttribute('aria-valuetext')).toBe(H.gettingStarted.progress(0, 5));
    expect(within(start).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/goals?new=individual',
      '/goals?view=mine',
      '/goals?view=mine',
      '/one-on-ones?schedule=new',
      '/feedback?new=feedback',
    ]);
    // each step still to do is one link named by its title: no second action link beside it (a row keeps two inks, rule 1.5)
    expect(within(start).getAllByRole('link').map((link) => link.textContent)).toEqual(WS_HOME_CHECKLIST_STEPS.everyone.map((id) => H.gettingStarted.step[id].title));
  });

  it("offers the guided tour in the card's menu, for the list that is showing", async () => {
    await openHome(signedIn({ capabilities: ['workspace.admin'] }, dashboard(() => ADMIN_NEW)));
    const start = section(H.gettingStarted.title);
    const items = async () => {
      await act(() => fireEvent.click(within(start).getByRole('button', { name: H.gettingStarted.more })));
      const names = (await screen.findAllByRole('menuitem')).map((item) => item.textContent);
      await act(() => fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' }));
      return names;
    };
    expect(await items()).toContain(H.gettingStarted.tour);
    fireEvent.click(within(start).getByRole('tab', { name: H.gettingStarted.audience.admin }));
    expect(await items()).toContain(H.gettingStarted.tour);
  });

  it('leads an admin of a new workspace to add people, with the admin list beside their own', async () => {
    await openHome(signedIn({}, dashboard(() => ADMIN_NEW)));
    expect(document.querySelector('[data-tour="home.primary"]')?.textContent).toBe(H.primary.addPeople);
    const start = section(H.gettingStarted.title);
    expect(within(start).getAllByRole('tab').map((tab) => tab.textContent)).toEqual([H.gettingStarted.audience.everyone, H.gettingStarted.audience.admin]);
    fireEvent.click(within(start).getByRole('tab', { name: H.gettingStarted.audience.admin }));
    expect(within(start).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/people?add=one', '/people?dept=new', '/goals?new=company', '/reviews?tab=cycles&new=1']);
    expect(within(screen.getByRole('group', { name: H.setup.title })).getByText('Share the link yourself')).toBeTruthy(); // plain words, not "Not set up: share the link"
  });

  it('shows progress as "2 of 5" and hides the list once every step is done', async () => {
    await openHome(signedIn({}, dashboard(() => BUSY)));
    // the card never folds (it is a panel row high, rule 3.3): the steps are always there, and the bar says how far along it is
    const start = section(H.gettingStarted.title);
    // the header holds only its title and the overflow menu: no "2 of 5 done" subtitle, no loose text actions
    expect(within(start).queryByText(H.gettingStarted.progress(2, 5))).toBeNull();
    expect(within(start).getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual([H.gettingStarted.more]);
    expect(within(start).getByRole('progressbar').getAttribute('aria-valuetext')).toBe(H.gettingStarted.progress(2, 5));
    // a done step is its tick, named "Done", and plain words; only the three still to do are links
    expect(within(start).getAllByRole('img', { name: H.gettingStarted.done })).toHaveLength(2);
    expect(within(start).getAllByRole('link')).toHaveLength(3);
    cleanup();
    const all = { ...BUSY, checklists: [list('everyone', WS_HOME_CHECKLIST_STEPS.everyone)] };
    await openHome(signedIn({}, dashboard(() => all)));
    expect(screen.queryByRole('region', { name: H.gettingStarted.title })).toBeNull();
  });
});

/** The period picker's three buttons: previous, the label that opens the menu, next. */
const pickerButtons = (root: ParentNode = document) => {
  const group = root.querySelector('[data-component="period-picker"]') as HTMLElement;
  const [previous, trigger, next] = Array.from(group.querySelectorAll('button')) as HTMLElement[];
  return { group, previous: previous!, trigger: trigger!, next: next! };
};

describe('Home: the period', () => {
  it('chooses a quarter with the kit\'s period picker, never a row of segments', async () => {
    await openHome(signedIn({}, dashboard(() => BUSY)));
    const toolbar = document.querySelector(`[aria-label="${H.period.label}"]`) as HTMLElement;
    expect(toolbar.querySelectorAll('[data-component="period-picker"]')).toHaveLength(1);
    expect(toolbar.querySelector('[data-component="segmented-control"]')).toBeNull();
    expect(toolbar.querySelector('[role="radio"]')).toBeNull();
    const { group, trigger } = pickerButtons(toolbar);
    expect(group.getAttribute('aria-label')).toBe(H.period.quarter);
    expect(group.getAttribute('data-tour')).toBe('home.views');
    expect(trigger.textContent).toBe('Q4 2026');
    expect(toolbar.textContent).not.toMatch(/This (month|quarter|year)/);
    // the picker is the one statement of the period: no second line of dates beside it (rule 5.3)
    expect(toolbar.textContent).not.toContain('1 Oct');
    expect(document.querySelector('header')?.textContent).not.toContain('1 Oct');
  });

  it('keeps the quarter in the address and reads again for it; the current quarter leaves it out', async () => {
    const worker = signedIn(
      {},
      dashboard((query) => ({
        ...BUSY,
        period: query.period === '2026-Q3' ? { key: '2026-Q3', from: '2026-07-01', to: '2026-09-30', previousFrom: '2026-04-01', previousTo: '2026-06-30' } : PERIOD,
      })),
    );
    const { router } = await openHome(worker);
    expect(reads(worker)).toEqual(['GET /api/v1/home']);
    expect(router.state.location.search).toEqual({});
    act(() => fireEvent.click(screen.getByRole('button', { name: H.period.picker.previous })));
    await waitFor(() => expect(router.state.location.search).toEqual({ period: '2026-Q3' }));
    await waitFor(() => expect(reads(worker)).toEqual(['GET /api/v1/home', 'GET /api/v1/home?period=2026-Q3']));
    await waitFor(() => expect(pickerButtons().trigger.textContent).toBe('Q3 2026'));
    expect(document.querySelector('main [aria-busy="true"]')).toBeNull();
    // and back to the current quarter: the address has no period again
    act(() => fireEvent.click(screen.getByRole('button', { name: H.period.picker.next })));
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    await waitFor(() => expect(pickerButtons().trigger.textContent).toBe('Q4 2026'));
    expect(router.state.location.href).toBe('/home');
  });

  it('chooses an earlier quarter from the menu, grouped by year, with a Current shortcut', async () => {
    const worker = signedIn({}, dashboard((query) => ({ ...BUSY, period: query.period === '2025-Q2' ? { key: '2025-Q2', from: '2025-04-01', to: '2025-06-30', previousFrom: '2025-01-01', previousTo: '2025-03-31' } : PERIOD })));
    const { router } = await openHome(worker);
    act(() => fireEvent.click(pickerButtons().trigger));
    const menu = await screen.findByRole('menu');
    expect(within(menu).getAllByRole('group').map((g) => within(g).getAllByRole('menuitemradio').length)).toEqual([4, 4]);
    expect(within(menu).getAllByRole('menuitemradio')[0]?.textContent).toBe(H.period.picker.current('Q4 2026'));
    act(() => fireEvent.click(within(menu).getByRole('menuitemradio', { name: 'Q2 2025' })));
    await waitFor(() => expect(router.state.location.search).toEqual({ period: '2025-Q2' }));
    await waitFor(() => expect(pickerButtons().trigger.textContent).toBe('Q2 2025'));
    expect(screen.getAllByText(H.period.vs, { exact: false }).length).toBeGreaterThan(0);
  });

  it('disables the arrow at either end with its reason', async () => {
    const worker = signedIn({}, dashboard((query) => ({ ...BUSY, period: query.period === '2025-Q1' ? { key: '2025-Q1', from: '2025-01-01', to: '2025-03-31', previousFrom: '2024-10-01', previousTo: '2024-12-31' } : PERIOD })));
    await openHome(worker);
    const latest = pickerButtons();
    expect(latest.next.getAttribute('aria-disabled')).toBe('true');
    expect(latest.previous.getAttribute('aria-disabled')).toBeNull();
    expect((latest.next.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent)).toContain(H.period.picker.latest);
    cleanup();
    await openHome(worker, '/home?period=2025-Q1');
    const earliest = pickerButtons();
    expect(earliest.previous.getAttribute('aria-disabled')).toBe('true');
    expect((earliest.previous.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent)).toContain(H.period.picker.earliest);
  });

  it('opens a shared address on its quarter', async () => {
    const worker = signedIn({}, dashboard((query) => ({ ...BUSY, period: query.period === '2025-Q3' ? { key: '2025-Q3', from: '2025-07-01', to: '2025-09-30', previousFrom: '2025-04-01', previousTo: '2025-06-30' } : PERIOD })));
    await openHome(worker, '/home?period=2025-Q3');
    expect(reads(worker)).toEqual(['GET /api/v1/home?period=2025-Q3']);
    expect(pickerButtons().trigger.textContent).toBe('Q3 2025');
  });

  it('says the attention list and Up next are today\'s when the quarter chosen is not the running one, follows the quarter in the team list, and reads its empty average in the past tense with a clean hidden sentence', async () => {
    const q1 = { key: '2025-Q1', from: '2025-01-01', to: '2025-03-31', previousFrom: '2024-10-01', previousTo: '2024-12-31' };
    const worker = signedIn({}, dashboard((query) => (query.period === '2025-Q1' ? { ...MANAGER, period: q1, team: { ...(MANAGER.team as NonNullable<WsHome['team']>), averageProgress: null, people: [] } } : MANAGER)));
    await openHome(worker, '/home?period=2025-Q1');
    const titles = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(titles).toContain(H.attention.titleToday);
    expect(titles).toContain(H.upNext.titleToday);
    // the team list shows people with figures: it follows the quarter, so it is not marked as today's and, with no one to list, has its own empty line naming the quarter
    expect(titles).toContain(H.team.lookFirst);
    expect(within(section(H.team.lookFirst)).getByText(H.team.none('past', 'Q1 2025'))).toBeTruthy();
    // empty, it is the table placeholder in its own columns (Person / Goal progress / Targets behind), as every table card's is, not the list's rows
    expect(section(H.team.lookFirst).querySelector('[data-kind="table"]')).not.toBeNull();
    expect(section(H.team.lookFirst).querySelector('[data-kind="rows"]')).toBeNull();
    expect(titles).not.toContain(H.attention.title);
    expect(titles).not.toContain(H.upNext.title);
    const summary = screen.getByRole('group', { name: H.team.figures });
    expect(summary.textContent).toContain('No goals were set in Q1 2025.');
    expect(summary.textContent).not.toContain('. No goals');
    cleanup();
    await openHome(signedIn({}, dashboard(() => MANAGER)));
    const now = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(now).toContain(H.attention.title);
    expect(now).toContain(H.team.lookFirst);
    expect(now).toContain(H.upNext.title);
  });

  it('drops an address that is not a quarter, and reads the current one', async () => {
    const worker = signedIn({}, dashboard(() => BUSY));
    await openHome(worker, '/home?period=month');
    expect(reads(worker)).toEqual(['GET /api/v1/home']);
    expect(pickerButtons().trigger.textContent).toBe('Q4 2026');
  });
});

describe('Home: loading and errors', () => {
  it("shows its skeleton after 300 ms, in the page's own sections and busy, then the page once, focused and announced", async () => {
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const worker = signedIn({}, dashboard(() => ready.then(() => BUSY) as never));
    const { router } = await openApp('/nowhere', worker);
    act(() => {
      void router.navigate({ to: '/home' });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    const region = document.querySelector('main [aria-busy="true"]');
    expect(region?.getAttribute('data-skeleton')).toBe('shown');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(H.title); // the route's title, at once
    expect(screen.getAllByRole('heading', { level: 2 }).map((h2) => h2.textContent)).toEqual([H.attention.title, H.upNext.title, H.progress.title, H.cycle.title, H.byMonth.title]); // what needs the person first (ui-standards 5.8)
    expect(region?.querySelectorAll('[data-component="kpi-strip-item"]')).toHaveLength(4);
    // the period control is already there, in the same box as the page's: the picker with no quarters and no label
    const skeletonPicker = pickerButtons(region as HTMLElement);
    expect(skeletonPicker.group.getAttribute('aria-label')).toBe(H.period.quarter);
    expect(skeletonPicker.group.getAttribute('data-tour')).toBe('home.views');
    expect(skeletonPicker.trigger.textContent).toBe('');
    // the chart card's switch is held in its place, inert, so the loaded card's header is the same box
    expect(region?.querySelector('[inert] [data-component="segmented-control"]')).not.toBeNull();
    const skeletonShape = Array.from(skeletonPicker.group.querySelectorAll('button')).map((b) => b.className);
    act(() => answer());
    await act(() => vi.advanceTimersByTimeAsync(250)); // the skeleton's least time (11 §11.4 rule 4)
    await waitFor(() => expect(document.querySelector('main [aria-busy]')).toBeNull());
    expect(screen.getByRole('link', { name: /Q4 peer view/ })).toBeTruthy();
    const page = pickerButtons();
    expect(page.trigger.textContent).toBe('Q4 2026');
    expect(Array.from(page.group.querySelectorAll('button')).map((b) => b.className)).toEqual(skeletonShape); // the same box: nothing shifts when the data arrives
    expect(page.group.parentElement?.className).toBe(skeletonPicker.group.parentElement?.className);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })));
    expect(announced().filter((said) => said === H.title)).toHaveLength(1);
  });

  it('prints the loaded card\'s own title in the skeleton of a quarter that is not the running one: the attention list is today\'s', async () => {
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const q1 = { key: '2025-Q1', from: '2025-01-01', to: '2025-03-31', previousFrom: '2024-10-01', previousTo: '2024-12-31' };
    const worker = signedIn({}, dashboard(() => ready.then(() => ({ ...BUSY, period: q1 })) as never));
    const { router } = await openApp('/nowhere', worker);
    act(() => {
      void router.navigate({ to: '/home', search: { period: '2025-Q1' } });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    expect(document.querySelector('main [aria-busy="true"]')?.getAttribute('data-skeleton')).toBe('shown');
    expect(screen.getAllByRole('heading', { level: 2 }).map((h2) => h2.textContent)).toEqual([H.attention.titleToday, H.upNext.titleToday, H.progress.title, H.cycle.title, H.byMonth.title]);
    act(() => answer());
    await act(() => vi.advanceTimersByTimeAsync(250));
    await waitFor(() => expect(document.querySelector('main [aria-busy]')).toBeNull());
    expect(screen.getAllByRole('heading', { level: 2 }).map((h2) => h2.textContent)).toContain(H.attention.titleToday);
  });

  it('says it has nothing to show when API-330 fails on the first visit, and its button reads again', async () => {
    let up = false;
    const worker = signedIn({}, dashboard(() => (up ? BUSY : apiError('INTERNAL', 500))));
    await openHome(worker);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(H.title);
    expect(screen.getByText(H.failed)).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    up = true;
    await press(PAGE_STATES.reload);
    expect(await screen.findByText(H.attention.title)).toBeTruthy();
    expect(screen.queryByText(H.failed)).toBeNull();
  });

  it('keeps what it last read, marked as possibly out of date, when a later visit fails', async () => {
    let up = true;
    const { go } = await openHome(signedIn({}, dashboard(() => (up ? BUSY : apiError('INTERNAL', 500)))));
    await go('/tasks');
    up = false;
    vi.setSystemTime(Date.now() + KEPT_FRESH_MS + 1); // what this visit read is fresh for a minute: after it, the visit reads again, and this read fails
    await go('/home');
    expect(screen.getByText(PAGE_STATES.outOfDate)).toBeTruthy();
    expect(screen.getByText(H.attention.title)).toBeTruthy();
  });
});

describe('Home: hiding the getting-started list', () => {
  it('hides it at once, saves the choice, says so, and brings it back from the line that remains', async () => {
    let dismissed = false;
    const worker = signedIn(
      {},
      {
        ...dashboard(() => ({ ...EMPTY, checklists: [{ ...list('everyone'), dismissed }] })),
        ...on(WS_HOME_ENDPOINTS['API-331'], ({ body }) => {
          dismissed = body.dismissed;
          return body;
        }),
      },
    );
    await openHome(worker);
    await choose(section(H.gettingStarted.title), H.gettingStarted.more, H.gettingStarted.hide);
    expect(screen.queryByRole('region', { name: H.gettingStarted.title })).toBeNull();
    expect((await screen.findAllByText(H.gettingStarted.hiddenToast)).length).toBeGreaterThan(0);
    expect(worker.requests.find((r) => r.url?.includes('/home/checklist'))?.body).toEqual({ audience: 'everyone', dismissed: true });
    expect(await screen.findByText(H.gettingStarted.hidden)).toBeTruthy();
    await press(H.gettingStarted.show);
    expect(await screen.findByRole('region', { name: H.gettingStarted.title })).toBeTruthy();
  });

  it('puts it back, and says so, when the choice is refused', async () => {
    const worker = signedIn(
      {},
      {
        ...dashboard(() => EMPTY),
        ...on(WS_HOME_ENDPOINTS['API-331'], () => apiError('INTERNAL', 500)),
      },
    );
    await openHome(worker);
    await choose(section(H.gettingStarted.title), H.gettingStarted.more, H.gettingStarted.hide);
    expect((await screen.findAllByText(H.gettingStarted.failed)).length).toBeGreaterThan(0);
    expect(screen.getByRole('region', { name: H.gettingStarted.title })).toBeTruthy();
  });
});

describe('Home: view-only', () => {
  const VIEWING: Partial<Session> = {
    viewingAs: { displayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z', expiresAt: '2026-12-09T05:30:00.000Z' },
  };

  it('offers no write: no getting-started list, the primary action only opens goals, and what the person gave is not shown', async () => {
    const hiddenGiven: WsHome = { ...EMPTY, feedback: { ...EMPTY.feedback, given: null, previousGiven: null }, checklists: [] };
    await openHome(signedIn(VIEWING, dashboard(() => hiddenGiven)));
    expect(screen.queryByRole('region', { name: H.gettingStarted.title })).toBeNull();
    expect(document.querySelector('[data-tour="home.primary"]')?.textContent).toBe(H.primary.openGoals);
    // a person's own cards stay; nothing here can write, and the secondary action (schedule a 1:1) is not offered
    expect(screen.queryByRole('button', { name: H.secondary })).toBeNull();
    expect(screen.queryByRole('button', { name: H.moreActions })).toBeNull();
  });
});

describe('Home: accessibility', () => {
  const press_ = (name: string | RegExp) => act(() => fireEvent.click(screen.getByRole('button', { name })));

  it('has one h1 and an outline that never skips a level, with a heading above each short list in a card', async () => {
    await openHome(signedIn({}, dashboard(() => MANAGER)));
    const levels = [...document.querySelectorAll('main h1, main h2, main h3, main h4, main h5, main h6')].map((heading) => Number(heading.tagName.slice(1)));
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    levels.forEach((level, index) => expect(level - (levels[index - 1] ?? 0)).toBeLessThanOrEqual(1));
  });

  it("names a count that is a link by what it counts, in the manager's and the admin's blocks", async () => {
    await openHome(signedIn({}, dashboard(() => MANAGER)));
    const team = screen.getByRole('group', { name: H.team.figures });
    expect(within(team).getByRole('link', { name: H.linkName(H.team.behind, '1') }).getAttribute('href')).toBe('/targets?view=team&pace=behind');
    cleanup();
    await openHome(signedIn({}, dashboard(() => ADMIN_NEW)));
    const setup = screen.getByRole('group', { name: H.setup.title });
    expect(within(setup).getByRole('link', { name: H.linkName(H.setup.people, '1') }).getAttribute('href')).toBe('/people?view=admin');
    expect(within(setup).getByRole('link', { name: H.linkName(H.setup.cycle, H.setup.cycleNone) })).toBeTruthy();
    // the company goals counted are those of the quarter chosen, so the link to them names that quarter (none for the running one)
    expect(within(setup).getByRole('link', { name: H.linkName(H.setup.companyGoals, '0') }).getAttribute('href')).toBe('/goals?view=company');
    cleanup();
    await openHome(signedIn({}, dashboard(() => ADMIN_NEW)), '/home?period=2025-Q3');
    expect(within(screen.getByRole('group', { name: H.setup.title })).getByRole('link', { name: H.linkName(H.setup.companyGoals, '0') }).getAttribute('href')).toBe('/goals?view=company&period=2025-Q3');
  });

  it('ties "View all" to the list it opens and says whether it is open', async () => {
    const many: WsHome = { ...BUSY, attention: [...BUSY.attention, { kind: 'approvals_waiting', id: null, title: null, detail: null, dueOn: null, count: 2 }, { kind: 'goal_returned', id: fakeId(15), title: 'Mentoring', detail: null, dueOn: null, count: 1 }] };
    await openHome(signedIn({}, dashboard(() => many)));
    const attention = section(H.attention.title);
    const toggle = within(attention).getByRole('button', { name: H.attention.viewAll(6) });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById(toggle.getAttribute('aria-controls') ?? '')).toBe(within(attention).getByRole('list'));
    await press(H.attention.viewAll(6));
    expect(screen.getByRole('button', { name: H.attention.showFewer }).getAttribute('aria-expanded')).toBe('true');
  });

  it('keeps focus on the page when the list is hidden and shown again: the control that replaces the pressed one takes it', async () => {
    let dismissed = false;
    const worker = signedIn(
      {},
      {
        ...dashboard(() => ({ ...EMPTY, checklists: [{ ...list('everyone'), dismissed }] })),
        ...on(WS_HOME_ENDPOINTS['API-331'], ({ body }) => {
          dismissed = body.dismissed;
          return body;
        }),
      },
    );
    await openHome(worker);
    await choose(section(H.gettingStarted.title), H.gettingStarted.more, H.gettingStarted.hide);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: H.gettingStarted.show })));
    await press_(H.gettingStarted.show);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: H.gettingStarted.more })));
  });

  it("puts focus back on the card's menu button when the server refuses to hide the list", async () => {
    const worker = signedIn({}, { ...dashboard(() => EMPTY), ...on(WS_HOME_ENDPOINTS['API-331'], () => apiError('INTERNAL', 500)) });
    await openHome(worker);
    await choose(section(H.gettingStarted.title), H.gettingStarted.more, H.gettingStarted.hide);
    await screen.findAllByText(H.gettingStarted.failed);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: H.gettingStarted.more })));
  });

  it('disables "Hide this list" in the card\'s menu while viewing as someone, and says why', async () => {
    const VIEWING: Partial<Session> = { viewingAs: { displayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z', expiresAt: '2026-12-09T05:30:00.000Z' } };
    const worker = signedIn(VIEWING, dashboard(() => EMPTY));
    await openHome(worker);
    await act(() => fireEvent.click(within(section(H.gettingStarted.title)).getByRole('button', { name: H.gettingStarted.more })));
    const hide = await screen.findByRole('menuitem', { name: new RegExp(H.gettingStarted.hide) });
    expect(hide.getAttribute('aria-disabled')).toBe('true');
    expect(hide.textContent).toContain(VIEW_AS.viewOnly);
    await act(() => fireEvent.click(hide));
    expect(worker.requests.some((request) => request.url?.includes('/home/checklist'))).toBe(false);
  });
});

describe('Home: a lot of data, and none', () => {
  const LONG = 'A name that runs on and on to the sixty character limit ok';
  const BIG: WsHome = {
    ...MANAGER,
    attention: Array.from({ length: 12 }, (_, n) => ({ kind: 'feedback_to_give' as const, id: fakeId(300 + n), title: `${LONG.slice(0, 55)}${String(n).padStart(5, '0')}`, detail: LONG, dueOn: '2026-12-12', count: 1 })),
    goals: { ...MANAGER.goals, averageProgress: 100, progressChange: 100 },
    team: {
      reports: 500,
      averageProgress: 48,
      goalsAtRisk: 9_999_999,
      targetsBehind: 9_999_999,
      approvalsWaiting: 9_999_999,
      assessmentsWaiting: 9_999_999,
      people: Array.from({ length: 4 }, (_, n) => ({ person: { id: fakeId(400 + n), displayName: `${LONG.slice(0, 55)}${String(n).padStart(5, '0')}` }, goals: 200, averageProgress: 30, targetsBehind: 9_999_999, attention: { ...NO_ATTENTION, targetsBehind: 9_999_999 } })),
    },
  };

  it('keeps every row of the list at its height: at most the card holds, the rest behind "View all", long titles whole to a screen reader', async () => {
    await openHome(signedIn({ capabilities: ['workspace.manager'] }, dashboard(() => BIG)));
    const attention = section(H.attention.title);
    expect(within(attention).getAllByRole('listitem').length).toBeLessThanOrEqual(7);
    expect(within(attention).getByText(H.attention.viewAll(12))).toBeTruthy();
    expect(within(attention).getAllByRole('link')[0]?.textContent).toContain(LONG.slice(0, 55)); // the words are whole in the page; the row only fades them out
    // the strip keeps its four tiles and the team block its four rows, whatever the numbers
    expect(document.querySelectorAll('[data-component="kpi-strip-item"]')).toHaveLength(4);
    expect(within(section(H.team.lookFirst)).getAllByRole('row').length).toBeLessThanOrEqual(5);
  });

  it('has the same four tiles when there is nothing at all', async () => {
    await openHome(signedIn({}, dashboard(() => EMPTY)));
    expect(document.querySelectorAll('[data-component="kpi-strip-item"]')).toHaveLength(4);
  });
});
