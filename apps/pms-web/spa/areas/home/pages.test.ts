// @vitest-environment happy-dom
// Home, the dashboard, on API-330 through the fake Worker: its data (what needs the person, the figures and the cards
// with their links), the empty workspace, a failed read, the skeleton, the period in the URL, the getting-started
// list and the one write it has (hiding it), and view-only mode. Synthetic people, named by role.
import { type Session, TASK_ENDPOINTS, type Task, WS_HOME_ENDPOINTS, type WsHome, type WsHomeChecklist, WS_HOME_CHECKLIST_STEPS } from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGE_STATES } from '../../shared/copy.ts';
import { VIEW_ONLY_REASON_ID } from '../../shared/viewAs/index.ts';
import { announced, mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { type FakeWorker, SESSION, apiError, fakeId, on, signedIn } from '../../testing/fakeWorker.ts';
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
const PERIOD = { key: 'quarter', from: '2026-10-01', to: '2026-12-31', previousFrom: '2026-07-01', previousTo: '2026-09-30' } as const;

const list = (audience: WsHomeChecklist['audience'], done: readonly string[] = []): WsHomeChecklist => ({
  audience,
  dismissed: false,
  steps: WS_HOME_CHECKLIST_STEPS[audience].map((id) => ({ id, done: done.includes(id), progress: null })),
});

/** A workspace with nothing in it, as the first person to sign in finds it. */
const EMPTY: WsHome = {
  today: TODAY,
  greeting: 'morning',
  me: { id: SESSION.person.id, displayName: 'Tech Engineer A' },
  period: PERIOD,
  isManager: false,
  isAdmin: false,
  attention: [],
  goals: { total: 0, onTrack: 0, atRisk: 0, offTrack: 0, closed: 0, averageProgress: null, previousTotal: 0, progressChange: null, trend: [], top: [], drafts: { total: 0, returned: 0, items: [] } },
  targets: { total: 0, behind: 0, averageAchievement: null, previousTotal: 0, previousBehind: null, achievementChange: null, trend: [], top: [] },
  oneOnOnes: { upcoming: [], held: 0, previousHeld: 0, openActions: 0, overdueActions: 0 },
  feedback: { requested: 0, previousRequested: 0, toGive: 0, received: 0, previousReceived: 0, given: 0, previousGiven: 0 },
  review: null,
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
    top: [{ id: fakeId(20), metricName: 'Calls made', periodLabel: 'Q4', achievement: 30, pace: 'behind' }],
  },
  oneOnOnes: { upcoming: [{ id: fakeId(10), with: { id: fakeId(1), displayName: 'Tech Manager A' }, scheduledOn: '2026-12-10', startTime: '15:30' }], held: 2, previousHeld: 1, openActions: 3, overdueActions: 1 },
  feedback: { requested: 1, previousRequested: 1, toGive: 2, received: 3, previousReceived: 1, given: 4, previousGiven: 1 },
  review: { cycleId: fakeId(30), reviewId: fakeId(31), cycleName: 'Half-year review', cycleState: 'self_review', selfDueOn: '2026-12-15', selfSubmitted: false, next: 'write_self', grade: null },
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
    people: [{ person: { id: fakeId(2), displayName: 'Tech Engineer B' }, goals: 2, averageProgress: 30, targetsBehind: 1 }],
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
const hrefOf = (name: string | RegExp, within_: HTMLElement | null = null) =>
  (within_ ? within(within_) : screen).getByRole('link', { name }).getAttribute('href');

describe('Home: the data', () => {
  it('leads with what needs the person, each item a link into its module, the overdue first', async () => {
    await openHome(signedIn({}, dashboard(() => BUSY)));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(H.title);
    expect(document.title).toBe('Home · PMS');
    expect(screen.getByText(/Good morning, Tech\./)).toBeTruthy();
    // attention is the first section, before the figures (rule 1)
    expect(screen.getAllByRole('heading', { level: 2 })[0]?.textContent).toBe(H.attention.title);
    const attention = section(H.attention.title);
    const items = within(within(attention).getByRole('list')).getAllByRole('listitem');
    expect(items.map((item) => item.querySelector('a')?.getAttribute('href'))).toEqual([
      `/one-on-ones/meetings/${fakeId(10)}`,
      `/feedback/respond/${fakeId(11)}`,
      `/goals?objective=${fakeId(12)}`,
    ]); // three rows first; "Show all" has the rest
    expect(items[0]?.textContent).toContain('2 action items due from a one-on-one');
    expect(items[0]?.textContent).toContain('With Tech Manager A');
    expect(items[0]?.textContent).toContain('Overdue by 1 day');
    expect(items[1]?.textContent).toContain('Give your feedback: Q4 peer view');
    expect(items[1]?.textContent).toContain('About Tech Engineer B');
    expect(items[1]?.textContent).toContain('Due Sat 12 Dec · in 3 days');
  });

  it('shows the figures with their changes against the last period, and every figure opens its records', async () => {
    await openHome(signedIn({}, dashboard(() => BUSY)));
    const progress = screen.getByRole('group', { name: H.tiles.progress });
    expect(progress.textContent).toContain('62');
    expect(progress.textContent).toContain('+12 points');
    expect(progress.textContent).toContain(H.period.vs.quarter);
    expect(progress.parentElement?.querySelector('[data-component="sparkline"]')).not.toBeNull();
    expect(hrefOf(H.tiles.viewGoals, progress.parentElement)).toBe('/goals?view=mine');
    expect(screen.getByRole('group', { name: H.tiles.atRisk }).textContent).toContain('of 3');
    const achievement = screen.getByRole('group', { name: H.tiles.achievement });
    expect(achievement.textContent).toContain('−5 points');
    expect(hrefOf(H.tiles.viewTargets, achievement.parentElement)).toBe('/targets');
    const behind = screen.getByRole('group', { name: H.tiles.behind });
    expect(behind.textContent).toContain('of 2');
    expect(hrefOf(H.tiles.viewBehind, behind.parentElement)).toBe('/targets?pace=behind');
  });

  it('shows the goals as a ring and a stacked bar with every figure in words, and the ones to look at first', async () => {
    await openHome(signedIn({}, dashboard(() => BUSY)));
    const goals = section(H.goals.title);
    expect(within(goals).getByRole('img', { name: H.goals.ringLabel })).toBeTruthy();
    const chart = within(goals).getByRole('group', { name: H.goals.chartLabel });
    expect(chart.textContent).toContain('On track');
    expect(chart.textContent).toContain('At risk');
    expect(within(goals).getByText('3 goals')).toBeTruthy();
    const first = within(goals).getByRole('link', { name: 'Grow renewals' }).closest('li');
    expect(first?.textContent).toContain(H.goals.status.at_risk);
    expect(first?.parentElement?.firstElementChild).toBe(first); // the one at risk leads
    expect(within(goals).getByRole('link', { name: 'Grow renewals' }).getAttribute('href')).toBe(`/goals?objective=${fakeId(12)}`);
    expect(hrefOf(/1 draft, 1 sent back/, goals)).toBe('/goals?view=drafts');
    expect(hrefOf(H.goals.all, goals)).toBe('/goals?view=mine');
  });

  it('shows the targets, the one-on-ones, the review and the feedback counters, each with its link', async () => {
    await openHome(signedIn({}, dashboard(() => BUSY)));
    const targets = section(H.targets.title);
    expect(within(targets).getByText('Calls made')).toBeTruthy();
    expect(within(targets).getByText(H.targets.pace.behind)).toBeTruthy();
    expect(hrefOf('Calls made', targets)).toBe(`/targets?target=${fakeId(20)}`);

    const meetings = section(H.oneOnOnes.title);
    expect(within(meetings).getByText('Tomorrow at 15:30 IST')).toBeTruthy();
    expect(hrefOf(/With Tech Manager A/, meetings)).toBe(`/one-on-ones/meetings/${fakeId(10)}`);
    expect(within(meetings).getByText(H.oneOnOnes.overdue(1))).toBeTruthy();
    expect(hrefOf('3 action items', meetings)).toBe('/one-on-ones?tab=actions');

    const review = section(H.review.title);
    expect(within(review).getByText(H.review.next.write_self)).toBeTruthy();
    expect(hrefOf('Half-year review', review)).toBe(`/reviews/${fakeId(31)}`);

    const counters = section(H.feedback.title);
    // each counter is a list item: its figure, the link that names it ("Given: 4"), and how it moved
    const counter = (label: string, value: string): HTMLElement => within(counters).getByRole('link', { name: H.linkName(label, value) }).closest('li') as HTMLElement;
    expect([counter('To give', '2'), counter('Requested by you', '1'), counter('Received', '3'), counter('Given', '4')].map((item) => item.textContent)).toEqual([
      expect.stringContaining('2'),
      expect.stringContaining('1'),
      expect.stringContaining('3'),
      expect.stringContaining('4'),
    ]);
    expect(hrefOf(H.linkName('To give', '2'), counters)).toBe('/feedback?tab=give');
    // each counter of the period carries its change against the last one (rule 7), never a bare number
    expect(counter('Received', '3').textContent).toContain(H.period.vs.quarter);
    expect(counter('Given', '4').textContent).toContain(H.period.vs.quarter);
    // someone who manages nobody has no Requested tab: their requests are about themself, under About me
    expect(hrefOf(H.linkName('Requested by you', '1'), counters)).toBe('/feedback?tab=about');
  });

  it("puts the person's check-in tasks in the same list, from the existing My tasks read", async () => {
    await openHome(signedIn({}, { ...dashboard(() => BUSY), ...on(TASK_ENDPOINTS['API-007'], () => ({ tasks: [CHECKIN] })) }));
    // three rows show first, so the figures stay on the first screen; the button shows the rest
    expect(within(within(section(H.attention.title)).getByRole('list')).getAllByRole('listitem')).toHaveLength(3);
    act(() => fireEvent.click(within(section(H.attention.title)).getByRole('button', { name: H.attention.showAll(5) })));
    const items = within(within(section(H.attention.title)).getByRole('list')).getAllByRole('listitem');
    const task = items.at(-1);
    expect(task?.textContent).toContain('Hold the check-in with Tech Engineer B');
    expect(task?.querySelector('a')?.getAttribute('href')).toBe(`/check-ins/${fakeId(40)}/edit`);
  });

  it("shows a manager's team, goals waiting for them and a way into Insights, and no one else's", async () => {
    await openHome(signedIn({}, dashboard(() => MANAGER)));
    act(() => fireEvent.click(within(section(H.attention.title)).getByRole('button', { name: /^Show all/ })));
    const team = section(H.team.title);
    expect(within(team).getByText('Tech Engineer B')).toBeTruthy();
    expect(hrefOf('Tech Engineer B', team)).toBe(`/people?person=${fakeId(2)}`); // a compact table: the row is the link
    expect(hrefOf(H.team.insights, team)).toBe('/insights');
    expect(hrefOf(H.linkName(H.team.approvals, '2'), team)).toBe('/goals?view=team');
    expect(screen.getByText(H.attention.title)).toBeTruthy();
    expect(within(section(H.attention.title)).getByText('2 goals are waiting for your approval')).toBeTruthy();
    expect(screen.queryByRole('region', { name: H.setup.title })).toBeNull();
    expect(hrefOf(H.linkName('Requested by you', '1'), section(H.feedback.title))).toBe('/feedback?tab=requested');
  });

  it('marks the three tour landmarks', async () => {
    await openHome(signedIn({}, dashboard(() => BUSY)));
    expect(document.querySelector('[data-tour="home.primary"]')?.textContent).toBe(H.primary.updateProgress);
    expect(document.querySelector('[data-tour="home.views"]')?.getAttribute('role')).toBe('tablist'); // the tabs, not the page under them
    expect(document.querySelector('[data-tour="home.list"]')?.textContent).toContain(H.attention.title);
  });
});

describe('Home: the empty workspace', () => {
  it('looks finished: every card says what goes there and links to the action, and nothing needs anyone', async () => {
    const { router } = await openHome(signedIn({}, dashboard(() => EMPTY)));
    const attention = section(H.attention.title);
    expect(within(attention).getByText(H.attention.empty.title)).toBeTruthy();
    expect(within(attention).queryByRole('list')).toBeNull();

    for (const [name, title, action] of [
      [H.goals.title, H.goals.empty.title, H.goals.empty.action],
      [H.targets.title, H.targets.empty.title, H.targets.empty.action],
      [H.oneOnOnes.title, H.oneOnOnes.empty.title, H.oneOnOnes.empty.action],
      [H.review.title, H.review.empty.title, H.review.empty.action],
    ] as const) {
      const card = section(name);
      expect(within(card).getByText(title)).toBeTruthy();
      expect(within(card).getAllByRole('button').map((button) => button.textContent)).toEqual([action]);
    }
    // the figures say there is no earlier period, in words
    expect(screen.getByRole('group', { name: H.tiles.progress }).textContent).toContain(H.period.noEarlier);

    await press(H.goals.empty.action);
    await waitFor(() => expect(router.state.location.pathname).toBe('/goals'));
    expect(router.state.location.search).toMatchObject({ new: 'individual' });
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
  });

  it('offers the guided tour from the list, for the list that is showing', async () => {
    await openHome(signedIn({ capabilities: ['workspace.admin'] }, dashboard(() => ADMIN_NEW)));
    const start = section(H.gettingStarted.title);
    expect(await within(start).findByRole('button', { name: H.gettingStarted.tour })).toBeTruthy();
    fireEvent.click(within(start).getByRole('tab', { name: H.gettingStarted.audience.admin }));
    expect(await within(start).findByRole('button', { name: H.gettingStarted.tour })).toBeTruthy();
  });

  it('leads an admin of a new workspace to add people, with the admin list beside their own', async () => {
    await openHome(signedIn({}, dashboard(() => ADMIN_NEW)));
    expect(document.querySelector('[data-tour="home.primary"]')?.textContent).toBe(H.primary.addPeople);
    const start = section(H.gettingStarted.title);
    expect(within(start).getAllByRole('tab').map((tab) => tab.textContent)).toEqual([H.gettingStarted.audience.everyone, H.gettingStarted.audience.admin]);
    fireEvent.click(within(start).getByRole('tab', { name: H.gettingStarted.audience.admin }));
    expect(within(start).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/people?add=one', '/people?dept=new', '/goals?new=company', '/reviews?tab=cycles&new=1']);
    expect(within(section(H.setup.title)).getByText(H.setup.cannotInvite)).toBeTruthy();
  });

  it('shows progress as "2 of 5" and hides the list once every step is done', async () => {
    await openHome(signedIn({}, dashboard(() => BUSY)));
    // something is ticked, so the steps are folded: the card says how far it is, and "Show steps" opens them
    const start = section(H.gettingStarted.title);
    expect(within(start).getByText(H.gettingStarted.progress(2, 5))).toBeTruthy();
    expect(within(start).queryByRole('progressbar')).toBeNull();
    act(() => fireEvent.click(within(start).getByRole('button', { name: H.gettingStarted.unfold })));
    expect(within(start).getByRole('progressbar').getAttribute('aria-valuetext')).toBe(H.gettingStarted.progress(2, 5));
    cleanup();
    const all = { ...BUSY, checklists: [list('everyone', WS_HOME_CHECKLIST_STEPS.everyone)] };
    await openHome(signedIn({}, dashboard(() => all)));
    expect(screen.queryByRole('region', { name: H.gettingStarted.title })).toBeNull();
  });
});

describe('Home: the period', () => {
  it('keeps the period in the address and reads again for it, the selected tab moving at once', async () => {
    const worker = signedIn(
      {},
      dashboard((query) => ({ ...BUSY, period: query.period === 'month' ? { key: 'month', from: '2026-12-01', to: '2026-12-31', previousFrom: '2026-11-01', previousTo: '2026-11-30' } : PERIOD })),
    );
    const { router } = await openHome(worker);
    expect(reads(worker)).toEqual(['GET /api/v1/home']);
    expect(screen.getByRole('tab', { name: H.period.quarter }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: H.period.month }));
    expect(screen.getByRole('tab', { name: H.period.month }).getAttribute('aria-selected')).toBe('true');
    await waitFor(() => expect(router.state.location.search).toEqual({ period: 'month' }));
    await waitFor(() => expect(reads(worker)).toEqual(['GET /api/v1/home', 'GET /api/v1/home?period=month']));
    expect((await screen.findAllByText(H.period.vs.month, { exact: false })).length).toBeGreaterThan(0);
  });

  it('opens a shared address on its period', async () => {
    const worker = signedIn({}, dashboard(() => BUSY));
    await openHome(worker, '/home?period=year');
    expect(reads(worker)).toEqual(['GET /api/v1/home?period=year']);
    expect(screen.getByRole('tab', { name: H.period.year }).getAttribute('aria-selected')).toBe('true');
  });
});

describe('Home: loading and errors', () => {
  it("shows its skeleton after 300 ms, in the page's own sections and busy, then the page once, focused and announced", async () => {
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const worker = signedIn({}, dashboard(() => ready.then(() => BUSY) as never));
    const { router } = await openApp('/tasks', worker);
    act(() => {
      void router.navigate({ to: '/home' });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    const region = document.querySelector('main [aria-busy="true"]');
    expect(region?.getAttribute('data-skeleton')).toBe('shown');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(H.title); // the route's title, at once
    expect(screen.getAllByRole('heading', { level: 2 }).map((h2) => h2.textContent)).toEqual([H.attention.title, H.goals.title, H.targets.title, H.oneOnOnes.title, H.review.title, H.feedback.title]);
    expect(region?.querySelectorAll('[data-component="stat-tile"]')).toHaveLength(4);
    expect(region?.querySelectorAll('[role="tab"]')).toHaveLength(3);
    act(() => answer());
    await act(() => vi.advanceTimersByTimeAsync(250)); // the skeleton's least time (11 §11.4 rule 4)
    await waitFor(() => expect(document.querySelector('main [aria-busy]')).toBeNull());
    expect(screen.getByText('Q4 peer view', { exact: false })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })));
    expect(announced().filter((said) => said === H.title)).toHaveLength(1);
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
    await press(H.gettingStarted.hide);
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
    await press(H.gettingStarted.hide);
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
    expect(within(section(H.feedback.title)).getByRole('link', { name: H.linkName(H.feedback.given, H.noValue) }).closest('li')?.textContent).toContain(H.feedback.hidden);
    const empty = section(H.goals.title);
    expect(within(empty).getByRole('button', { name: H.goals.empty.action }).getAttribute('aria-disabled')).toBe('true');
  });
});

describe('Home: accessibility', () => {
  const press_ = (name: string | RegExp) => act(() => fireEvent.click(screen.getByRole('button', { name })));

  it('has one h1 and an outline that never skips a level, with a heading above each short list in a card', async () => {
    await openHome(signedIn({}, dashboard(() => MANAGER)));
    const levels = [...document.querySelectorAll('main h1, main h2, main h3, main h4, main h5, main h6')].map((heading) => Number(heading.tagName.slice(1)));
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    levels.forEach((level, index) => expect(level - (levels[index - 1] ?? 0)).toBeLessThanOrEqual(1));
    // the lists inside the cards are introduced by headings, not by paragraphs that only look like one
    for (const [card, heading] of [
      [H.goals.title, H.goals.topTitle],
      [H.oneOnOnes.title, H.oneOnOnes.upNext],
    ] as const) {
      expect(within(section(card)).getByRole('heading', { level: 3, name: heading })).toBeTruthy();
    }
  });

  it('gives each of the four feedback figures a link named for the list it opens', async () => {
    await openHome(signedIn({}, dashboard(() => BUSY)));
    // the card's own link first, then one link for each counter, each named by the list and the figure
    const names = within(section(H.feedback.title))
      .getAllByRole('link')
      .map((link) => link.getAttribute('aria-label'));
    expect(names).toEqual([H.feedback.all, H.linkName(H.feedback.requested, '1'), H.linkName(H.feedback.toGive, '2'), H.linkName(H.feedback.received, '3'), H.linkName(H.feedback.given, '4')]);
    expect(new Set(names).size).toBe(5);
  });

  it("names a count that is a link by what it counts, in the manager's and the admin's blocks", async () => {
    await openHome(signedIn({}, dashboard(() => MANAGER)));
    const team = section(H.team.title);
    expect(within(team).getByRole('link', { name: H.linkName(H.team.approvals, '2') }).getAttribute('href')).toBe('/goals?view=team');
    expect(within(team).getByRole('link', { name: H.linkName(H.team.behind, '1') }).getAttribute('href')).toBe('/targets?view=team&pace=behind');
    cleanup();
    await openHome(signedIn({}, dashboard(() => ADMIN_NEW)));
    const setup = section(H.setup.title);
    expect(within(setup).getByRole('link', { name: H.linkName(H.setup.people, '1') }).getAttribute('href')).toBe('/people?view=admin');
    expect(within(setup).getByRole('link', { name: H.linkName(H.setup.cycle, H.setup.cycleNone) })).toBeTruthy();
  });

  it('ties "Show all" to the list it opens and says whether it is open', async () => {
    const many: WsHome = { ...BUSY, attention: [...BUSY.attention, { kind: 'approvals_waiting', id: null, title: null, detail: null, dueOn: null, count: 2 }] };
    await openHome(signedIn({}, dashboard(() => many)));
    const attention = section(H.attention.title);
    const toggle = within(attention).getByRole('button', { name: H.attention.showAll(5) });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById(toggle.getAttribute('aria-controls') ?? '')).toBe(within(attention).getByRole('list'));
    await press(H.attention.showAll(5));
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
    screen.getByRole('button', { name: H.gettingStarted.hide }).focus();
    await press_(H.gettingStarted.hide);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: H.gettingStarted.show })));
    await press_(H.gettingStarted.show);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: H.gettingStarted.hide })));
  });

  it('puts focus back on "Hide this list" when the server refuses to hide it', async () => {
    const worker = signedIn({}, { ...dashboard(() => EMPTY), ...on(WS_HOME_ENDPOINTS['API-331'], () => apiError('INTERNAL', 500)) });
    await openHome(worker);
    await press_(H.gettingStarted.hide);
    await screen.findAllByText(H.gettingStarted.failed);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: H.gettingStarted.hide })));
  });

  it('disables "Hide this list" while viewing as someone, and points at the reason', async () => {
    const VIEWING: Partial<Session> = { viewingAs: { displayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z', expiresAt: '2026-12-09T05:30:00.000Z' } };
    const worker = signedIn(VIEWING, dashboard(() => EMPTY));
    await openHome(worker);
    const hide = screen.getByRole('button', { name: H.gettingStarted.hide });
    expect(hide.getAttribute('aria-disabled')).toBe('true');
    expect(hide.getAttribute('aria-describedby')).toContain(VIEW_ONLY_REASON_ID);
    await press_(H.gettingStarted.hide);
    expect(worker.requests.some((request) => request.url?.includes('/home/checklist'))).toBe(false);
  });
});
