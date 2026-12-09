// @vitest-environment happy-dom
// Goals through the fake Worker: the list loaded, its empty state and its failed read, the skeleton, a goal's drawer by
// its address, a progress update, creating a goal, approving one from the Team tab, the alignment tree, and view-only.
// Synthetic people, named by role.
import {
  fromThousandths,
  type WsOkrContext,
  type WsOkrKeyResult,
  type WsOkrList,
  type WsOkrObjectiveDetail,
  type WsOkrObjectiveSummary,
  WS_OKR_ENDPOINTS,
} from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGE_STATES } from '../../shared/copy.ts';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { type FakeWorker, SESSION, apiError, fakeId, on, signedIn } from '../../testing/fakeWorker.ts';
import { GOALS } from './copy.ts';

beforeAll(async () => {
  await import('./pages.tsx');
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
});

const ME = { id: SESSION.person.id, displayName: SESSION.person.displayName };
const REPORT = { id: fakeId(9), displayName: 'Report A1' };
const AT = '2026-12-01T05:30:00.000Z';

const goal = (n: number, more: Partial<WsOkrObjectiveSummary> = {}): WsOkrObjectiveSummary => ({
  id: fakeId(n),
  level: 'individual',
  orgUnit: null,
  owner: ME,
  parentId: null,
  title: `Goal ${n}`,
  periodKey: '2026-Q4',
  periodFrom: '2026-10-01',
  periodTo: '2026-12-31',
  state: 'active',
  status: 'on_track',
  weight: 50,
  approvalState: 'approved',
  decisionNote: null,
  progress: 40,
  keyResultCount: 1,
  childCount: 0,
  updatedAt: AT,
  ...more,
});

const listOf = (items: WsOkrObjectiveSummary[], more: Partial<WsOkrList> = {}): WsOkrList => ({
  periodKey: '2026-Q4',
  items,
  truncated: false,
  summary: {
    total: items.length,
    onTrack: items.filter((i) => i.status === 'on_track').length,
    atRisk: items.filter((i) => i.status === 'at_risk').length,
    offTrack: items.filter((i) => i.status === 'off_track').length,
    averageProgress: items.length === 0 ? 0 : Math.round(items.reduce((sum, i) => sum + i.progress, 0) / items.length),
    weightTotal: 50,
  },
  previous: { total: 2, averageProgress: 30 },
  ...more,
});

const CONTEXT: WsOkrContext = {
  today: '2026-12-09',
  currentPeriodKey: '2026-Q4',
  periods: [
    { key: '2026-Q3', from: '2026-07-01', to: '2026-09-30' },
    { key: '2026-Q4', from: '2026-10-01', to: '2026-12-31' },
    { key: '2027-Q1', from: '2027-01-01', to: '2027-03-31' },
  ],
  departments: [],
  can: { company: false, department: false, assign: false },
};

const KR: WsOkrKeyResult = {
  id: fakeId(40),
  objectiveId: fakeId(1),
  title: 'Invoices on the new service',
  metric: 'number',
  unit: 'invoices',
  startValue: 0,
  targetValue: 200_000_000,
  currentValue: 100_000_000,
  weight: 1000,
  owner: ME,
  dueOn: '2026-12-15',
  progress: 50,
  status: 'at_risk',
  lastUpdatedAt: AT,
  canUpdate: true,
};

const detailOf = (summary: WsOkrObjectiveSummary, more: Partial<WsOkrObjectiveDetail> = {}): WsOkrObjectiveDetail => ({
  objective: { ...summary, description: 'Move billing to the new service.', createdBy: ME, createdAt: AT, submittedAt: null, decidedAt: null, decidedBy: null },
  keyResults: [KR],
  parent: null,
  children: [],
  weight: { assigned: 50, remaining: 50 },
  can: { edit: true, submit: false, decide: false, changeState: true, addKeyResult: true, alignChild: false },
  ...more,
});

/** `/goals` once its list has loaded (the skeleton, if it showed, is gone). */
async function openGoals(worker: FakeWorker, path = '/goals') {
  const app = await openApp(path, worker);
  await waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());
  return app;
}

const press = (name: string | RegExp) => act(() => fireEvent.click(screen.getByRole('button', { name })));
const type = (field: HTMLElement, value: string) => {
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};

const reads = (worker: FakeWorker) => worker.calls.filter((call) => call.startsWith('GET /api/v1/goals/objectives?'));

describe('Goals: the list', () => {
  it('shows the goals with their figures, in a table, and marks the three tour landmarks', async () => {
    const items = [goal(1, { title: 'Ship the billing rewrite', progress: 50 }), goal(2, { title: 'Mentor two engineers', status: 'at_risk', progress: 30 })];
    const worker = signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf(items)), ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT) });
    await openGoals(worker);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(GOALS.title);
    expect(document.title).toBe('Goals · PMS');
    const tabs = within(screen.getByRole('tablist', { name: GOALS.tabs.label })).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['My goals', 'Drafts', 'Department', 'Company', 'Alignment']); // no Team for a person with no reports
    const table = screen.getByRole('table', { name: GOALS.tableCaption.mine });
    expect(within(table).getByRole('link', { name: /Ship the billing rewrite/ }).getAttribute('href')).toBe('/goals?objective=' + fakeId(1));
    expect(within(table).getAllByText('50%').length).toBeGreaterThan(0);
    expect(within(table).getAllByText(GOALS.statuses.at_risk).length).toBeGreaterThan(0);
    expect(screen.getByRole('group', { name: GOALS.tiles.average })).toBeTruthy();
    expect(screen.getByRole('group', { name: GOALS.tiles.atRisk }).textContent).toContain('of 2');
    expect(screen.getByRole('progressbar', { name: GOALS.tiles.weight }).getAttribute('aria-valuetext')).toBe('50 of 100');
    expect(document.querySelector('[data-tour="goals.primary"]')?.textContent).toBe(GOALS.newGoal);
    expect(document.querySelector('[data-tour="goals.views"]')).not.toBeNull();
    expect(document.querySelector('[data-tour="goals.list"]')).not.toBeNull();
    expect(reads(worker)).toEqual(['GET /api/v1/goals/objectives?view=mine']);
  });

  it('keeps the filters in the URL and reads again for each', async () => {
    const worker = signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], ({ query }) => (query?.status === 'at_risk' ? listOf([], { summary: { ...listOf([goal(1)]).summary } }) : listOf([goal(1)]))), ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT) });
    const { router } = await openGoals(worker, '/goals?view=company&period=2027-Q1&status=at_risk');
    expect(router.state.location.search).toMatchObject({ view: 'company', period: '2027-Q1', status: 'at_risk' });
    expect(reads(worker)[0]).toBe('GET /api/v1/goals/objectives?view=company&periodKey=2027-Q1&status=at_risk');
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(GOALS.empty.status.title); // the quarter has goals; none with this status
    await press(GOALS.empty.status.action);
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('status', 'at_risk'));
  });
});

describe('Goals: the summary strip', () => {
  it('answers on track, at risk, progress and what waits, each with its comparison and a link to the goals behind it', async () => {
    const items = [goal(1, { progress: 60 }), goal(2, { status: 'at_risk', progress: 20 }), goal(3, { status: 'off_track', progress: 10 })];
    const waiting = [goal(4, { owner: REPORT, state: 'draft', approvalState: 'submitted', status: 'on_track' })];
    const worker = signedIn(
      { capabilities: ['workspace.manager'] },
      {
        ...on(WS_OKR_ENDPOINTS['API-200'], ({ query }) => (query?.view === 'approvals' ? listOf(waiting) : listOf(items))),
        ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT),
      },
    );
    await openGoals(worker);
    const strip = (name: string) => screen.getByRole('group', { name });
    expect(strip(GOALS.tiles.average).textContent).toContain('No change'); // 30% now, 30% the quarter before
    expect(strip(GOALS.tiles.average).textContent).toContain('vs last quarter');
    expect(strip(GOALS.tiles.onTrack).textContent).toContain('of 3');
    expect(strip(GOALS.tiles.onTrack).textContent).toContain('33% of goals');
    expect(strip(GOALS.tiles.atRisk).textContent).toContain(GOALS.tiles.plusOff(1));
    expect(strip(GOALS.tiles.waiting).textContent).toContain(GOALS.tiles.waitingSome);
    expect(strip(GOALS.tiles.waiting).textContent).toContain('1');
    // each figure opens what it counts
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: GOALS.tiles.showAll }).getAttribute('href')).toBe('/goals');
    expect(main.getByRole('link', { name: GOALS.tiles.showOnTrack }).getAttribute('href')).toBe('/goals?status=on_track');
    expect(main.getByRole('link', { name: GOALS.tiles.showAtRisk }).getAttribute('href')).toBe('/goals?status=at_risk');
    expect(within(screen.getByRole('main')).getByRole('link', { name: GOALS.tiles.reviewThem }).getAttribute('href')).toBe('/goals?view=team');
    // the breakdown is behind a disclosure, so the list stays on the first screen
    expect(screen.getByText(GOALS.breakdown.show)).toBeTruthy();
  });

  it('shows the goals off track as the fourth figure for someone who approves nothing', async () => {
    const worker = signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf([goal(1, { status: 'off_track' })])), ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT) });
    await openGoals(worker);
    expect(screen.getByRole('group', { name: GOALS.tiles.offTrack }).textContent).toContain('of 1');
    expect(screen.queryByRole('group', { name: GOALS.tiles.waiting })).toBeNull();
  });
});

describe('Goals: the empty state', () => {
  it('says there are no goals, with the one action, and keeps the landmarks', async () => {
    const worker = signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf([], { previous: null })), ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT) });
    const { router } = await openGoals(worker);
    expect(screen.getByRole('heading', { level: 2, name: GOALS.empty.mine.title('Q4 2026') })).toBeTruthy();
    expect(screen.getByText(GOALS.tiles.noEarlier)).toBeTruthy();
    expect(document.querySelector('[data-tour="goals.primary"]')).not.toBeNull();
    expect(document.querySelector('[data-tour="goals.list"]')).not.toBeNull();
    const buttons = within(screen.getByRole('main')).getAllByRole('button', { name: GOALS.newGoal });
    expect(buttons).toHaveLength(2); // the header's, and the empty state's
    await act(() => fireEvent.click(buttons[1] as HTMLElement));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ new: 'individual' }));
    expect(await screen.findByRole('dialog', { name: GOALS.form.createTitle })).toBeTruthy();
  });

  it('says who can set company goals, with no button for a person who cannot', async () => {
    const worker = signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf([])), ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT) });
    await openGoals(worker, '/goals?view=company');
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByText(GOALS.empty.company.body)).toBeTruthy();
    expect(within(panel).queryByRole('button', { name: GOALS.empty.company.action })).toBeNull();
  });
});

describe('Goals: loading and errors', () => {
  it('shows its skeleton in the page’s own boxes after 300 ms, then the page', async () => {
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const worker = signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], () => ready.then(() => listOf([goal(1)]))), ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT) });
    const { router } = await openApp('/home', worker);
    act(() => {
      void router.navigate({ to: '/goals' });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    const region = document.querySelector('main [aria-busy="true"]');
    expect(region?.getAttribute('data-skeleton')).toBe('shown');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(GOALS.title);
    expect(within(region as HTMLElement).getAllByRole('tab').length).toBe(5);
    expect(region?.querySelectorAll('[data-component="stat-tile"]')).toHaveLength(4);
    expect(region?.querySelectorAll('[data-component="card"]')).toHaveLength(5); // the four figures and the weight card keep their boxes on My goals
    // the header keeps its primary action's box while loading, so the title row does not move when the page arrives
    expect(document.querySelectorAll('main [data-component="button"][data-variant="primary"]')).toHaveLength(1);
    act(() => answer());
    await act(() => vi.advanceTimersByTimeAsync(250));
    await waitFor(() => expect(document.querySelector('main [aria-busy]')).toBeNull());
    expect(screen.getByText('Goal 1')).toBeTruthy();
  });

  it('says it has nothing to show when the list fails, and its button reads again', async () => {
    let up = false;
    const worker = signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], () => (up ? listOf([goal(1)]) : apiError('INTERNAL', 500))), ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT) });
    await openGoals(worker);
    expect(screen.getByText(GOALS.failed)).toBeTruthy();
    up = true;
    await press(PAGE_STATES.reload);
    expect(await screen.findByText('Goal 1')).toBeTruthy();
    expect(screen.queryByText(GOALS.failed)).toBeNull();
  });
});

describe('Goals: a goal in the drawer', () => {
  /** A worker that keeps one goal's key result in memory, so a progress update is seen by the next read. */
  function withDetail(extra: Record<string, ReturnType<typeof on>[string]> = {}, can: Partial<WsOkrObjectiveDetail['can']> = {}) {
    const summary = goal(1, { title: 'Ship the billing rewrite' });
    const kr = { ...KR };
    const posted: unknown[] = [];
    const worker = signedIn(
      {},
      {
        ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf([summary])),
        ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT),
        ...on(WS_OKR_ENDPOINTS['API-202'], () => detailOf(summary, { keyResults: [kr], can: { ...detailOf(summary).can, ...can } })),
        ...on(WS_OKR_ENDPOINTS['API-211'], () => ({ items: [] })),
        ...on(WS_OKR_ENDPOINTS['API-212'], () => ({ items: [] })),
        ...on(WS_OKR_ENDPOINTS['API-215'], () => ({ items: [] })),
        ...on(WS_OKR_ENDPOINTS['API-210'], ({ body }) => {
          posted.push(body);
          if (body) {
            kr.currentValue = body.value;
            kr.progress = Math.round((body.value / kr.targetValue) * 100);
            kr.status = body.status;
          }
          return { id: kr.id };
        }),
        ...extra,
      },
    );
    return { worker, posted };
  }

  it('opens from its address with its key results, progress and tabs, and Back closes it', async () => {
    const { worker } = withDetail();
    const { router } = await openGoals(worker, `/goals?objective=${fakeId(1)}`);
    expect(router.state.location.search).toMatchObject({ objective: fakeId(1) });
    const drawer = await screen.findByRole('dialog', { name: 'Ship the billing rewrite' });
    expect(await within(drawer).findByText(KR.title)).toBeTruthy();
    expect(within(drawer).getByRole('progressbar', { name: GOALS.drawer.progress }).getAttribute('aria-valuetext')).toBe('40% complete');
    expect(within(drawer).getByRole('progressbar', { name: KR.title }).getAttribute('aria-valuetext')).toBe('1,00,000 invoices of 2,00,000 invoices');
    const tabs = within(drawer).getAllByRole('tab').map((tab) => tab.textContent);
    expect(tabs).toEqual(['Key results1', 'Updates', 'Comments', 'Change log']);
    await act(() => fireEvent.click(within(drawer).getByRole('tab', { name: GOALS.drawer.tabs.log })));
    expect(await within(drawer).findByText(GOALS.log.empty.title)).toBeTruthy();
  });

  it('opens from a row of the list, and Back closes it with the list as it was', async () => {
    const { worker } = withDetail();
    const { router } = await openGoals(worker);
    const reading = reads(worker).length;
    // the app's React Aria router provider turns a link press into this navigation (the fake app mounts without it)
    const link = within(screen.getByRole('table', { name: GOALS.tableCaption.mine })).getByRole('link', { name: /Ship the billing rewrite/ });
    await act(() => router.navigate({ href: link.getAttribute('href') ?? '' }));
    await screen.findByRole('dialog', { name: 'Ship the billing rewrite' });
    expect(router.state.location.search).toMatchObject({ objective: fakeId(1) });
    expect(reads(worker)).toHaveLength(reading); // the list is not read again for a drawer
    await act(async () => {
      router.history.back();
    });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Ship the billing rewrite' })).toBeNull());
    expect(screen.getByRole('table', { name: GOALS.tableCaption.mine })).toBeTruthy();
  });

  it('moves between goals inside the drawer without stacking history: Close and Back still close it', async () => {
    const parent = goal(2, { title: 'Faster delivery', level: 'department', weight: 0 });
    const child = goal(1, { title: 'Ship the billing rewrite', parentId: parent.id });
    const worker = signedIn(
      {},
      {
        ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf([child])),
        ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT),
        ...on(WS_OKR_ENDPOINTS['API-202'], ({ params }) =>
          params?.id === parent.id
            ? detailOf(parent, { keyResults: [], children: [child], parent: null })
            : detailOf(child, { parent: { id: parent.id, title: parent.title, level: 'department' } }),
        ),
        ...on(WS_OKR_ENDPOINTS['API-211'], () => ({ items: [] })),
        ...on(WS_OKR_ENDPOINTS['API-212'], () => ({ items: [] })),
        ...on(WS_OKR_ENDPOINTS['API-215'], () => ({ items: [] })),
      },
    );
    const { router } = await openGoals(worker);
    await act(() => router.navigate({ href: `/goals?objective=${child.id}` })); // as the list's row link does
    const first = await screen.findByRole('dialog', { name: child.title });
    await act(() => fireEvent.click(within(first).getByRole('button', { name: parent.title })));
    const second = await screen.findByRole('dialog', { name: parent.title });
    expect(router.state.location.search).toMatchObject({ objective: parent.id });
    await act(() => fireEvent.click(within(second).getAllByRole('button', { name: GOALS.close }).at(-1) as HTMLElement));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull()); // not the first goal again
    expect(router.state.location.search).not.toHaveProperty('objective', child.id);
  });

  it('posts a progress update in the same drawer and shows it at once', async () => {
    const { worker, posted } = withDetail();
    await openGoals(worker, `/goals?objective=${fakeId(1)}`);
    const drawer = await screen.findByRole('dialog', { name: 'Ship the billing rewrite' });
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: GOALS.kr.update })));
    expect(await screen.findByRole('dialog', { name: GOALS.update.title })).toBeTruthy(); // the same drawer, now the form
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    type(screen.getByRole('textbox', { name: GOALS.update.currentValue }), '150000');
    await press(GOALS.update.save);
    await waitFor(() => expect(posted).toEqual([{ value: 150_000_000, status: 'at_risk' }]));
    expect(fromThousandths(150_000_000)).toBe(150_000);
    expect((await screen.findAllByText(GOALS.update.done)).length).toBeGreaterThan(0); // the toast
    const back = await screen.findByRole('dialog', { name: 'Ship the billing rewrite' });
    await waitFor(() => expect(within(back).getByRole('progressbar', { name: KR.title }).getAttribute('aria-valuetext')).toBe('1,50,000 invoices of 2,00,000 invoices'));
  });

  it('offers only what the server says the person may do', async () => {
    const { worker } = withDetail({}, { edit: false, changeState: false, addKeyResult: false });
    await openGoals(worker, `/goals?objective=${fakeId(1)}`);
    const drawer = await screen.findByRole('dialog', { name: 'Ship the billing rewrite' });
    await within(drawer).findByText(KR.title);
    expect(within(drawer).queryByRole('button', { name: GOALS.actions.edit })).toBeNull();
    expect(within(drawer).queryByRole('button', { name: GOALS.actions.more })).toBeNull();
    expect(within(drawer).queryByRole('button', { name: GOALS.kr.add })).toBeNull();
  });

  it('says so, in the drawer, for a goal that is not the person’s to see', async () => {
    const { worker } = withDetail({ ...on(WS_OKR_ENDPOINTS['API-202'], () => apiError('NOT_FOUND', 404)) });
    await openGoals(worker, `/goals?objective=${fakeId(1)}`);
    expect(await screen.findByText(GOALS.drawer.missing)).toBeTruthy();
  });
});

describe('Goals: creating one', () => {
  it('opens the new-goal drawer, checks the title, and posts the goal as a draft', async () => {
    const posted: unknown[] = [];
    const worker = signedIn(
      {},
      {
        ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf([])),
        ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT),
        ...on(WS_OKR_ENDPOINTS['API-216'], () => ({ assigned: 30, remaining: 70 })),
        ...on(WS_OKR_ENDPOINTS['API-201'], ({ body }) => {
          posted.push(body);
          return { id: fakeId(50) };
        }),
      },
    );
    const { router } = await openGoals(worker);
    await act(() => fireEvent.click(within(screen.getByRole('main')).getAllByRole('button', { name: GOALS.newGoal })[0] as HTMLElement));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ new: 'individual' }));
    const drawer = await screen.findByRole('dialog', { name: GOALS.form.createTitle });
    expect(await within(drawer).findByText(GOALS.form.weightHelp(70))).toBeTruthy(); // what is still unassigned
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: GOALS.form.create })));
    expect(await within(drawer).findByText(GOALS.form.errors.title)).toBeTruthy(); // checked before sending
    expect(posted).toEqual([]);
    type(within(drawer).getByRole('textbox', { name: GOALS.form.titleField }), 'Move billing to the new service');
    type(within(drawer).getByRole('textbox', { name: GOALS.form.weight }), '40');
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: GOALS.form.create })));
    await waitFor(() => expect(posted).toEqual([{ level: 'individual', periodKey: '2026-Q4', title: 'Move billing to the new service', weight: 40 }]));
    expect((await screen.findAllByText(GOALS.form.createdDraft)).length).toBeGreaterThan(0);
  });

  it('refuses a weight above what is left before sending anything', async () => {
    const posted: unknown[] = [];
    const worker = signedIn(
      {},
      {
        ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf([])),
        ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT),
        ...on(WS_OKR_ENDPOINTS['API-216'], () => ({ assigned: 80, remaining: 20 })),
        ...on(WS_OKR_ENDPOINTS['API-201'], ({ body }) => {
          posted.push(body);
          return { id: fakeId(50) };
        }),
      },
    );
    await openGoals(worker, '/goals?new=individual');
    const drawer = await screen.findByRole('dialog', { name: GOALS.form.createTitle });
    await within(drawer).findByText(GOALS.form.weightHelp(20));
    type(within(drawer).getByRole('textbox', { name: GOALS.form.titleField }), 'Too heavy');
    type(within(drawer).getByRole('textbox', { name: GOALS.form.weight }), '30');
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: GOALS.form.create })));
    expect(await within(drawer).findByText(GOALS.form.errors.weight)).toBeTruthy();
    expect(posted).toEqual([]);
  });
});

describe('Goals: approval from the Team tab', () => {
  it('lists what waits for the manager and approves a goal at once', async () => {
    const waiting = goal(7, { title: 'Reduce build time', owner: REPORT, state: 'draft', approvalState: 'submitted', weight: 40 });
    let approved = false;
    const posted: unknown[] = [];
    const worker = signedIn(
      { capabilities: ['workspace.manager'] },
      {
        ...on(WS_OKR_ENDPOINTS['API-200'], ({ query }) =>
          query?.view === 'approvals' ? listOf(approved ? [] : [waiting], { previous: null }) : listOf([goal(8, { title: 'Mentor two engineers', owner: REPORT })], { previous: null }),
        ),
        ...on(WS_OKR_ENDPOINTS['API-217'], () => ({ ...CONTEXT, can: { ...CONTEXT.can, assign: true } })),
        ...on(WS_OKR_ENDPOINTS['API-205'], ({ body }) => {
          posted.push(body);
          approved = true;
          return { id: waiting.id };
        }),
      },
    );
    await openGoals(worker, '/goals?view=team');
    expect(within(screen.getAllByRole('tablist', { name: GOALS.tabs.label })[0] as HTMLElement).getAllByRole('tab').map((tab) => tab.textContent)).toContain('Team');
    const section = screen.getByRole('region', { name: GOALS.approvals.title });
    expect(within(section).getByText('Reduce build time')).toBeTruthy();
    expect(within(section).getByRole('button', { name: GOALS.approvals.returnIt })).toBeTruthy();
    await act(() => fireEvent.click(within(section).getByRole('button', { name: GOALS.approvals.approve })));
    expect(within(section).queryByText('Reduce build time')).toBeNull(); // gone as the press lands
    await waitFor(() => expect(posted).toEqual([{ decision: 'approve' }]));
    expect((await screen.findAllByText(GOALS.approvals.approved)).length).toBeGreaterThan(0);
    expect(within(section).getByText(GOALS.empty.approvals.title)).toBeTruthy();
  });

  it('needs a note to return a goal, and sends it with the decision', async () => {
    const waiting = goal(7, { title: 'Reduce build time', owner: REPORT, state: 'draft', approvalState: 'submitted' });
    const posted: unknown[] = [];
    const worker = signedIn(
      { capabilities: ['workspace.manager'] },
      {
        ...on(WS_OKR_ENDPOINTS['API-200'], ({ query }) => listOf(query?.view === 'approvals' ? [waiting] : [], { previous: null })),
        ...on(WS_OKR_ENDPOINTS['API-217'], () => ({ ...CONTEXT, can: { ...CONTEXT.can, assign: true } })),
        ...on(WS_OKR_ENDPOINTS['API-205'], ({ body }) => {
          posted.push(body);
          return { id: waiting.id };
        }),
      },
    );
    await openGoals(worker, '/goals?view=team');
    await act(() => fireEvent.click(within(screen.getByRole('region', { name: GOALS.approvals.title })).getByRole('button', { name: GOALS.approvals.returnIt })));
    const dialog = await screen.findByRole('dialog', { name: GOALS.approvals.returnTitle });
    await act(() => fireEvent.click(within(dialog).getByRole('button', { name: GOALS.approvals.returnConfirm })));
    expect(await within(dialog).findByText(GOALS.approvals.needNote)).toBeTruthy();
    type(within(dialog).getByRole('textbox', { name: GOALS.approvals.returnNote }), 'Make the target measurable.');
    await act(() => fireEvent.click(within(dialog).getByRole('button', { name: GOALS.approvals.returnConfirm })));
    await waitFor(() => expect(posted).toEqual([{ decision: 'return', note: 'Make the target measurable.' }]));
    expect((await screen.findAllByText(GOALS.approvals.returnedToast)).length).toBeGreaterThan(0);
  });
});

describe('Goals: a failed approvals read and over-long text', () => {
  it('says so in the Waiting for approval section, with a button that reads again, never a silent gap', async () => {
    let up = false;
    const waiting = goal(7, { title: 'Reduce build time', owner: REPORT, state: 'draft', approvalState: 'submitted' });
    const worker = signedIn(
      { capabilities: ['workspace.manager'] },
      {
        ...on(WS_OKR_ENDPOINTS['API-200'], ({ query }) =>
          query?.view === 'approvals' ? (up ? listOf([waiting], { previous: null }) : apiError('INTERNAL', 500)) : listOf([], { previous: null }),
        ),
        ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT),
      },
    );
    await openGoals(worker, '/goals?view=team');
    const section = screen.getByRole('region', { name: GOALS.approvals.title });
    expect(within(section).getByText(GOALS.approvals.failed)).toBeTruthy();
    up = true;
    await act(() => fireEvent.click(within(section).getByRole('button', { name: PAGE_STATES.reload })));
    expect(await within(screen.getByRole('region', { name: GOALS.approvals.title })).findByText('Reduce build time')).toBeTruthy();
  });

  it('says a title is over its limit beside the field, keeps what was typed, and sends nothing', async () => {
    const posted: unknown[] = [];
    const worker = signedIn(
      {},
      {
        ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf([])),
        ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT),
        ...on(WS_OKR_ENDPOINTS['API-216'], () => ({ assigned: 0, remaining: 100 })),
        ...on(WS_OKR_ENDPOINTS['API-201'], ({ body }) => {
          posted.push(body);
          return { id: fakeId(50) };
        }),
      },
    );
    await openGoals(worker, '/goals?new=individual');
    const drawer = await screen.findByRole('dialog', { name: GOALS.form.createTitle });
    const long = 'A'.repeat(205);
    type(within(drawer).getByRole('textbox', { name: GOALS.form.titleField }), long);
    expect(await within(drawer).findByText(GOALS.tooLong(200, 205))).toBeTruthy();
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: GOALS.form.create })));
    expect(posted).toEqual([]);
    expect((within(drawer).getByRole('textbox', { name: GOALS.form.titleField }) as HTMLInputElement).value).toBe(long);
  });
});

describe('Goals: alignment', () => {
  it('shows the hierarchy as a tree, each row with its progress and status', async () => {
    const company = goal(1, { title: 'Grow the business', level: 'company', weight: 0, childCount: 1, progress: 60 });
    const department = goal(2, { title: 'Faster delivery', level: 'department', orgUnit: { id: fakeId(60), name: 'Department A' }, parentId: company.id, weight: 0, childCount: 1, progress: 60 });
    const mine = goal(3, { title: 'Ship the billing rewrite', parentId: department.id });
    const worker = signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf([company, department, mine])), ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT) });
    await openGoals(worker, '/goals?view=alignment');
    expect(reads(worker)[0]).toBe('GET /api/v1/goals/objectives?view=all');
    const tree = screen.getByRole('treegrid', { name: GOALS.tree.label });
    const rows = within(tree).getAllByRole('row');
    expect(rows.map((row) => row.getAttribute('aria-level'))).toEqual(['1', '2', '3']);
    expect(within(rows[0] as HTMLElement).getByText('Grow the business')).toBeTruthy();
    expect(within(rows[2] as HTMLElement).getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40');
  });
});

describe('Goals: while viewing as someone', () => {
  it('turns every write in a goal’s drawer off too, the menu’s and the confirmations’ included', async () => {
    const summary = goal(1, { title: 'Ship the billing rewrite' });
    const worker = signedIn(
      { viewingAs: { displayName: 'HR Admin A', startedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 1_800_000).toISOString() } },
      {
        ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf([summary])),
        ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT),
        ...on(WS_OKR_ENDPOINTS['API-202'], () => detailOf(summary, { can: { edit: true, submit: true, decide: false, changeState: true, addKeyResult: true, alignChild: true } })),
        ...on(WS_OKR_ENDPOINTS['API-211'], () => ({ items: [] })),
        ...on(WS_OKR_ENDPOINTS['API-212'], () => ({ items: [] })),
        ...on(WS_OKR_ENDPOINTS['API-215'], () => ({ items: [] })),
      },
    );
    await openGoals(worker, `/goals?objective=${fakeId(1)}`);
    const drawer = await screen.findByRole('dialog', { name: 'Ship the billing rewrite' });
    await within(drawer).findByText(KR.title);
    for (const name of [GOALS.actions.edit, GOALS.actions.submit, GOALS.kr.update, GOALS.kr.add, GOALS.drawer.children.add]) {
      expect(within(drawer).getByRole('button', { name }).getAttribute('aria-disabled'), name).toBe('true');
    }
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: GOALS.actions.more })));
    const items = await screen.findAllByRole('menuitem');
    expect(items.map((item) => item.getAttribute('aria-disabled'))).toEqual(['true', 'true']); // close, cancel
    expect(within(drawer).getByText(KR.title)).toBeTruthy(); // the data is all there to read
    expect(worker.calls.some((call) => call.startsWith('POST'))).toBe(false);
  });

  it('turns every write off and says why', async () => {
    const worker = signedIn(
      { viewingAs: { displayName: 'HR Admin A', startedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 1_800_000).toISOString() } },
      { ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf([goal(1)])), ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT) },
    );
    await openGoals(worker);
    const button = within(screen.getByRole('main')).getByRole('button', { name: GOALS.newGoal });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.getAttribute('aria-describedby')).toBeTruthy();
  });
});
