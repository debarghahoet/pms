// @vitest-environment happy-dom
// Goals through the fake Worker: the list loaded, its empty state and its failed read, the skeleton, a goal's drawer by
// its address, a progress update, creating a goal, approving one from the Team tab, the alignment tree, and view-only.
// Synthetic people, named by role.
import { fromThousandths, WS_OKR_ENDPOINTS, type WsOkrObjectiveDetail } from '@pms/contracts/api';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PAGE_STATES } from '../../shared/copy.ts';
import { openApp } from '../../testing/app.ts';
import { expectOneLineRows } from '../../testing/oneLine.ts';
import { apiError, fakeId, on, signedIn } from '../../testing/fakeWorker.ts';
import { GOALS } from './copy.ts';
import { CONTEXT, detailOf, goal, installAreaHooks, KR, listOf, openGoals, press, reads, REPORT, typeInto, withDetail } from './fixtures.ts';

installAreaHooks();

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
    expect(screen.getByRole('group', { name: GOALS.tiles.label })).toBeTruthy();
    expect(screen.getByRole('group', { name: GOALS.tiles.average })).toBeTruthy();
    expect(screen.getByRole('group', { name: GOALS.tiles.atRisk }).textContent).toContain('of 2');
    expect(screen.getByText(GOALS.table.weight(50))).toBeTruthy(); // the card's foot: how much of the 100 is assigned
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
    expect(screen.getByText(GOALS.empty.status.title)).toBeTruthy(); // the quarter has goals; none with this status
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
    expect(strip(GOALS.tiles.onTrack).textContent).not.toContain('% of goals'); // the same fact is not said twice
    expect(strip(GOALS.tiles.atRisk).textContent).toContain(GOALS.tiles.plusOff(1));
    expect(strip(GOALS.tiles.waiting).textContent).toContain('1');
    // the tiles only read: none is selected, and the chart under them always draws the average
    expect(document.querySelector('[role="radio"], [data-selected-item]')).toBeNull();
    expect(screen.getByRole('region', { name: GOALS.chart.title(GOALS.tiles.average) })).toBeTruthy();
    // only the big value takes its colour, from its state: on track green, at risk amber, waiting purple; the average against the quarter's pace (30% at 76% gone: red)
    const tone = (name: string): string | undefined => strip(name).dataset['tone'];
    expect(tone(GOALS.tiles.onTrack)).toBe('positive');
    expect(tone(GOALS.tiles.atRisk)).toBe('warning');
    expect(tone(GOALS.tiles.waiting)).toBe('waiting');
    expect(tone(GOALS.tiles.average)).toBe('danger');
  });

  it('shows the goals off track as the fourth figure for someone who approves nothing', async () => {
    const worker = signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf([goal(1, { status: 'off_track' })])), ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT) });
    await openGoals(worker);
    expect(screen.getByRole('group', { name: GOALS.tiles.offTrack }).textContent).toContain('of 1');
    expect(screen.getByRole('group', { name: GOALS.tiles.offTrack }).dataset['tone']).toBe('danger');
    expect(screen.queryByRole('group', { name: GOALS.tiles.waiting })).toBeNull();
  });
});

describe('Goals: the empty state', () => {
  it('says there are no goals in one line, with the header\'s "New goal" the only way to add one, and keeps the landmarks', async () => {
    const worker = signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf([], { previous: null })), ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT) });
    const { router } = await openGoals(worker);
    // the kit's empty card: one line, in the one form the tile under the average uses too ("No goals this quarter yet.")
    expect(GOALS.empty.mine('current', 'Q4 2026')).toBe(GOALS.tiles.noGoals('current', 'Q4 2026'));
    expect(screen.getAllByText(GOALS.tiles.noGoals('current', 'Q4 2026'))).toHaveLength(2);
    expect(document.querySelector('[data-tour="goals.primary"]')).not.toBeNull();
    expect(document.querySelector('[data-tour="goals.list"]')).not.toBeNull();
    const buttons = within(screen.getByRole('main')).getAllByRole('button', { name: GOALS.newGoal });
    expect(buttons).toHaveLength(1); // the header's: the empty card does not repeat it
    await act(() => fireEvent.click(buttons[0] as HTMLElement));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ new: 'individual' }));
    expect(await screen.findByRole('dialog', { name: GOALS.form.createTitle })).toBeTruthy();
  });

  it('shows the figures of no goals as a dash and bare counts: no "0%", no "of 0", no unit and no colour (ui-standards 4)', async () => {
    await openGoals(signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf([], { previous: null })), ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT) }));
    const average = screen.getByRole('group', { name: GOALS.tiles.average });
    expect(average.querySelector('[class*="value"]')?.textContent).toBe(GOALS.tiles.noFigure);
    expect(average.querySelector('[class*="unit"]')).toBeNull();
    expect(average.textContent).toContain(GOALS.tiles.noGoals('current', 'Q4 2026'));
    for (const label of [GOALS.tiles.onTrack, GOALS.tiles.atRisk, GOALS.tiles.offTrack]) expect(screen.getByRole('group', { name: label }).querySelector('[class*="unit"]')).toBeNull();
    const tiles = [...document.querySelectorAll('[data-component="kpi-strip-item"]')];
    expect(tiles.some((tile) => (tile as HTMLElement).dataset['tone'] !== undefined)).toBe(false);
    const text = tiles.map((tile) => tile.textContent ?? '').join(' | ');
    expect(text).not.toMatch(/(^|\D)0%/);
    expect(text).not.toMatch(/\bof 0\b/);
  });

  it('says there are no company goals in one line, with no button', async () => {
    const worker = signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf([])), ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT) });
    await openGoals(worker, '/goals?view=company');
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByText(GOALS.empty.company('current', 'Q4 2026'))).toBeTruthy();
    expect(within(panel).queryByRole('button', { name: GOALS.newGoal })).toBeNull();
  });
});

describe('Goals: a quarter other than the running one', () => {
  const emptyIn = (periodKey: string) => ({ ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf([], { periodKey, previous: null, weekly: { weeks: [], all: [], onTrack: [], atRisk: [], offTrack: [], waiting: [] } })), ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT) });

  it('says a closed quarter\'s empty lines in the past tense, on every tab and in the weekly chart, naming the quarter', async () => {
    await openGoals(signedIn({}, emptyIn('2026-Q3')), '/goals?period=2026-Q3');
    expect(screen.getByText('No goals were set in Q3 2026.')).toBeTruthy();
    expect(screen.getByText('No goal progress was recorded in Q3 2026.')).toBeTruthy();
    expect(screen.getByRole('group', { name: GOALS.tiles.average }).textContent).toContain('No goals in Q3 2026');
    expect(document.body.textContent).not.toMatch(/ yet\./);
  });

  it('names a quarter that has not begun, and keeps the running quarter\'s own words', async () => {
    await openGoals(signedIn({}, emptyIn('2027-Q1')), '/goals?period=2027-Q1');
    expect(screen.getByText('No goals for Q1 2027 yet.')).toBeTruthy();
    expect(screen.getByText('Weekly progress for Q1 2027 shows up after the first goal update.')).toBeTruthy();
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
    expect(region?.querySelectorAll('[data-component="kpi-strip-item"]')).toHaveLength(4);
    expect(region?.querySelectorAll('[data-component="kpi-strip"]')).toHaveLength(1); // the strip of four figures is one card
    expect(region?.querySelectorAll('[data-component="card"]')).toHaveLength(2); // the chart's card and the goals' card keep their boxes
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
  it('opens from its address with its key results, progress and tabs, and Back closes it', async () => {
    const { worker } = withDetail();
    const { router } = await openGoals(worker, `/goals?objective=${fakeId(1)}`);
    expect(router.state.location.search).toMatchObject({ objective: fakeId(1) });
    const drawer = await screen.findByRole('dialog', { name: 'Ship the billing rewrite' });
    expect(await within(drawer).findByText(KR.title)).toBeTruthy();
    expect(within(drawer).getByRole('progressbar', { name: GOALS.drawer.progress }).getAttribute('aria-valuetext')).toBe('40%');
    expect(within(drawer).getByRole('progressbar', { name: KR.title }).getAttribute('aria-valuetext')).toBe('1,00,000 invoices of 2,00,000 invoices');
    const tabs = within(drawer).getAllByRole('tab').map((tab) => tab.textContent);
    expect(tabs).toEqual(['Key results1', 'Updates', 'Comments', 'History']);
    await act(() => fireEvent.click(within(drawer).getByRole('tab', { name: GOALS.drawer.tabs.log })));
    expect(await within(drawer).findByText(GOALS.log.empty)).toBeTruthy();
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

  it('holds the footer its row says the goal will have while the goal is read: the same buttons, held with a reason, then ready in the same places', async () => {
    const summary = goal(1, { title: 'Ship the billing rewrite' });
    let release: (answer: WsOkrObjectiveDetail) => void = () => undefined;
    const held = new Promise<WsOkrObjectiveDetail>((resolve) => (release = resolve));
    const { worker } = withDetail({ ...on(WS_OKR_ENDPOINTS['API-202'], () => held) });
    const { router } = await openGoals(worker);
    const link = within(screen.getByRole('table', { name: GOALS.tableCaption.mine })).getByRole('link', { name: /Ship the billing rewrite/ });
    await act(() => router.navigate({ href: link.getAttribute('href') ?? '' }));
    const drawer = await screen.findByRole('dialog', { name: 'Ship the billing rewrite' });
    const footer = (): HTMLElement => [...drawer.children].find((part) => part.matches('[class*="footer"]')) as HTMLElement;
    const words = (): (string | null)[] => within(footer()).getAllByRole('button').map((b) => b.textContent);
    // my own active goal: Close, More and Edit, the two after it held
    expect(words()).toEqual([GOALS.close, `${GOALS.actions.more}`, GOALS.actions.edit]);
    expect(within(footer()).getByRole('button', { name: GOALS.actions.edit }).getAttribute('aria-disabled')).toBe('true');
    expect(within(footer()).getByRole('button', { name: GOALS.close }).hasAttribute('aria-disabled')).toBe(false);
    await act(async () => release(detailOf(summary)));
    await waitFor(() => expect(within(footer()).getByRole('button', { name: GOALS.actions.edit }).hasAttribute('aria-disabled')).toBe(false));
    expect(words()).toEqual([GOALS.close, `${GOALS.actions.more}`, GOALS.actions.edit]);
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
            : detailOf(child, { parent: { id: parent.id, title: parent.title, level: 'department', can: parent.can } }),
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
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: GOALS.kr.updateLabel(KR.title) })));
    expect(await screen.findByRole('dialog', { name: GOALS.update.title })).toBeTruthy(); // the same drawer, now the form
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    typeInto(screen.getByRole('textbox', { name: GOALS.update.currentValue }), '150000');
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
    typeInto(within(drawer).getByRole('textbox', { name: GOALS.form.titleField }), 'Move billing to the new service');
    typeInto(within(drawer).getByRole('textbox', { name: GOALS.form.weight }), '40');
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
    typeInto(within(drawer).getByRole('textbox', { name: GOALS.form.titleField }), 'Too heavy');
    typeInto(within(drawer).getByRole('textbox', { name: GOALS.form.weight }), '30');
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: GOALS.form.create })));
    expect(await within(drawer).findByText(GOALS.form.errors.weight)).toBeTruthy();
    expect(posted).toEqual([]);
  });
});

describe('Goals: approval from the Team tab', () => {
  const approvalsWorker = (decisions: unknown[]) => {
    const waiting = goal(7, { title: 'Reduce build time', owner: REPORT, state: 'draft', approvalState: 'submitted', weight: 40 });
    const worker = signedIn(
      { capabilities: ['workspace.manager'] },
      {
        ...on(WS_OKR_ENDPOINTS['API-200'], ({ query }) =>
          query?.view === 'approvals' ? listOf([waiting], { previous: null }) : listOf([goal(8, { title: 'Mentor two engineers', owner: REPORT })], { previous: null }),
        ),
        ...on(WS_OKR_ENDPOINTS['API-217'], () => ({ ...CONTEXT, can: { ...CONTEXT.can, assign: true } })),
        ...on(WS_OKR_ENDPOINTS['API-202'], () => detailOf(waiting, { can: { edit: false, submit: false, decide: true, changeState: false, addKeyResult: false, alignChild: false } })),
        ...on(WS_OKR_ENDPOINTS['API-211'], () => ({ items: [] })),
        ...on(WS_OKR_ENDPOINTS['API-212'], () => ({ items: [] })),
        ...on(WS_OKR_ENDPOINTS['API-215'], () => ({ items: [] })),
        ...on(WS_OKR_ENDPOINTS['API-205'], ({ body }) => {
          decisions.push(body);
          return { id: waiting.id };
        }),
      },
    );
    return { worker, waiting };
  };

  it('lists what waits for the manager, one row each, and repeats no buttons: the row is the target (O-03)', async () => {
    const { worker, waiting } = approvalsWorker([]);
    await openGoals(worker, '/goals?view=team');
    const section = screen.getByRole('region', { name: GOALS.approvals.title });
    expect(section.getAttribute('data-component')).toBe('card'); // a table with a title is a card, as the goals list's is
    expect(within(section).getByRole('heading', { level: 2, name: GOALS.approvals.title })).toBeTruthy();
    const link = within(section).getByRole('link', { name: /Reduce build time/ });
    expect(link.getAttribute('href')).toContain(`objective=${waiting.id}`); // opens the goal, where it is approved or returned
    expect(within(section).queryAllByRole('button', { name: new RegExp(`^(${GOALS.approvals.approve}|${GOALS.approvals.returnIt})\\b`) })).toHaveLength(0);
  });

  it('approves a goal from the goal the row opens', async () => {
    const decisions: unknown[] = [];
    const { worker } = approvalsWorker(decisions);
    await openGoals(worker, `/goals?view=team&objective=${fakeId(7)}`);
    const drawer = await screen.findByRole('dialog', { name: 'Reduce build time' });
    const approve = await within(drawer).findByRole('button', { name: GOALS.approvals.approve });
    await act(() => fireEvent.click(approve));
    await waitFor(() => expect(decisions).toEqual([{ decision: 'approve' }]));
    expect((await screen.findAllByText(GOALS.approvals.approved)).length).toBeGreaterThan(0);
  });

  it('needs a note to return a goal, and sends it with the decision', async () => {
    const decisions: unknown[] = [];
    const { worker } = approvalsWorker(decisions);
    await openGoals(worker, `/goals?view=team&objective=${fakeId(7)}`);
    const drawer = await screen.findByRole('dialog', { name: 'Reduce build time' });
    const giveBack = await within(drawer).findByRole('button', { name: GOALS.approvals.returnIt });
    await act(() => fireEvent.click(giveBack));
    const confirm = await within(drawer).findByRole('button', { name: GOALS.approvals.returnConfirm });
    await act(() => fireEvent.click(confirm));
    expect(await within(drawer).findByText(GOALS.approvals.needNote)).toBeTruthy();
    typeInto(within(drawer).getByRole('textbox', { name: GOALS.approvals.returnNote }), 'Make the target measurable.');
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: GOALS.approvals.returnConfirm })));
    await waitFor(() => expect(decisions).toEqual([{ decision: 'return', note: 'Make the target measurable.' }]));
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
    typeInto(within(drawer).getByRole('textbox', { name: GOALS.form.titleField }), long);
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
    const tree = await screen.findByRole('treegrid', { name: GOALS.tree.label });
    const rows = await within(tree).findAllByRole('row');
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
    for (const name of [GOALS.actions.edit, GOALS.actions.submit, GOALS.kr.updateLabel(KR.title), GOALS.kr.add, GOALS.drawer.children.add]) {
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

describe('Goals: a row is one line, 44 high', () => {
  const detailFor = (id: string, items: ReturnType<typeof goal>[]) => detailOf(items.find((item) => item.id === id) ?? items[0]!);
  const noMore = {
    ...on(WS_OKR_ENDPOINTS['API-211'], () => ({ items: [] })),
    ...on(WS_OKR_ENDPOINTS['API-212'], () => ({ items: [] })),
    ...on(WS_OKR_ENDPOINTS['API-215'], () => ({ items: [] })),
  };

  it('names a goal by its title alone, in the list and in the approvals; what kind of goal it is, is in its drawer', async () => {
    const items = [
      goal(1, { title: 'Ship the billing rewrite' }),
      goal(2, { title: 'Faster delivery', level: 'department', orgUnit: { id: fakeId(70), name: 'Technology' }, weight: 0 }),
      goal(3, { title: 'One company', level: 'company', weight: 0 }),
    ];
    const waiting = [goal(7, { title: 'Reduce build time', owner: REPORT, state: 'draft', approvalState: 'submitted', weight: 40 })];
    const worker = signedIn(
      { capabilities: ['workspace.manager'] },
      {
        ...on(WS_OKR_ENDPOINTS['API-200'], ({ query }) => (query?.view === 'approvals' ? listOf(waiting, { previous: null }) : listOf(items, { previous: null }))),
        ...on(WS_OKR_ENDPOINTS['API-217'], () => ({ ...CONTEXT, can: { ...CONTEXT.can, assign: true } })),
        ...on(WS_OKR_ENDPOINTS['API-202'], ({ params }) => detailFor(params.id, [...items, ...waiting])),
        ...noMore,
      },
    );
    const { router } = await openGoals(worker, '/goals?view=team');
    const tables = screen.getAllByRole('table');
    expect(tables).toHaveLength(2);
    for (const table of tables) {
      const rows = expectOneLineRows(table, { inline: [GOALS.columns.actions] }); // the approvals' two buttons sit side by side
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) expect(row.textContent).not.toMatch(/Individual goal|Department goal|Company goal/);
    }
    // the drawer a row opens says what kind of goal it is: a department's goal, with its department
    const link = within(screen.getByRole('table', { name: GOALS.tableCaption.team })).getByRole('link', { name: /Faster delivery/ });
    await act(() => router.navigate({ href: link.getAttribute('href') ?? '' }));
    const drawer = await screen.findByRole('dialog', { name: 'Faster delivery' });
    expect(within(drawer).getByText(GOALS.drawer.kind)).toBeTruthy();
    expect(await within(drawer).findByText(GOALS.subline.department('Technology'))).toBeTruthy();
  });

  it("keeps the note a goal was returned with out of its row: it is in the goal's drawer", async () => {
    const returned = goal(4, { title: 'Reduce build time', state: 'draft', approvalState: 'returned', decisionNote: 'Add a measure' });
    const worker = signedIn(
      {},
      {
        ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf([returned])),
        ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT),
        ...on(WS_OKR_ENDPOINTS['API-202'], () => {
          const detail = detailOf(returned);
          return { ...detail, objective: { ...detail.objective, decidedBy: REPORT } };
        }),
        ...noMore,
      },
    );
    const { router } = await openGoals(worker, '/goals?view=drafts');
    const table = screen.getByRole('table', { name: GOALS.tableCaption.drafts });
    const [row] = expectOneLineRows(table);
    expect(row?.textContent).toContain('Reduce build time');
    expect(row?.textContent).not.toContain('Add a measure');
    await act(() => router.navigate({ href: within(table).getByRole('link', { name: /Reduce build time/ }).getAttribute('href') ?? '' }));
    const drawer = await screen.findByRole('dialog', { name: 'Reduce build time' });
    expect(await within(drawer).findByText(GOALS.drawer.returnedNote(REPORT.displayName, 'Add a measure'))).toBeTruthy();
  });
});
