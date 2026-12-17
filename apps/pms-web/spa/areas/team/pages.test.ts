// @vitest-environment happy-dom
// My team on API-360 and API-361 through the fake Worker: the page's parts in order, the figures and their changes, the people table (its
// order, its filter, its paging, its one-line rows), the attention list, the drawer in the address and the page it leads to, the quarter in
// the address, the empty team, a failed read, the skeleton, and the person page's cards. Synthetic people, named by role.
import { type Session, WS_TEAM_ENDPOINTS, type WsTeam, type WsTeamMember, type WsTeamPerson } from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGE_STATES } from '../../shared/copy.ts';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { type FakeWorker, SESSION, apiError, fakeId, on, signedIn } from '../../testing/fakeWorker.ts';
import { PERSON, TEAM } from './copy.ts';

beforeAll(async () => {
  await import('./pages.tsx');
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

const MANAGER: Partial<Session> = { capabilities: [...SESSION.capabilities, 'workspace.manager'] };
const TODAY = '2026-12-09';
const PERIOD = { key: '2026-Q4', from: '2026-10-01', to: '2026-12-31', previousFrom: '2026-07-01', previousTo: '2026-09-30' } as const;
const quarterOf = (key: string) => {
  const year = Number(key.slice(0, 4));
  const q = Number(key.slice(6));
  const first = (q - 1) * 3 + 1;
  const pad = (n: number) => String(n).padStart(2, '0');
  const last = first + 2;
  const prev = q === 1 ? { year: year - 1, q: 4 } : { year, q: q - 1 };
  const pf = (prev.q - 1) * 3 + 1;
  return { key, from: `${year}-${pad(first)}-01`, to: `${year}-${pad(last)}-${last === 6 || last === 9 ? '30' : '31'}`, previousFrom: `${prev.year}-${pad(pf)}-01`, previousTo: `${prev.year}-${pad(pf + 2)}-${pf + 2 === 6 || pf + 2 === 9 ? '30' : '31'}` };
};
const QUARTERS = Array.from({ length: 8 }, (_, i) => `${2025 + Math.floor(i / 4)}-Q${(i % 4) + 1}`);
const PERIODS = { current: '2026-Q4', quarters: QUARTERS };
const NO_ATTENTION = { checkinsOverdue: 0, goalsNotUpdated: 0, reviewsWaiting: 0, actionsOverdue: 0, goalsAtRisk: 0, targetsBehind: 0 };

const member = (n: number, over: Partial<WsTeamMember> & { name?: string } = {}): WsTeamMember => {
  const { name, ...rest } = over;
  return {
    person: { id: fakeId(100 + n), displayName: name ?? `Tech Engineer ${String(n).padStart(2, '0')}`, designation: 'Software Engineer', department: { id: fakeId(900), name: 'Tech' } },
    direct: true,
    goals: 0,
    goalProgress: null,
    targets: 0,
    targetAchievement: null,
    oneOnOnesHeld: 0,
    lastOneOnOneOn: null,
    nextOneOnOneOn: null,
    lastCheckinOn: null,
    feedbackReceived: 0,
    reviewStage: null,
    attention: NO_ATTENTION,
    ...rest,
  };
};

/** Engineer 01 needs a look (a goal not updated, a review to write, an action item late); 02 is on track; Manager C is a skip-level. */
const E1 = member(1, {
  goals: 2,
  goalProgress: 35,
  targets: 1,
  targetAchievement: 30,
  oneOnOnesHeld: 2,
  lastOneOnOneOn: '2026-11-25',
  nextOneOnOneOn: '2026-12-10',
  lastCheckinOn: '2026-11-20',
  feedbackReceived: 1,
  reviewStage: 'awaiting_manager',
  attention: { checkinsOverdue: 0, goalsNotUpdated: 1, reviewsWaiting: 1, actionsOverdue: 1, goalsAtRisk: 1, targetsBehind: 1 },
});
const E2 = member(2, { goals: 1, goalProgress: 80, targets: 1, targetAchievement: 90, oneOnOnesHeld: 1, lastOneOnOneOn: '2026-12-02', reviewStage: 'in_calibration' });
const C = member(3, { name: 'Tech Manager C', direct: false });

const TEAM_DATA: WsTeam = {
  today: TODAY,
  period: PERIOD,
  periods: PERIODS,
  people: [E2, E1, C],
  goals: { total: 3, onTrack: 1, atRisk: 1, offTrack: 0, closed: 1, averageProgress: 48, previousTotal: 2, progressChange: 12 },
  targets: { total: 2, averageAchievement: 60, previousTotal: 1, achievementChange: -5 },
  oneOnOnes: { held: 3, previousHeld: 1 },
  reviews: { cycleName: 'Half-year review', total: 3, done: 1 },
  feedbackGiven: 2,
  series: { weeks: ['2026-11-18', '2026-11-25', '2026-12-02', '2026-12-09'], values: [40, 44, 46, 48] },
  attention: [
    { kind: 'goals_not_updated', person: { id: E1.person.id, displayName: E1.person.displayName }, count: 1 },
    { kind: 'reviews_waiting', person: { id: E1.person.id, displayName: E1.person.displayName }, count: 1 },
    { kind: 'actions_overdue', person: { id: E1.person.id, displayName: E1.person.displayName }, count: 1 },
  ],
};

const EMPTY: WsTeam = {
  ...TEAM_DATA,
  people: [],
  goals: { total: 0, onTrack: 0, atRisk: 0, offTrack: 0, closed: 0, averageProgress: null, previousTotal: 0, progressChange: null },
  targets: { total: 0, averageAchievement: null, previousTotal: 0, achievementChange: null },
  oneOnOnes: { held: 0, previousHeld: 0 },
  reviews: null,
  feedbackGiven: 0,
  series: { weeks: [], values: [] },
  attention: [],
};

const PERSON_DATA: WsTeamPerson = {
  today: TODAY,
  period: PERIOD,
  periods: PERIODS,
  person: E1.person,
  joinedOn: '2025-02-10',
  direct: true,
  goals: {
    total: 2,
    onTrack: 1,
    atRisk: 1,
    offTrack: 0,
    closed: 0,
    averageProgress: 35,
    previousTotal: 1,
    progressChange: 15,
    items: [
      { id: fakeId(300), title: 'Cut onboarding time', progress: 10, status: 'at_risk', closed: false },
      { id: fakeId(301), title: 'Grow renewals', progress: 60, status: 'on_track', closed: false },
    ],
  },
  targets: { total: 1, averageAchievement: 30, previousTotal: 1, achievementChange: -5, items: [{ id: fakeId(310), metricName: 'Calls made', periodLabel: 'Q4', achievement: 30, elapsedPercent: 70, pace: 'behind' }] },
  oneOnOnes: {
    held: 2,
    previousHeld: 1,
    lastOn: '2026-11-25',
    openActions: 2,
    overdueActions: 1,
    meetings: [
      { id: fakeId(320), scheduledOn: '2026-12-10', startTime: '15:30', state: 'scheduled' },
      { id: fakeId(321), scheduledOn: '2026-11-15', startTime: null, state: 'completed' },
    ],
  },
  checkins: { lastOn: '2026-11-20', nextDueOn: '2026-12-18', overdue: 0 },
  review: { cycleName: 'Half-year review', stage: 'awaiting_manager' },
  grades: [{ cycleName: 'First half review', grade: { key: 'exceeds', label: 'Exceeds expectations', tier: 'top' } }],
  feedback: { requested: 1, received: 1, previousReceived: 0, given: 1 },
  attention: E1.attention,
};

const team = (answer: (query: { period?: string | undefined }) => WsTeam | Response) => on(WS_TEAM_ENDPOINTS['API-360'], ({ query }) => answer(query));
const personRead = (answer: (request: { id: string; period?: string | undefined }) => WsTeamPerson | Response) =>
  on(WS_TEAM_ENDPOINTS['API-361'], ({ params, query }) => answer({ id: params.id, period: query.period }));
const reads = (worker: FakeWorker) => worker.calls.filter((call) => call.startsWith('GET /api/v1/team'));

async function openTeam(worker: FakeWorker, path = '/team') {
  const app = await openApp(path, worker);
  await waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());
  return app;
}

const section = (name: string) => screen.getByRole('region', { name });
const pickerButtons = (root: ParentNode = document) => {
  const group = root.querySelector('[data-component="period-picker"]') as HTMLElement;
  const [previous, trigger, next] = Array.from(group.querySelectorAll('button')) as HTMLElement[];
  return { group, previous: previous!, trigger: trigger!, next: next! };
};
/** The people table's names, in order. */
const names = () => within(section(TEAM.people.title)).getAllByRole('rowheader').map((cell) => (cell.textContent ?? '').replace(/^Person[A-Z]{1,2}/, ''));

describe('My team: the page', () => {
  it('has the page parts in order: the header, the toolbar, who needs a look and the team, the four figures, then the charts (ui-standards 5.8)', async () => {
    await openTeam(signedIn(MANAGER, team(() => TEAM_DATA)));
    const header = document.querySelector('[data-component="page-header"]') as HTMLElement;
    const toolbar = document.querySelector('[data-component="toolbar"]') as HTMLElement;
    const kpis = document.querySelector('[data-component="kpi-strip"]') as HTMLElement;
    const rows = Array.from(document.querySelectorAll('[data-height]')) as HTMLElement[];
    const order = [header, toolbar, rows[0]!, kpis, rows[1]!];
    for (let i = 1; i < order.length; i += 1) {
      expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING, `part ${i}`).toBeTruthy();
    }
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(TEAM.title);
    expect(document.title).toBe('My team · PMS');
    expect(header.textContent).toContain('3 people'); // one line of meta, with the count
    expect(kpis.querySelectorAll('[data-component="kpi-strip-item"]')).toHaveLength(4); // at most four
    expect(rows.map((row) => [row.getAttribute('data-height'), row.getAttribute('data-columns')])).toEqual([['chart', '1-2'], ['panel', '2-1']]); // 4 and 8 of 12, then 8 and 4
    expect(section(TEAM.people.title)).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([TEAM.attention.title, TEAM.people.title, TEAM.progress.title, TEAM.standing.title]);
  });

  it('puts the filter and the quarter in the toolbar\'s end, and nothing in its start (ui-standards 3.1)', async () => {
    await openTeam(signedIn(MANAGER, team(() => TEAM_DATA)));
    const toolbar = document.querySelector('[data-component="toolbar"]') as HTMLElement;
    const end = toolbar.querySelector('[data-slot="end"]') as HTMLElement;
    expect(toolbar.querySelector('[data-slot="start"]')?.textContent ?? '').toBe('');
    expect(end.textContent).toContain(`${TEAM.filter.label}: ${TEAM.filter.everyone}`);
    expect(end.querySelector('[data-component="period-picker"]')).not.toBeNull();
    expect(toolbar.querySelectorAll('[data-component="period-picker"]')).toHaveLength(1);
  });

  it('shows the four figures with their changes against the last quarter, each a link to its records', async () => {
    await openTeam(signedIn(MANAGER, team(() => TEAM_DATA)));
    const progress = screen.getByRole('group', { name: TEAM.kpi.progress });
    expect(progress.textContent).toContain('48');
    expect(progress.textContent).toContain('+12 pts');
    expect(progress.textContent).toContain(TEAM.period.vs);
    expect(within(progress).getByRole('link', { name: TEAM.kpi.viewGoals }).getAttribute('href')).toBe('/goals?view=team');
    const achievement = screen.getByRole('group', { name: TEAM.kpi.achievement });
    expect(achievement.textContent).toContain('60');
    expect(achievement.textContent).toContain('−5 pts');
    const held = screen.getByRole('group', { name: TEAM.kpi.held });
    expect(held.textContent).toContain('+2');
    expect(held.getAttribute('data-tone')).toBeNull(); // a count with no good or bad meaning is in the neutral ink
    const reviews = screen.getByRole('group', { name: TEAM.kpi.reviews });
    expect(reviews.textContent).toContain('1');
    expect(reviews.textContent).toContain('of 3'); // "x of y" for the running cycle
    expect(reviews.textContent).toContain('Half-year review');
    expect(progress.getAttribute('data-tone')).not.toBeNull(); // an average is coloured by the share of the quarter gone
  });

  it('counts the feedback given in the fourth tile when no review cycle is running, and shows a dash for averages over nothing', async () => {
    await openTeam(signedIn(MANAGER, team(() => ({ ...TEAM_DATA, reviews: null, goals: { ...TEAM_DATA.goals, total: 0, averageProgress: null, progressChange: null }, targets: { ...TEAM_DATA.targets, total: 0, averageAchievement: null } }))));
    expect(screen.queryByRole('group', { name: TEAM.kpi.reviews })).toBeNull();
    const given = screen.getByRole('group', { name: TEAM.kpi.feedbackGiven });
    expect(given.textContent).toContain('2');
    const progress = screen.getByRole('group', { name: TEAM.kpi.progress });
    expect(progress.textContent).toContain('—');
    expect(progress.textContent).not.toContain('%');
    expect(progress.textContent).toContain(TEAM.kpi.noGoals('current', 'Q4 2026'));
    expect(progress.getAttribute('data-tone')).toBeNull();
    expect(screen.getByRole('group', { name: TEAM.kpi.achievement }).textContent).toContain(TEAM.kpi.noTargets('current', 'Q4 2026'));
  });

  it('says what the quarter before lacked, with no change chip, when the quarter before had no goals', async () => {
    await openTeam(signedIn(MANAGER, team(() => ({ ...TEAM_DATA, goals: { ...TEAM_DATA.goals, previousTotal: 0, progressChange: 48 } }))));
    const tile = screen.getByRole('group', { name: TEAM.kpi.progress });
    expect(tile.textContent).toContain(TEAM.period.noGoalsBefore);
    expect(tile.querySelector('[data-component="delta"]')).toBeNull();
  });
});

describe('My team: the people table', () => {
  it('has a row for each person, those who need a look first and then by name, with the columns in the table order and numbers last', async () => {
    await openTeam(signedIn(MANAGER, team(() => TEAM_DATA)));
    expect(names()).toEqual(['Tech Engineer 01', 'Tech Engineer 02', 'Tech Manager C']);
    const card = section(TEAM.people.title);
    const headers = within(card).getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual([TEAM.people.columns.person, TEAM.people.columns.lastOneOnOne, TEAM.people.columns.review, TEAM.people.columns.progress, TEAM.people.columns.targets]);
    const rows = within(card).getAllByRole('row').slice(1);
    const first = within(rows[0]!).getAllByRole('cell').map((c) => c.textContent);
    expect(first[0]).toContain('Wed 25 Nov');
    expect(first[1]).toContain(TEAM.people.stage.awaiting_manager);
    expect(first[2]).toContain('35%');
    expect(first[3]).toContain('30%');
    // a person with no goals, targets, review or 1:1 shows dashes, never a zero
    const last = within(rows[2]!).getAllByRole('cell').map((c) => c.textContent);
    expect(last.every((text) => (text ?? '').endsWith('—'))).toBe(true);
  });

  it('shows the review as a stage chip, and no attention column: the list beside it holds that, so the count is shown once (ui-standards 5.3)', async () => {
    await openTeam(signedIn(MANAGER, team(() => TEAM_DATA)));
    const card = section(TEAM.people.title);
    expect(card.querySelectorAll('[data-component="status-chip"]').length).toBeGreaterThanOrEqual(2);
    expect(within(card).queryByText(/attention/i)).toBeNull();
    expect(within(section(TEAM.attention.title)).getAllByRole('listitem').length).toBeGreaterThan(0);
  });

  it('keeps every row one line: the table truncates, and the kit sets its row at 44', async () => {
    await openTeam(signedIn(MANAGER, team(() => TEAM_DATA)));
    const table = within(section(TEAM.people.title)).getByRole('table');
    expect(table.closest('[data-component="card"]')?.hasAttribute('data-fixed')).toBe(true); // the card never grows
    expect(table.getAttribute('data-truncate') ?? table.className).toBeTruthy();
    expect(table.querySelectorAll('tbody tr').length).toBe(3);
  });

  it('pages at ten rows with the pager in the card\'s foot, and goes to the next page', async () => {
    const many = Array.from({ length: 13 }, (_, i) => member(10 + i, { name: `Tech Engineer ${String(10 + i)}` }));
    await openTeam(signedIn(MANAGER, team(() => ({ ...TEAM_DATA, people: many }))));
    expect(names()).toHaveLength(10);
    const card = section(TEAM.people.title);
    expect(card.textContent).toContain('1–10 of 13');
    await act(() => fireEvent.click(within(card).getByRole('button', { name: TEAM.people.paging.next })));
    expect(names()).toHaveLength(3);
    expect(card.textContent).toContain('11–13 of 13');
  });

  it('has no pager for a team of one page', async () => {
    await openTeam(signedIn(MANAGER, team(() => TEAM_DATA)));
    expect(within(section(TEAM.people.title)).queryByRole('button', { name: TEAM.people.paging.next })).toBeNull();
  });

  it('shows only direct reports, or only those who need a look, as the address says, and says so when none do', async () => {
    const worker = signedIn(MANAGER, team(() => TEAM_DATA));
    await openTeam(worker, '/team?show=direct');
    expect(names()).toEqual(['Tech Engineer 01', 'Tech Engineer 02']);
    expect(reads(worker)).toEqual(['GET /api/v1/team']); // the filter narrows the table; it reads nothing again
    cleanup();
    await openTeam(worker, '/team?show=attention');
    expect(names()).toEqual(['Tech Engineer 01']);
    cleanup();
    await openTeam(signedIn(MANAGER, team(() => ({ ...TEAM_DATA, people: [E2] }))), '/team?show=attention');
    expect(screen.getByText(TEAM.people.noMatch.attention)).toBeTruthy();
  });

  it('changes the filter from the toolbar, into the address, without reading the team again', async () => {
    const worker = signedIn(MANAGER, team(() => TEAM_DATA));
    const { router } = await openTeam(worker);
    await act(() => fireEvent.click(screen.getByRole('button', { name: new RegExp(`${TEAM.filter.label}: ${TEAM.filter.everyone}`) })));
    const menu = await screen.findByRole('menu');
    await act(() => fireEvent.click(within(menu).getByRole('menuitemradio', { name: TEAM.filter.direct })));
    await waitFor(() => expect(router.state.location.search).toEqual({ show: 'direct' }));
    expect(names()).toEqual(['Tech Engineer 01', 'Tech Engineer 02']);
    expect(reads(worker)).toEqual(['GET /api/v1/team']);
  });
});

describe('My team: what needs the manager', () => {
  it('lists each thing on a person as one row that links to them, the person named once', async () => {
    await openTeam(signedIn(MANAGER, team(() => TEAM_DATA)));
    const card = section(TEAM.attention.title);
    const items = within(within(card).getByRole('list')).getAllByRole('listitem');
    expect(items.map((item) => item.querySelector('a')?.getAttribute('href'))).toEqual([`/team/${E1.person.id}`, `/team/${E1.person.id}`, `/team/${E1.person.id}`]);
    expect(items.map((item) => item.querySelector('a')?.textContent)).toEqual([
      'Tech Engineer 01 1 goal not updated',
      'Tech Engineer 01 Manager review waiting',
      'Tech Engineer 01 1 action item overdue',
    ]);
    expect(items[2]?.querySelector('[data-urgency="overdue"]')).not.toBeNull(); // urgency is the glyph's colour
    expect(items[0]?.querySelector('[data-urgency]')).toBeNull();
  });

  it('says nothing needs the manager, in the same card, when nothing does', async () => {
    await openTeam(signedIn(MANAGER, team(() => ({ ...TEAM_DATA, attention: [] }))));
    expect(within(section(TEAM.attention.title)).getByText(TEAM.attention.empty)).toBeTruthy();
  });

  it('draws the team\'s progress and where its open goals stand, each with its words', async () => {
    await openTeam(signedIn(MANAGER, team(() => TEAM_DATA)));
    const chart = section(TEAM.progress.title).querySelector('[data-component="area-chart"]') as HTMLElement;
    expect(chart.getAttribute('aria-label')).toBe(TEAM.progress.title);
    expect(chart.textContent).toContain('The team went from 40% on 18 Nov to 48% on 9 Dec.');
    const standing = section(TEAM.standing.title);
    const rows = within(standing).getAllByRole('listitem'); // the kit's bar list, as Insights shows it: label, bar, number
    expect(rows.map((row) => row.textContent)).toEqual([`${TEAM.standing.on_track}1`, `${TEAM.standing.at_risk}1`, `${TEAM.standing.off_track}0`]);
    expect(rows.map((row) => row.getAttribute('data-family'))).toEqual(['good', 'attention', 'problem']); // the status colours, with the words beside them
  });

  it('keeps both cards of a row, as the kit\'s empty card, when there is no progress or no open goal yet', async () => {
    await openTeam(signedIn(MANAGER, team(() => ({ ...TEAM_DATA, series: { weeks: TEAM_DATA.series.weeks, values: [null, null, null, null] }, goals: { ...TEAM_DATA.goals, onTrack: 0, atRisk: 0, offTrack: 0 } }))));
    expect(within(section(TEAM.progress.title)).getByText(TEAM.progress.empty('current', 'Q4 2026'))).toBeTruthy();
    expect(within(section(TEAM.standing.title)).getByText(TEAM.standing.empty('current', 'Q4 2026'))).toBeTruthy();
  });
});

describe('My team: a person, in a drawer and then on their page', () => {
  it('opens the person from their row into a drawer in the address, with their figures and one way on, and Back closes it', async () => {
    const worker = signedIn(MANAGER, { ...team(() => TEAM_DATA), ...personRead(() => PERSON_DATA) });
    const { router, history } = await openTeam(worker);
    const link = within(section(TEAM.people.title)).getByRole('link', { name: /Tech Engineer 01/ });
    expect(link.getAttribute('href')).toBe(`/team?person=${E1.person.id}`);
    // the app's link provider (App.tsx) turns a press on the row into this navigation; the harness has none, so it is made here
    await act(() => router.navigate({ href: link.getAttribute('href') ?? '' }));
    const drawer = await screen.findByRole('dialog', { name: E1.person.displayName });
    expect(router.state.location.search).toEqual({ person: E1.person.id });
    expect(drawer.textContent).toContain('Software Engineer · Tech');
    for (const text of ['35%', '30%', TEAM.kpi.held, TEAM.kpi.feedbackReceived, TEAM.drawer.next, TEAM.dates.tomorrow, TEAM.drawer.lastCheckin, 'Fri 20 Nov', TEAM.people.stage.awaiting_manager, '1 goal not updated', '1 goal at risk or off track', '1 target behind pace']) {
      expect(drawer.textContent, text).toContain(text);
    }
    expect(drawer.textContent).not.toContain('SECRET');
    expect(reads(worker)).toEqual(['GET /api/v1/team']); // every field was in the row: no second read
    // Back closes it
    act(() => history.back());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(router.state.location.search).toEqual({});
  });

  it('opens straight on the person when the address names them, and goes to their page from "Open performance"', async () => {
    const worker = signedIn(MANAGER, { ...team(() => TEAM_DATA), ...personRead(() => PERSON_DATA) });
    const { router } = await openTeam(worker, `/team?person=${E1.person.id}`);
    const drawer = await screen.findByRole('dialog', { name: E1.person.displayName });
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: new RegExp(TEAM.drawer.open) })));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/team/${E1.person.id}`));
    expect((await screen.findByRole('heading', { level: 1, name: E1.person.displayName })).textContent).toBe('Tech Engineer 01');
    expect(reads(worker)).toContain(`GET /api/v1/team/people/${E1.person.id}`);
  });

  it('ignores a person who is not on the team: no drawer opens', async () => {
    await openTeam(signedIn(MANAGER, team(() => TEAM_DATA)), `/team?person=${fakeId(999)}`);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('My team: a quarter that is not the running one', () => {
  const PAST_PERIOD = quarterOf('2026-Q3');
  const FUTURE_PERIOD = quarterOf('2027-Q2');
  const pastTeam: WsTeam = {
    ...TEAM_DATA,
    period: PAST_PERIOD,
    people: [{ ...E1, lastOneOnOneOn: null, nextOneOnOneOn: null, lastCheckinOn: null, reviewStage: null }],
    reviews: null,
    series: { weeks: [], values: [] },
  };

  it('names the quarter under the fourth figure, and says the attention list is today\'s', async () => {
    await openTeam(signedIn(MANAGER, team(() => pastTeam)), '/team?period=2026-Q3');
    const feedback = screen.getByRole('group', { name: TEAM.kpi.feedbackGiven });
    expect(feedback.textContent).toContain('Q3 2026');
    expect(feedback.textContent).not.toContain('This quarter');
    expect(screen.getAllByRole('heading', { level: 2 }).map((h2) => h2.textContent)).toContain(TEAM.attention.titleToday);
    expect(screen.queryByRole('heading', { level: 2, name: TEAM.attention.title })).toBeNull();
    // the list itself is the live one the answer carries
    expect(within(section(TEAM.attention.titleToday)).getAllByRole('link')).toHaveLength(3);
    // today's items open the person's page for the running quarter, where they are shown, not for the closed one chosen
    for (const link of within(section(TEAM.attention.titleToday)).getAllByRole('link')) expect(link.getAttribute('href'), link.textContent ?? '').toBe(`/team/${E1.person.id}`);
    // a person who has nothing in the quarter reads as a dash in the quarter's columns, never a date from another one
    const row = within(section(TEAM.people.title)).getAllByRole('row').find((r) => r.textContent?.includes('Tech Engineer 01'));
    expect(row?.textContent).not.toMatch(/Nov|Dec/);
  });

  it('keeps the plain title in the running quarter and in the person drawer, and says today in the drawer of another quarter', async () => {
    await openTeam(signedIn(MANAGER, team(() => TEAM_DATA)));
    expect(screen.getByRole('heading', { level: 2, name: TEAM.attention.title })).toBeTruthy();
    expect(screen.getByRole('group', { name: TEAM.kpi.reviews })).toBeTruthy();
    cleanup();
    await openTeam(signedIn(MANAGER, team(() => ({ ...pastTeam, reviews: null }))), `/team?period=2026-Q3&person=${E1.person.id}`);
    const drawer = await screen.findByRole('dialog', { name: E1.person.displayName });
    expect(drawer.textContent).toContain(TEAM.drawer.attentionToday);
  });

  it('says what a closed quarter held in the past tense and a future one in the future, naming the quarter, on the person page', async () => {
    const empty = (period: typeof PAST_PERIOD): WsTeamPerson => ({
      ...PERSON_DATA,
      period,
      goals: { ...PERSON_DATA.goals, total: 0, averageProgress: null, progressChange: null, items: [] },
      targets: { ...PERSON_DATA.targets, total: 0, averageAchievement: null, items: [] },
      oneOnOnes: { ...PERSON_DATA.oneOnOnes, meetings: [], lastOn: null, openActions: 0, overdueActions: 0 },
      checkins: { lastOn: null, nextDueOn: null, overdue: 0 },
      review: null,
      grades: [],
    });
    const open = async (period: typeof PAST_PERIOD, key: string) => {
      await openTeam(signedIn(MANAGER, personRead(() => empty(period))), `/team/${E1.person.id}?period=${key}`);
    };
    await open(PAST_PERIOD, '2026-Q3');
    const q3 = TEAM.period.name('2026-Q3');
    expect(within(section('1:1s')).getByText(`You had no 1:1s with this person in ${q3}.`)).toBeTruthy();
    expect(within(section('Check-ins')).getByText(`No check-ins were held in ${q3}.`)).toBeTruthy();
    expect(within(section('Reviews')).getByText(`No review or grade covered ${q3}.`)).toBeTruthy();
    expect(within(section('Goals')).getByText(`No goals in ${q3}.`)).toBeTruthy();
    cleanup();
    await open(FUTURE_PERIOD, '2027-Q2');
    for (const card of ['1:1s', 'Check-ins', 'Reviews', 'Goals', 'Targets']) expect(within(section(card)).getByText('Q2 2027 has not started.'), card).toBeTruthy();
  });

  it('says "this quarter" for the running quarter and names the quarter for any other, in the words every card of it uses', () => {
    expect(TEAM.kpi.gaveIn('current', 'Q4 2026')).toBe('This quarter');
    expect(TEAM.kpi.gaveIn('past', 'Q1 2025')).toBe('Q1 2025');
    const words = (state: 'current' | 'past' | 'future', name: string): string[] => [
      TEAM.kpi.info.progress(state, name),
      TEAM.kpi.info.held(state, name),
      TEAM.kpi.info.reviews(state, name),
      TEAM.kpi.info.feedbackGiven(state, name),
      TEAM.standing.info(state, name),
      PERSON.cards.goals.caption(state, name),
      PERSON.cards.targets.caption(state, name),
      PERSON.cards.oneOnOnes.caption(state, name),
    ];
    for (const text of words('current', 'Q4 2026')) expect(text).not.toMatch(/\bthe quarter\b(?! before)|Q4 2026/);
    for (const text of words('past', 'Q1 2025')) expect(text).toMatch(/Q1 2025|review cycle for Q1 2025/);
    for (const text of words('past', 'Q1 2025').filter((t) => !/review cycle/.test(t))) expect(text).not.toMatch(/this quarter/i);
    for (const text of words('future', 'Q3 2027')) expect(text).not.toMatch(/this quarter/i);
  });

  it('names what the person page\'s links open: the team\'s lists, which are not one person\'s', () => {
    expect(PERSON.kpi.viewGoals).toBe('View all of the team’s goals');
    expect(PERSON.kpi.viewTargets).toBe('View all of the team’s targets');
    expect(PERSON.cards.goals.open).toBe('Open the team’s goals');
    expect(PERSON.cards.targets.open).toBe('Open the team’s targets');
  });
});

describe('My team: the quarter', () => {
  it('keeps the quarter in the address and reads again for it; the current quarter leaves it out', async () => {
    const worker = signedIn(MANAGER, team((query) => ({ ...TEAM_DATA, period: query.period === undefined ? PERIOD : quarterOf(query.period) })));
    const { router } = await openTeam(worker);
    expect(pickerButtons().trigger.textContent).toBe('Q4 2026');
    await act(() => fireEvent.click(pickerButtons().previous));
    await waitFor(() => expect(router.state.location.search).toEqual({ period: '2026-Q3' }));
    await waitFor(() => expect(pickerButtons().trigger.textContent).toBe('Q3 2026'));
    expect(reads(worker)).toEqual(['GET /api/v1/team', 'GET /api/v1/team?period=2026-Q3']);
    await act(() => fireEvent.click(pickerButtons().next));
    await waitFor(() => expect(router.state.location.search).toEqual({}));
  });

  it('opens a shared address on its quarter, and drops an address that is not a quarter', async () => {
    const worker = signedIn(MANAGER, team((query) => ({ ...TEAM_DATA, period: query.period === undefined ? PERIOD : quarterOf(query.period) })));
    await openTeam(worker, '/team?period=2025-Q3');
    expect(reads(worker)).toEqual(['GET /api/v1/team?period=2025-Q3']);
    expect(pickerButtons().trigger.textContent).toBe('Q3 2025');
    cleanup();
    const again = signedIn(MANAGER, team(() => TEAM_DATA));
    await openTeam(again, '/team?period=month');
    expect(reads(again)).toEqual(['GET /api/v1/team']);
  });
});

describe('My team: the empty team, errors and loading', () => {
  it('says no one reports to the person, with no figure, no toolbar and no card', async () => {
    await openTeam(signedIn(MANAGER, team(() => EMPTY)));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(TEAM.title);
    expect(screen.getByText(TEAM.empty)).toBeTruthy();
    expect(document.querySelector('[data-component="kpi-strip"]')).toBeNull();
    expect(document.querySelector('[data-component="period-picker"]')).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
    expect(document.querySelector('main')?.textContent).not.toMatch(/\d+%/); // no figure is invented
  });

  it('shows its skeleton after 300 ms in the page\'s own boxes, then the page once', async () => {
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const worker = signedIn(MANAGER, team(() => ready.then(() => TEAM_DATA) as never));
    const { router } = await openApp('/tasks', worker);
    act(() => {
      void router.navigate({ to: '/team' });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    const region = document.querySelector('main [aria-busy="true"]') as HTMLElement;
    expect(region.getAttribute('data-skeleton')).toBe('shown');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(TEAM.title); // the route's title, at once
    expect(screen.getAllByRole('heading', { level: 2 }).map((h2) => h2.textContent)).toEqual([TEAM.attention.title, TEAM.people.title, TEAM.progress.title, TEAM.standing.title]);
    const shape = (root: ParentNode) => ({
      kpis: root.querySelectorAll('[data-component="kpi-strip-item"]').length,
      rows: Array.from(root.querySelectorAll('[data-height]')).map((row) => `${row.getAttribute('data-height')}/${row.getAttribute('data-columns')}/${row.children.length}`),
      columns: Array.from(root.querySelectorAll('thead th')).map((th) => th.textContent),
      picker: Array.from(root.querySelectorAll('[data-component="period-picker"] button')).map((b) => b.className),
      toolbar: root.querySelector('[data-component="toolbar"]')?.className,
      toolbarStart: root.querySelector('[data-component="toolbar"] [data-slot="start"]')?.textContent, // the filter is in the skeleton, whole
    });
    const skeleton = shape(region);
    expect(pickerButtons(region).trigger.textContent).toBe(''); // the picker's box, with no quarter yet
    act(() => answer());
    await act(() => vi.advanceTimersByTimeAsync(250));
    await waitFor(() => expect(document.querySelector('main [aria-busy]')).toBeNull());
    const loaded = shape(document.querySelector('main') as HTMLElement);
    expect(loaded).toEqual(skeleton); // the same boxes: nothing shifts when the data arrives
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })));
  });

  it('prints the loaded card\'s own attention title in the skeleton of a quarter that is not the running one', async () => {
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const worker = signedIn(MANAGER, team(() => ready.then(() => ({ ...TEAM_DATA, period: quarterOf('2025-Q1') })) as never));
    const { router } = await openApp('/tasks', worker);
    act(() => {
      void router.navigate({ to: '/team', search: { period: '2025-Q1' } });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    expect(document.querySelector('main [aria-busy="true"]')?.getAttribute('data-skeleton')).toBe('shown');
    expect(screen.getAllByRole('heading', { level: 2 }).map((h2) => h2.textContent)).toEqual([TEAM.attention.titleToday, TEAM.people.title, TEAM.progress.title, TEAM.standing.title]);
    act(() => answer());
    await act(() => vi.advanceTimersByTimeAsync(250));
    await waitFor(() => expect(document.querySelector('main [aria-busy]')).toBeNull());
    expect(screen.getAllByRole('heading', { level: 2 }).map((h2) => h2.textContent)).toContain(TEAM.attention.titleToday);
  });

  it('says it has nothing to show when the read fails on the first visit, and its button reads again', async () => {
    let up = false;
    await openTeam(signedIn(MANAGER, team(() => (up ? TEAM_DATA : apiError('INTERNAL', 500)))));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(TEAM.title);
    expect(screen.getByText(TEAM.failed)).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    up = true;
    await act(() => fireEvent.click(screen.getByRole('button', { name: PAGE_STATES.reload })));
    expect(await screen.findByText(TEAM.attention.title)).toBeTruthy();
  });
});

describe('Person: the page', () => {
  const open = (answer: () => WsTeamPerson | Response = () => PERSON_DATA, path = `/team/${E1.person.id}`) => openTeam(signedIn(MANAGER, personRead(answer)), path);

  it('names the person, with a way back, their role, department and tenure, and one action: scheduling a 1:1', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Tech Engineer 01');
    const header = document.querySelector('[data-component="page-header"]') as HTMLElement;
    expect(within(header).getByRole('link', { name: PERSON.back.label }).getAttribute('href')).toBe('/team');
    expect(header.textContent).toContain('Software Engineer · Tech · 1 year 9 months here');
    const actions = within(header).getAllByRole('button');
    expect(actions.map((b) => b.textContent)).toEqual([PERSON.schedule]);
  });

  it('has the page parts in order: header, the quarter\'s toolbar, their goals and targets, the four figures, then rows of equal cards (ui-standards 5.8)', async () => {
    await open();
    const rows = Array.from(document.querySelectorAll('[data-height]'));
    const parts = [
      document.querySelector('[data-component="page-header"]'),
      document.querySelector('[data-component="toolbar"]'),
      rows[0],
      document.querySelector('[data-component="kpi-strip"]'),
      ...rows.slice(1),
    ] as HTMLElement[];
    for (let i = 1; i < parts.length; i += 1) expect(parts[i - 1]!.compareDocumentPosition(parts[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelectorAll('[data-component="kpi-strip-item"]')).toHaveLength(4);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Goals', 'Targets', '1:1s', 'Check-ins', 'Reviews', 'Feedback']);
    expect(document.querySelector('[data-component="toolbar"]')?.querySelectorAll('[data-component="period-picker"]')).toHaveLength(1);
  });

  it('shows the four figures with their changes', async () => {
    await open();
    expect(screen.getByRole('group', { name: PERSON.kpi.progress }).textContent).toContain('+15 pts');
    expect(screen.getByRole('group', { name: PERSON.kpi.achievement }).textContent).toContain('−5 pts');
    expect(screen.getByRole('group', { name: PERSON.kpi.held }).textContent).toContain('+1');
    expect(screen.getByRole('group', { name: PERSON.kpi.feedback }).textContent).toContain('+1');
  });

  it('lists their goals, each row opening the goal in the Goals drawer, and their targets with the achievement meter and pace', async () => {
    await open();
    const goals = section('Goals');
    const rows = within(goals).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.querySelector('a')?.getAttribute('href'))).toEqual([`/goals?view=team&objective=${fakeId(300)}`, `/goals?view=team&objective=${fakeId(301)}`]);
    expect(rows[0]?.textContent).toContain('At risk');
    expect(rows[0]?.textContent).toContain('10%');
    const targets = section('Targets');
    const meter = within(targets).getByRole('progressbar');
    expect(meter.getAttribute('aria-valuetext')).toBe('30%');
    expect(targets.textContent).toContain('Behind pace');
    expect(within(targets).getAllByRole('row')[1]?.querySelector('a')?.getAttribute('href')).toBe(`/targets?view=team&target=${fakeId(310)}`);
  });

  it('lists the viewer\'s own 1:1s with the person, the check-in dates, the review stage with past grades as tier chips, and feedback counts only', async () => {
    await open();
    const meetings = section('1:1s');
    expect(within(meetings).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([`/one-on-ones/meetings/${fakeId(320)}`, `/one-on-ones/meetings/${fakeId(321)}`]);
    expect(meetings.textContent).toContain('Overdue action items');
    const checkins = section('Check-ins');
    expect(checkins.textContent).toContain('Fri 20 Nov');
    expect(checkins.textContent).toContain('Fri 18 Dec');
    const reviews = section('Reviews');
    expect(reviews.textContent).toContain('Half-year review');
    expect(reviews.textContent).toContain(PERSON.stage.awaiting_manager);
    const grade = within(reviews).getByText('Exceeds expectations').closest('[data-component="status-chip"]') as HTMLElement;
    expect(grade.getAttribute('data-family')).toBe('good'); // the top tier is green
    expect(grade.closest('li')?.textContent).toBe('First half reviewExceeds expectations'); // a list row: the cycle at the start, the grade's chip at the end
    const feedback = section('Feedback');
    expect(feedback.textContent).toContain(PERSON.cards.feedback.note);
    // "Received" is the tile's figure above: the card keeps only what the tiles do not say (rule 5.3)
    expect(within(feedback).getAllByRole('term').map((d) => d.textContent)).toEqual([PERSON.cards.feedback.requested, PERSON.cards.feedback.given]);
    expect(within(feedback).getAllByRole('definition').map((d) => d.textContent)).toEqual(['1', '1']);
    expect(meetings.textContent).not.toContain('Held this quarter');
  });

  it('keeps the quarter in the address, and reads that quarter', async () => {
    const worker = signedIn(MANAGER, personRead(({ period }) => ({ ...PERSON_DATA, period: period === undefined ? PERIOD : quarterOf(period) })));
    const { router } = await openTeam(worker, `/team/${E1.person.id}`);
    await act(() => fireEvent.click(pickerButtons().previous));
    await waitFor(() => expect(router.state.location.search).toEqual({ period: '2026-Q3' }));
    await waitFor(() => expect(pickerButtons().trigger.textContent).toBe('Q3 2026'));
    expect(reads(worker)).toEqual([`GET /api/v1/team/people/${E1.person.id}`, `GET /api/v1/team/people/${E1.person.id}?period=2026-Q3`]);
  });

  it('keeps empty cards at their height with one line each, and shows dashes, not zeros, for averages over nothing', async () => {
    await open(() => ({
      ...PERSON_DATA,
      goals: { ...PERSON_DATA.goals, total: 0, averageProgress: null, progressChange: null, items: [] },
      targets: { ...PERSON_DATA.targets, total: 0, averageAchievement: null, items: [] },
      oneOnOnes: { ...PERSON_DATA.oneOnOnes, meetings: [], lastOn: null, openActions: 0, overdueActions: 0 },
      checkins: { lastOn: null, nextDueOn: null, overdue: 0 },
      review: null,
      grades: [],
    }));
    expect(within(section('Goals')).getByText(PERSON.cards.goals.empty('current', 'Q4 2026'))).toBeTruthy();
    expect(within(section('Targets')).getByText(PERSON.cards.targets.empty('current', 'Q4 2026'))).toBeTruthy();
    expect(within(section('1:1s')).getByText(PERSON.cards.oneOnOnes.empty('current', 'Q4 2026'))).toBeTruthy();
    expect(section('1:1s').querySelector('dl')).toBeNull(); // one line, not a row of zeros under it
    expect(section('Reviews').querySelector('dl')).toBeNull();
    expect(within(section('Check-ins')).getByText(PERSON.cards.checkins.empty('current', 'Q4 2026'))).toBeTruthy();
    expect(within(section('Reviews')).getByText(PERSON.cards.reviews.empty('current', 'Q4 2026'))).toBeTruthy();
    // an empty card is the kit's: one muted line, centred in the card (O-20), not a note at its top
    for (const name of ['1:1s', 'Check-ins', 'Reviews']) expect(section(name).querySelector('[data-component="empty-card"]')).not.toBeNull();
    expect(screen.getByRole('group', { name: PERSON.kpi.progress }).textContent).toContain('—');
  });

  it('shows "Page not found", the same as for an unknown id, when the server refuses the person', async () => {
    await open(() => apiError('NOT_FOUND', 404));
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Page not found');
    expect(screen.queryByText('Tech Engineer 01')).toBeNull();
  });

  it('shows its skeleton in the same boxes while the person loads', async () => {
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const worker = signedIn(MANAGER, personRead(() => ready.then(() => PERSON_DATA) as never));
    const { router } = await openApp('/tasks', worker);
    act(() => {
      void router.navigate({ to: '/team/$personId', params: { personId: E1.person.id } });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    const region = document.querySelector('main [aria-busy="true"]') as HTMLElement;
    const shape = (root: ParentNode) => ({
      kpis: root.querySelectorAll('[data-component="kpi-strip-item"]').length,
      rows: Array.from(root.querySelectorAll('[data-height]')).map((row) => `${row.getAttribute('data-height')}/${row.getAttribute('data-columns')}/${row.children.length}`),
      headings: Array.from(root.querySelectorAll('h2')).map((h) => h.textContent),
    });
    const skeleton = shape(region);
    act(() => answer());
    await act(() => vi.advanceTimersByTimeAsync(250));
    await waitFor(() => expect(document.querySelector('main [aria-busy]')).toBeNull());
    expect(shape(document.querySelector('main') as HTMLElement)).toEqual(skeleton);
  });
});
