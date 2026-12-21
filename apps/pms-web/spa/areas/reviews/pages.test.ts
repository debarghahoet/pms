// @vitest-environment happy-dom
// Reviews through the fake Worker: my reviews, my team's, the cycles, calibration and the grade scale, and one review's own
// page. For each: the data, the empty state and its action, a failed read and its reload, the skeleton, and a write with its
// success and its refusal. Every person is a role label.
import {
  type Session,
  WS_REVIEWS_ENDPOINTS,
  type WsReviewCalibration,
  type WsReviewCycleDetail,
  type WsReviewCycleSummary,
  type WsReviewDetail,
  type WsReviewMine,
  type WsReviewTeam,
} from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { act, cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatDate, istToday } from '../../format.ts';
import { PAGE_STATES } from '../../shared/copy.ts';
import { stateTone } from '../../shared/status/stateTone.ts';
import { announced, mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { expectOneLineRows } from '../../testing/oneLine.ts';
import { type FakeWorker, apiError, fakeId, on, signedIn, wsPerson } from '../../testing/fakeWorker.ts';
import { REVIEWS } from './copy.ts';
import { sharedDueNote } from './team/TeamTiles.tsx';
import { sharedOverdue } from './model.ts';
import { addDays, cycleDefaults, keyFor, reviewsHref, reviewsSearch, tabsFor, tierOf } from './model.ts';

// the whole suite runs on a loaded machine: a drawer or a page that takes a second to open is slow, not broken
configure({ asyncUtilTimeout: 5000 });

beforeAll(async () => {
  await Promise.all([import('./pages.tsx'), import('../home/pages.tsx')]);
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

const ADMIN: Partial<Session> = { capabilities: ['workspace.admin'] };
const MANAGER: Partial<Session> = { capabilities: ['workspace.manager'] };
/** Next, in a review form shown one part at a time. */
const next = () => act(() => fireEvent.click(screen.getByRole('button', { name: REVIEWS.review.steps.next })));
const press = (name: string) => act(() => fireEvent.click(screen.getByRole('button', { name })));
const reads = (worker: FakeWorker, call: string) => worker.calls.filter((c) => c.startsWith(call)).length;

const SCALE = [
  { key: 'outstanding', label: 'Outstanding', description: 'Well beyond the role.', band: 'high', expectedShare: 10 },
  { key: 'exceeds', label: 'Exceeds expectations', description: 'More than agreed.', band: 'high', expectedShare: 20 },
  { key: 'meets', label: 'Meets expectations', description: 'What was agreed.', band: 'medium', expectedShare: 50 },
  { key: 'partially_meets', label: 'Partially meets expectations', description: 'Some gaps.', band: 'low', expectedShare: 15 },
  { key: 'needs_improvement', label: 'Needs improvement', description: 'Short of the role.', band: 'low', expectedShare: 5 },
] as const;
const QUESTIONS = [
  { id: 'achievements', kind: 'text', text: 'What are you most proud of achieving?', required: true },
  { id: 'growth', kind: 'text', text: 'Where do you want to grow next?', required: false },
] as const;

const brief = (n: number, state: WsReviewCycleSummary['state'], more: Partial<WsReviewCycleSummary> = {}) => ({
  id: fakeId(n),
  name: `Half year ${n}`,
  state,
  periodFrom: '2026-07-01',
  periodTo: '2026-12-31',
  selfDueOn: '2026-12-20',
  managerDueOn: '2027-01-10',
  ...more,
});
const COUNTS = { total: 8, selfSubmitted: 5, managerSubmitted: 2, graded: 0, published: 0, acknowledged: 0 };
const summary = (n: number, state: WsReviewCycleSummary['state'], counts = COUNTS): WsReviewCycleSummary => ({ ...brief(n, state), counts, createdAt: '2026-12-01T05:30:00.000Z' });

describe('My reviews', () => {
  const mine = (over: Partial<WsReviewMine['items'][number]>[] = []): WsReviewMine => ({
    items: [
      { id: fakeId(101), cycle: brief(1, 'closed'), selfDueOn: '2026-06-20', selfSubmittedAt: '2026-06-10T05:30:00.000Z', publishedAt: '2026-07-20T05:30:00.000Z', acknowledgedAt: '2026-07-21T05:30:00.000Z', finalGrade: { key: 'meets', label: 'Meets expectations', tier: 'middle' }, next: 'done' },
      { id: fakeId(102), cycle: brief(2, 'self_review'), selfDueOn: '2026-12-20', selfSubmittedAt: null, publishedAt: null, acknowledgedAt: null, finalGrade: null, next: 'write_self' },
      ...over.map((o, i) => ({ id: fakeId(110 + i), cycle: brief(3 + i, 'manager_review'), selfDueOn: null, selfSubmittedAt: '2026-12-02T05:30:00.000Z', publishedAt: null, acknowledgedAt: null, finalGrade: null, next: 'wait' as const, ...o })),
    ],
  });

  it('puts what needs the person first, with the next step as the one primary action, and every card a link to its review', async () => {
    const worker = signedIn({}, on(WS_REVIEWS_ENDPOINTS['API-280'], () => mine()));
    const { router } = await openApp('/reviews', worker);
    expect(document.title).toBe('Reviews · PMS');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(REVIEWS.title);
    expect(screen.queryByRole('tablist')).toBeNull(); // a person with one view has no tabs
    const cards = within(within(screen.getByRole('main')).getByRole('list')).getAllByRole('listitem');
    expect(cards.map((card) => within(card).getByRole('heading', { level: 3 }).textContent)).toEqual(['Half year 2', 'Half year 1']);
    expect(within(cards[0] as HTMLElement).getByText(REVIEWS.mine.next.write_self)).toBeTruthy();
    expect(within(cards[0] as HTMLElement).getByText(REVIEWS.stage.self_review)).toBeTruthy();
    expect(within(cards[1] as HTMLElement).getByText('Meets expectations')).toBeTruthy();
    const primary = screen.getByRole('button', { name: REVIEWS.mine.writeSelf });
    expect(primary.getAttribute('data-tour')).toBe('reviews.primary');
    expect(document.querySelector('[data-tour="reviews.list"]')).not.toBeNull();
    // the views landmark is the tab list itself: someone with only their own reviews has no tabs, and the tour falls back to the list
    expect(document.querySelector('[data-tour="reviews.views"]')).toBeNull();
    await act(() => fireEvent.click(primary));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/reviews/${fakeId(102)}`));
  });

  it('leads with what is due, what waits on the person and, for a manager, the assessments left, and never says the stage twice', async () => {
    const team: WsReviewTeam = {
      cycles: [brief(2, 'self_review')],
      cycle: brief(2, 'self_review'),
      items: [
        { id: fakeId(201), subject: wsPerson(11, 'Report A1', { designation: 'Engineer' }), direct: true, selfDueOn: '2026-12-20', managerDueOn: '2027-01-10', selfSubmitted: true, managerSubmitted: false, proposedGrade: null, finalGrade: null, canWrite: true },
        { id: fakeId(202), subject: wsPerson(12, 'Report A2', { designation: 'Engineer' }), direct: true, selfDueOn: '2026-12-20', managerDueOn: '2027-01-10', selfSubmitted: false, managerSubmitted: true, proposedGrade: null, finalGrade: null, canWrite: false },
      ],
    };
    const worker = signedIn({ capabilities: ['workspace.manager'] }, { ...on(WS_REVIEWS_ENDPOINTS['API-280'], () => mine()), ...on(WS_REVIEWS_ENDPOINTS['API-281'], () => team) });
    await openApp('/reviews', worker);
    const group = (name: string) => screen.getByRole('group', { name });
    expect(screen.queryByRole('group', { name: 'Your review stage' })).toBeNull(); // the stage is the chip on the review's card
    expect(group(REVIEWS.mine.tiles.due).textContent).toContain(REVIEWS.mine.tiles.selfDue('Sun 20 Dec'));
    expect(group(REVIEWS.mine.tiles.needsYou).textContent).toContain('of 2');
    expect(group(REVIEWS.mine.tiles.team).textContent).toContain('of 2'); // one of the two assessments is left
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: REVIEWS.mine.tiles.openDue }).getAttribute('href')).toBe(`/reviews/${fakeId(102)}`);
    expect(main.getByRole('link', { name: REVIEWS.mine.tiles.openTeam }).getAttribute('href')).toBe('/reviews?tab=team&show=todo');
  });

  it('says why each figure is what it is at every stage of the cycle: the team tile in calibration, the self review tile once the stage has passed', async () => {
    const team: WsReviewTeam = { cycles: [brief(2, 'calibration')], cycle: brief(2, 'calibration'), items: [] };
    const worker = signedIn({ capabilities: ['workspace.manager'] }, { ...on(WS_REVIEWS_ENDPOINTS['API-280'], () => mine([{ cycle: brief(3, 'calibration') }])), ...on(WS_REVIEWS_ENDPOINTS['API-281'], () => team) });
    await openApp('/reviews', worker);
    // a cycle is in calibration, so the team tile never says that none is running
    const left = screen.getByRole('group', { name: REVIEWS.mine.tiles.team });
    expect(left.textContent).toContain(REVIEWS.mine.tiles.teamClosed);
    expect(left.textContent).not.toMatch(/No cycle/);
  });

  it('gives the self review tile a line for the reason it has no date', async () => {
    const sent: WsReviewMine = { items: [{ id: fakeId(110), cycle: brief(3, 'manager_review'), selfDueOn: null, selfSubmittedAt: '2026-12-02T05:30:00.000Z', publishedAt: null, acknowledgedAt: null, finalGrade: null, next: 'wait' }] };
    const worker = signedIn({}, on(WS_REVIEWS_ENDPOINTS['API-280'], () => sent));
    await openApp('/reviews', worker);
    const due = screen.getByRole('group', { name: REVIEWS.mine.tiles.due });
    expect(due.textContent).toContain('—');
    expect(due.textContent).toContain(REVIEWS.mine.tiles.selfIn); // its self review is in
  });

  it('shows a count out of nothing as the count alone: no "of 0" for a manager whose team is in no cycle (ui-standards 4)', async () => {
    const team: WsReviewTeam = { cycles: [], cycle: null, items: [] };
    const worker = signedIn({ capabilities: ['workspace.manager'] }, { ...on(WS_REVIEWS_ENDPOINTS['API-280'], () => mine()), ...on(WS_REVIEWS_ENDPOINTS['API-281'], () => team) });
    await openApp('/reviews', worker);
    const left = screen.getByRole('group', { name: REVIEWS.mine.tiles.team });
    expect(left.textContent).toContain(REVIEWS.mine.tiles.teamNoReviews);
    expect(left.querySelector('[class*="unit"]')).toBeNull();
    const text = [...document.querySelectorAll('[data-component="kpi-strip-item"]')].map((tile) => tile.textContent ?? '').join(' | ');
    expect(text).not.toMatch(/(^|\D)0%/);
    expect(text).not.toMatch(/\bof 0\b/);
    expect(screen.getByRole('group', { name: REVIEWS.mine.tiles.needsYou }).textContent).toContain('of 2'); // a real total still shows
  });

  it('shows no fourth figure to someone who manages nobody', async () => {
    await openApp('/reviews', signedIn({}, on(WS_REVIEWS_ENDPOINTS['API-280'], () => mine())));
    expect(screen.queryByRole('group', { name: REVIEWS.mine.tiles.team })).toBeNull();
    expect(screen.getByRole('group', { name: REVIEWS.mine.tiles.needsYou })).toBeTruthy();
  });

  it('says there are no reviews yet, with nothing to press, to a person who can do nothing about it', async () => {
    await openApp('/reviews', signedIn({}, on(WS_REVIEWS_ENDPOINTS['API-280'], () => ({ items: [] }))));
    expect(screen.getByText(REVIEWS.mine.empty.title)).toBeTruthy();
    expect(within(screen.getByRole('main')).queryByRole('button')).toBeNull();
  });

  it('gives an admin one primary action from the empty state: the new cycle, opened at its address', async () => {
    const worker = signedIn(
      ADMIN,
      {
        ...on(WS_REVIEWS_ENDPOINTS['API-280'], () => ({ items: [] })),
        ...on(WS_REVIEWS_ENDPOINTS['API-287'], () => ({ items: [] })),
        ...on(WS_REVIEWS_ENDPOINTS['API-295'], () => ({ departments: [], everyone: 3 })),
      },
    );
    const { router } = await openApp('/reviews', worker);
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([REVIEWS.tabs.mine, REVIEWS.tabs.team, REVIEWS.tabs.cycles, REVIEWS.tabs.calibration, REVIEWS.tabs.grades]);
    await press(REVIEWS.mine.empty.action);
    await waitFor(() => expect(router.state.location.search).toMatchObject({ tab: 'cycles', new: '1' }));
    expect(await screen.findByRole('dialog', { name: REVIEWS.cycles.new.title })).toBeTruthy();
  });

  it('says it has nothing to show when the read fails, and its button reads again', async () => {
    let up = false;
    const worker = signedIn({}, on(WS_REVIEWS_ENDPOINTS['API-280'], () => (up ? mine() : apiError('INTERNAL', 500))));
    await openApp('/reviews', worker);
    expect(screen.getByText(REVIEWS.failed)).toBeTruthy();
    up = true;
    await press(PAGE_STATES.reload);
    expect((await screen.findAllByText('Half year 2')).length).toBeGreaterThan(0); // in the figure and on its card
    expect(reads(worker, 'GET /api/v1/reviews/mine')).toBe(2);
  });

  it("shows its skeleton after 300 ms, in the page's own boxes and busy, then the page once, announced", async () => {
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const worker = signedIn({}, on(WS_REVIEWS_ENDPOINTS['API-280'], () => ready.then(() => mine())));
    const { router } = await openApp('/nowhere', worker);
    act(() => {
      void router.navigate({ to: '/reviews' });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    const region = document.querySelector('main [aria-busy="true"]');
    expect(region?.getAttribute('data-skeleton')).toBe('shown');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(REVIEWS.title);
    expect(region?.querySelectorAll('[data-component="kpi-strip"]')).toHaveLength(0); // the figures come after the cards and are drawn with the data: how many cards there are is the data's
    expect(region?.querySelectorAll('[data-component="card"]')).toHaveLength(2); // and two review cards
    act(() => answer());
    await act(() => vi.advanceTimersByTimeAsync(250));
    await waitFor(() => expect(document.querySelector('main [aria-busy]')).toBeNull());
    expect(screen.getAllByText('Half year 2').length).toBeGreaterThan(0);
    expect(announced().filter((said) => said === REVIEWS.title)).toHaveLength(1);
  });
});

describe('Team reviews', () => {
  const team = (): WsReviewTeam => ({
    cycles: [brief(2, 'manager_review'), brief(1, 'closed')],
    cycle: brief(2, 'manager_review'),
    items: [
      { id: fakeId(201), subject: wsPerson(11, 'Report A1', { designation: 'Engineer' }), direct: true, selfDueOn: '2026-12-20', managerDueOn: '2027-01-10', selfSubmitted: true, managerSubmitted: false, proposedGrade: null, finalGrade: null, canWrite: true },
      { id: fakeId(202), subject: wsPerson(12, 'Report A2'), direct: true, selfDueOn: '2026-12-20', managerDueOn: '2027-01-10', selfSubmitted: false, managerSubmitted: true, proposedGrade: { key: 'meets', label: 'Meets expectations', tier: 'middle' }, finalGrade: null, canWrite: false },
      { id: fakeId(203), subject: wsPerson(13, 'Report C1'), direct: false, selfDueOn: '2026-12-20', managerDueOn: '2027-01-10', selfSubmitted: true, managerSubmitted: false, proposedGrade: null, finalGrade: null, canWrite: false },
    ],
  });

  it('leads with the figures and a table of the people, the next assessment as the primary action', async () => {
    const worker = signedIn(MANAGER, on(WS_REVIEWS_ENDPOINTS['API-281'], () => team()));
    const { router } = await openApp('/reviews?tab=team', worker);
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([REVIEWS.tabs.mine, REVIEWS.tabs.team]);
    expect(screen.getByRole('tab', { selected: true }).textContent).toBe(REVIEWS.tabs.team);
    const tiles = [...document.querySelectorAll('[data-component="kpi-strip-item"]')].map((tile) => tile.textContent);
    expect(tiles).toHaveLength(3);
    expect(tiles[1]).toContain(REVIEWS.team.tiles.toWrite);
    // every row has the same due date, so it is said once under the figure of the step it is for, and the table has no Due column (ui-standards 5.4)
    expect(tiles[1]).toContain(REVIEWS.due(formatDate('2027-01-10', { today: istToday() })));
    const table = screen.getByRole('table', { name: REVIEWS.team.caption });
    expect(within(table).queryByRole('columnheader', { name: REVIEWS.team.columns.due })).toBeNull();
    expect(within(table).getAllByRole('columnheader')).toHaveLength(4);
    const card = screen.getByRole('region', { name: REVIEWS.team.heading });
    expect(card.getAttribute('data-component')).toBe('card');
    expect(within(card).getByRole('heading', { level: 2, name: REVIEWS.team.heading })).toBeTruthy();
    expect(card.contains(table) && card.closest('[data-tour="reviews.list"]') !== null).toBe(true);
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => /Report [AC]\d/.exec(row.textContent ?? '')?.[0])).toEqual(['Report A1', 'Report A2', 'Report C1']);
    // a row is one line (44 high): the designation, and the skip-level line, are not in it
    expect(expectOneLineRows(table)).toHaveLength(3);
    expect(rows[0]?.textContent).not.toContain('Engineer');
    expect(rows[2]?.textContent).not.toContain('Reports to');
    expect(within(rows[0] as HTMLElement).getByText(REVIEWS.team.assessment.open)).toBeTruthy();
    expect(within(rows[1] as HTMLElement).getByTitle('Meets expectations').textContent).toBe('Meets');
    // a grade wears its tier's colour, as on Calibration: never the plain grey chip
    expect(within(rows[1] as HTMLElement).getByTitle('Meets expectations').querySelector('[data-family]')?.getAttribute('data-family')).toBe(stateTone('grade', 'middle'));
    expect(within(rows[2] as HTMLElement).getByText(REVIEWS.team.assessment.above)).toBeTruthy();
    // the figure opens what is behind it
    const show = screen.getByRole('link', { name: REVIEWS.team.tiles.show });
    expect(show.getAttribute('href')).toBe('/reviews?tab=team&show=todo');
    await act(() => router.navigate({ href: show.getAttribute('href') ?? '' }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ tab: 'team', show: 'todo' }));
    expect(within(screen.getByRole('table', { name: REVIEWS.team.caption })).getAllByRole('row')).toHaveLength(2);
    expect(reads(worker, 'GET /api/v1/reviews/team')).toBe(1); // a filter is the page's, it reads nothing again
    await press(REVIEWS.team.primary);
    await waitFor(() => expect(router.state.location.pathname).toBe(`/reviews/${fakeId(201)}`));
  });

  it('keeps a Due column when the rows differ, judged on the whole cycle, and says no date above the table', async () => {
    const data = team();
    data.items[1] = { ...(data.items[1] as WsReviewTeam['items'][number]), managerDueOn: '2027-01-17' };
    const worker = signedIn(MANAGER, on(WS_REVIEWS_ENDPOINTS['API-281'], () => data));
    await openApp('/reviews?tab=team', worker);
    const table = screen.getByRole('table', { name: REVIEWS.team.caption });
    expect(within(table).getAllByRole('columnheader').map((header) => header.textContent)).toContain(REVIEWS.team.columns.due);
    const tiles = [...document.querySelectorAll('[data-component="kpi-strip-item"]')].map((tile) => tile.textContent ?? '');
    expect(tiles.join(' ')).not.toContain(REVIEWS.due('').trim());
  });

  it('says the shared due date at every stage, so with the column gone it is stated once whatever the stage and whoever is done', () => {
    const everyone = team().items;
    const done = everyone.map((item) => ({ ...item, selfSubmitted: true, managerSubmitted: true }));
    for (const state of ['self_review', 'manager_review', 'calibration', 'published', 'closed'] as const) {
      expect(sharedDueNote(done, state, '2026-12-10')).toMatch(/^Due /); // all 8 of 8 done, in calibration too: still stated, not dropped
      expect(sharedDueNote(everyone, state, '2026-12-10')).toMatch(/^Due /);
    }
    expect(sharedDueNote(everyone, 'manager_review', '2027-02-01')).toMatch(/^Overdue since /); // an unwritten assessment past its date
    // the count under that line takes the danger tone, as the same fact does elsewhere (O-21)
    expect(sharedOverdue(everyone, 'manager_review', '2027-02-01')).toBe(true);
    expect(sharedOverdue(everyone, 'manager_review', '2026-12-10')).toBe(false);
    expect(sharedDueNote(done, 'calibration', '2027-02-01')).toMatch(/^Due /); // everything written: it was on time
    expect(sharedDueNote([...done, { ...(done[0] as WsReviewTeam['items'][number]), managerDueOn: '2027-01-17' }], 'calibration', '2026-12-10')).toBe(''); // the rows differ: the column says it
  });

  it('keeps the table in a fixed card of the chart row, with its page of ten and the pager in its foot', async () => {
    const worker = signedIn(MANAGER, on(WS_REVIEWS_ENDPOINTS['API-281'], () => team()));
    await openApp('/reviews?tab=team', worker);
    const card = screen.getByRole('region', { name: REVIEWS.team.heading });
    expect(card.hasAttribute('data-fixed')).toBe(true);
    expect(card.closest('[data-tour="reviews.list"]')?.getAttribute('data-height')).toBe('chart');
  });

  it('says there is nothing for the team yet, in one line with no button', async () => {
    const worker = signedIn(MANAGER, on(WS_REVIEWS_ENDPOINTS['API-281'], () => ({ cycles: [], cycle: null, items: [] })));
    await openApp('/reviews?tab=team', worker);
    expect(screen.getByText(REVIEWS.team.empty.title)).toBeTruthy();
    expect(within(screen.getByRole('main')).queryByRole('button')).toBeNull();
  });
});

describe('Team reviews: the designation moved out of the row', () => {
  it("is in the review the row opens: its summary says the person's role", async () => {
    const detail = reviewDetail({ viewer: { self: false, manager: true, recordedManager: true, admin: false } });
    await openApp(`/reviews/${fakeId(201)}`, signedIn(MANAGER, on(WS_REVIEWS_ENDPOINTS['API-282'], () => detail)));
    const summary = await screen.findByRole('group', { name: REVIEWS.review.summary.heading });
    expect(within(summary).getByText(REVIEWS.review.summary.role)).toBeTruthy();
    expect(within(summary).getByText('Engineer')).toBeTruthy();
  });
});

describe('Cycles', () => {
  it('lists the cycles with how far each has got, the latest as figures that open it, and a drawer for one', async () => {
    const cycles = [summary(2, 'self_review'), summary(1, 'closed', { total: 8, selfSubmitted: 8, managerSubmitted: 8, graded: 8, published: 8, acknowledged: 8 })];
    const detail: WsReviewCycleDetail = {
      cycle: { ...brief(2, 'self_review'), questions: [...QUESTIONS], gradeScale: [...SCALE] },
      counts: COUNTS,
      people: [
        { id: fakeId(201), subject: wsPerson(11, 'Report A1'), manager: { id: fakeId(5), displayName: 'Manager A' }, selfSubmitted: true, managerSubmitted: false, selfDueOn: '2026-12-20', managerDueOn: '2027-01-10', selfExtended: false, managerExtended: false },
        { id: fakeId(202), subject: wsPerson(12, 'Report A2'), manager: null, selfSubmitted: false, managerSubmitted: false, selfDueOn: '2026-12-24', managerDueOn: '2027-01-10', selfExtended: true, managerExtended: false },
      ],
    };
    const worker = signedIn(ADMIN, { ...on(WS_REVIEWS_ENDPOINTS['API-287'], () => ({ items: cycles })), ...on(WS_REVIEWS_ENDPOINTS['API-294'], () => detail) });
    const { router } = await openApp('/reviews?tab=cycles', worker);
    expect(screen.getByRole('button', { name: REVIEWS.cycles.create }).getAttribute('data-tour')).toBe('reviews.primary');
    const table = screen.getByRole('table', { name: REVIEWS.cycles.caption });
    const card = screen.getByRole('region', { name: REVIEWS.cycles.heading });
    expect(card.getAttribute('data-component')).toBe('card'); // a table with a title is a card, as the calibration list is
    expect(within(card).getByRole('heading', { level: 2, name: REVIEWS.cycles.heading })).toBeTruthy();
    expect(card.contains(table)).toBe(true);
    expect(card.closest('[data-tour="reviews.list"]')).toBeTruthy();
    expect(screen.getByRole('group', { name: REVIEWS.cycles.tiles.label(cycles[0]?.name ?? '') })).toBeTruthy(); // the figures say which cycle they are of
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(expectOneLineRows(table)).toHaveLength(2);
    expect(within(table).getByText('5 of 8')).toBeTruthy();
    expect([...document.querySelectorAll('[data-component="kpi-strip-item"]')]).toHaveLength(4);
    // each row, and each figure, is a real link to the cycle's drawer at its own address
    expect(within(table).getByRole('link', { name: 'Half year 2' }).getAttribute('href')).toBe(`/reviews?tab=cycles&detail=${fakeId(2)}`);
    expect(screen.getAllByRole('link', { name: new RegExp(REVIEWS.cycles.tiles.open) })[0]?.getAttribute('href')).toBe(`/reviews?tab=cycles&detail=${fakeId(2)}`);
    await act(() => router.navigate({ href: `/reviews?tab=cycles&detail=${fakeId(2)}` }));
    const drawer = await screen.findByRole('dialog', { name: 'Half year 2' });
    expect(await within(drawer).findByText('Report A2')).toBeTruthy();
    // the people table in the drawer: the manager is a column of its own, not a second line under the name
    const people = within(drawer).getByRole('table', { name: REVIEWS.cycles.drawer.peopleCaption });
    expect(within(people).getAllByRole('columnheader').map((head) => head.textContent)).toEqual([
      REVIEWS.cycles.drawer.columns.person,
      REVIEWS.cycles.drawer.columns.manager,
      REVIEWS.cycles.drawer.columns.self,
      REVIEWS.cycles.drawer.columns.assessment,
    ]);
    expect(expectOneLineRows(people)).toHaveLength(2);
    expect(within(within(people).getAllByRole('row')[1] as HTMLElement).getByText('Manager A')).toBeTruthy();
    expect(within(within(people).getAllByRole('row')[2] as HTMLElement).getByText(REVIEWS.cycles.drawer.noManager)).toBeTruthy();
    expect(within(drawer).getByRole('button', { name: REVIEWS.cycles.advance.self_review.action })).toBeTruthy();
    expect(within(drawer).getByText(REVIEWS.cycles.extend.title)).toBeTruthy();
    expect(reads(worker, 'GET /api/v1/reviews/cycles?')).toBe(0);
    expect(worker.calls.filter((c) => c === 'GET /api/v1/reviews/cycles')).toHaveLength(1); // opening the drawer did not read the list again
    await act(() => fireEvent.click(within(drawer).getAllByRole('button', { name: REVIEWS.cycles.drawer.close }).at(-1) as HTMLElement));
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('detail'));
    expect(worker.calls.filter((c) => c === 'GET /api/v1/reviews/cycles')).toHaveLength(1);
  });

  it('offers the due date of the stage the cycle is in, also after the cycle is moved on from the same drawer', async () => {
    let state: WsReviewCycleSummary['state'] = 'self_review';
    const person = (n: number, name: string, selfSubmitted: boolean) => ({ id: fakeId(n), subject: wsPerson(n - 190, name), manager: null, selfSubmitted, managerSubmitted: false, selfDueOn: '2026-12-20', managerDueOn: '2027-01-10', selfExtended: false, managerExtended: false });
    const bodies: { kind: string; dueOn: string; reviewIds: string[] }[] = [];
    const worker = signedIn(ADMIN, {
      ...on(WS_REVIEWS_ENDPOINTS['API-287'], () => ({ items: [summary(2, state)] })),
      ...on(WS_REVIEWS_ENDPOINTS['API-294'], (): WsReviewCycleDetail => ({
        cycle: { ...brief(2, state), questions: [...QUESTIONS], gradeScale: [...SCALE] },
        counts: COUNTS,
        people: [person(201, 'Report A1', true), person(202, 'Report A2', false)],
      })),
      ...on(WS_REVIEWS_ENDPOINTS['API-289'], () => {
        state = 'manager_review';
        return { id: fakeId(2), state: 'manager_review' as const, published: 0 };
      }),
      ...on(WS_REVIEWS_ENDPOINTS['API-291'], ({ body }) => {
        bodies.push(body);
        return { updated: body.reviewIds.length };
      }),
    });
    await openApp(`/reviews?tab=cycles&detail=${fakeId(2)}`, worker);
    const drawer = await screen.findByRole('dialog', { name: 'Half year 2' });
    await within(drawer).findByText('Report A2');
    expect(within(drawer).getByRole('radio', { name: REVIEWS.cycles.extend.self })).toBeTruthy(); // self review is open: both due dates can be extended
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: REVIEWS.cycles.advance.self_review.action })));
    const confirm = await screen.findByRole('alertdialog');
    await act(() => fireEvent.click(within(confirm).getByRole('button', { name: REVIEWS.cycles.advance.self_review.action })));
    await waitFor(() => expect(within(screen.getByRole('dialog', { name: 'Half year 2' })).queryByRole('radio', { name: REVIEWS.cycles.extend.self })).toBeNull());
    // the self review's date can no longer be extended: the form offers the manager's, and sends that
    const after = screen.getByRole('dialog', { name: 'Half year 2' });
    await act(() => fireEvent.click(within(after).getByRole('checkbox', { name: /Report A1/ })));
    await act(() => fireEvent.change(within(after).getByLabelText(REVIEWS.cycles.extend.date), { target: { value: '2027-01-20' } }));
    await act(() => fireEvent.click(within(after).getByRole('button', { name: REVIEWS.cycles.extend.submit })));
    expect((await screen.findAllByText(REVIEWS.cycles.extend.done(1))).length).toBeGreaterThan(0);
    expect(bodies).toEqual([{ kind: 'manager', dueOn: '2027-01-20', reviewIds: [fakeId(201)] }]);
  });

  it('opens one drawer only when an address asks for two: the new cycle, never stacked over a cycle', async () => {
    const worker = signedIn(ADMIN, {
      ...on(WS_REVIEWS_ENDPOINTS['API-287'], () => ({ items: [summary(2, 'self_review')] })),
      ...on(WS_REVIEWS_ENDPOINTS['API-295'], () => ({ departments: [], everyone: 7 })),
    });
    await openApp(`/reviews?tab=cycles&detail=${fakeId(2)}&new=1`, worker);
    await screen.findByRole('dialog', { name: REVIEWS.cycles.new.title });
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('never takes time away: a date earlier than a chosen person already has is refused beside the field, and nothing is sent', async () => {
    const bodies: unknown[] = [];
    const worker = signedIn(ADMIN, {
      ...on(WS_REVIEWS_ENDPOINTS['API-287'], () => ({ items: [summary(2, 'self_review')] })),
      ...on(WS_REVIEWS_ENDPOINTS['API-294'], (): WsReviewCycleDetail => ({
        cycle: { ...brief(2, 'self_review', { selfDueOn: '2099-01-10', managerDueOn: '2099-03-10' }), questions: [...QUESTIONS], gradeScale: [...SCALE] },
        counts: COUNTS,
        people: [
          { id: fakeId(202), subject: wsPerson(12, 'Report A2'), manager: null, selfSubmitted: false, managerSubmitted: false, selfDueOn: '2099-02-01', managerDueOn: '2099-03-10', selfExtended: true, managerExtended: false },
        ],
      })),
      ...on(WS_REVIEWS_ENDPOINTS['API-291'], ({ body }) => {
        bodies.push(body);
        return { updated: body.reviewIds.length };
      }),
    });
    await openApp(`/reviews?tab=cycles&detail=${fakeId(2)}`, worker);
    const drawer = await screen.findByRole('dialog', { name: 'Half year 2' });
    await act(() => fireEvent.click(within(drawer).getByRole('checkbox', { name: /Report A2/ })));
    await act(() => fireEvent.change(within(drawer).getByLabelText(REVIEWS.cycles.extend.date), { target: { value: '2099-01-20' } }));
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: REVIEWS.cycles.extend.submit })));
    expect(within(drawer).getByText(REVIEWS.cycles.extend.dateRequired)).toBeTruthy();
    expect(bodies).toHaveLength(0);
    await act(() => fireEvent.change(within(drawer).getByLabelText(REVIEWS.cycles.extend.date), { target: { value: '2099-02-02' } }));
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: REVIEWS.cycles.extend.submit })));
    await waitFor(() => expect(bodies).toEqual([{ kind: 'self', dueOn: '2099-02-02', reviewIds: [fakeId(202)] }]));
  });

  it('says there are no cycles in one line, and keeps the header button', async () => {
    await openApp('/reviews?tab=cycles', signedIn(ADMIN, on(WS_REVIEWS_ENDPOINTS['API-287'], () => ({ items: [] }))));
    expect(screen.getByText(REVIEWS.cycles.empty.title)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: REVIEWS.cycles.create })).toHaveLength(1);
  });

  it('makes a cycle from the drawer: defaults filled in, the name checked, a toast on success and the list read again', async () => {
    const items: WsReviewCycleSummary[] = [];
    const bodies: unknown[] = [];
    const worker = signedIn(ADMIN, {
      ...on(WS_REVIEWS_ENDPOINTS['API-287'], () => ({ items })),
      ...on(WS_REVIEWS_ENDPOINTS['API-295'], () => ({ departments: [{ id: fakeId(40), name: 'Department A', people: 3 }], everyone: 7 })),
      ...on(WS_REVIEWS_ENDPOINTS['API-288'], ({ body }) => {
        bodies.push(body);
        items.push(summary(9, 'draft', { ...COUNTS, total: 7, selfSubmitted: 0, managerSubmitted: 0 }));
        return { id: fakeId(9), at: '2026-12-09T05:30:00.000Z' };
      }),
    });
    const { router } = await openApp('/reviews?tab=cycles&new=1', worker);
    const drawer = await screen.findByRole('dialog', { name: REVIEWS.cycles.new.title });
    // everything but the name starts filled in: the half-year and due dates of today, and everyone active
    expect((within(drawer).getByLabelText(REVIEWS.cycles.new.fields.name) as HTMLInputElement).value).toMatch(/half \d{4} review$/);
    expect((within(drawer).getByLabelText(REVIEWS.cycles.new.fields.from) as HTMLInputElement).value).toMatch(/^\d{4}-(01-01|07-01)$/);
    expect(await within(drawer).findByText(REVIEWS.cycles.new.fields.everyone(7))).toBeTruthy();

    // the name is checked beside its field and nothing is sent
    const name = within(drawer).getByLabelText(REVIEWS.cycles.new.fields.name);
    await act(() => fireEvent.change(name, { target: { value: '' } }));
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: REVIEWS.cycles.new.submit })));
    expect(within(drawer).getByText(REVIEWS.cycles.new.errors.name)).toBeTruthy();
    expect(bodies).toHaveLength(0);

    await act(() => fireEvent.change(name, { target: { value: 'Second half review' } }));
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: REVIEWS.cycles.new.submit })));
    expect(await screen.findByText(REVIEWS.cycles.new.created('Second half review'))).toBeTruthy();
    expect(bodies[0]).toMatchObject({ name: 'Second half review', scope: 'everyone', departmentIds: [] });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: REVIEWS.cycles.new.title })).toBeNull());
    expect(router.state.location.search).not.toHaveProperty('new');
    expect(within(await screen.findByRole('table', { name: REVIEWS.cycles.caption })).getAllByRole('row')).toHaveLength(2);
    expect(worker.requests.find((r) => r.url.endsWith('/reviews/cycles') && r.init.method === 'POST')?.init.headers).toBeDefined();
  });

  it('keeps what was typed and says why when the API refuses the cycle', async () => {
    const worker = signedIn(ADMIN, {
      ...on(WS_REVIEWS_ENDPOINTS['API-287'], () => ({ items: [] })),
      ...on(WS_REVIEWS_ENDPOINTS['API-295'], () => ({ departments: [], everyone: 0 })),
      ...on(WS_REVIEWS_ENDPOINTS['API-288'], () => apiError('VALIDATION_FAILED', 400, { fields: ['scope'] })),
    });
    await openApp('/reviews?tab=cycles&new=1', worker);
    const drawer = await screen.findByRole('dialog', { name: REVIEWS.cycles.new.title });
    await act(() => fireEvent.change(within(drawer).getByLabelText(REVIEWS.cycles.new.fields.name), { target: { value: 'Kept' } }));
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: REVIEWS.cycles.new.submit })));
    expect(await within(drawer).findByText(REVIEWS.cycles.new.errors.people)).toBeTruthy();
    expect((within(drawer).getByLabelText(REVIEWS.cycles.new.fields.name) as HTMLInputElement).value).toBe('Kept');
  });

  it('is view-only for an admin viewing as someone: the write buttons are disabled with their reason', async () => {
    const viewing: Partial<Session> = { ...ADMIN, viewingAs: { displayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z', expiresAt: '2099-12-09T05:30:00.000Z' } };
    await openApp('/reviews?tab=cycles', signedIn(viewing, on(WS_REVIEWS_ENDPOINTS['API-287'], () => ({ items: [summary(2, 'self_review')] }))));
    const create = screen.getByRole('button', { name: REVIEWS.cycles.create });
    expect(create.getAttribute('aria-disabled')).toBe('true');
  });
});

describe('Calibration', () => {
  const calibration = (over: Partial<WsReviewCalibration> = {}): WsReviewCalibration => ({
    cycle: { ...brief(2, 'calibration'), questions: [...QUESTIONS], gradeScale: [...SCALE] },
    canCalibrate: true,
    rows: [
      { id: fakeId(201), subject: wsPerson(11, 'Report A1'), manager: { id: fakeId(5), displayName: 'Manager A' }, selfSubmitted: true, managerSubmitted: true, proposedGrade: 'exceeds', finalGrade: null, proposedPotential: 'high', finalPotential: null, promotionRecommended: true, hasNote: false, own: false },
      { id: fakeId(202), subject: wsPerson(12, 'Report A2'), manager: null, selfSubmitted: true, managerSubmitted: true, proposedGrade: 'meets', finalGrade: 'meets', proposedPotential: 'medium', finalPotential: 'medium', promotionRecommended: false, hasNote: true, own: false },
      { id: fakeId(203), subject: wsPerson(13, 'HR Admin A'), manager: null, selfSubmitted: false, managerSubmitted: false, proposedGrade: null, finalGrade: null, proposedPotential: null, finalPotential: null, promotionRecommended: false, hasNote: false, own: true },
    ],
    distribution: SCALE.map((g) => ({
      key: g.key,
      label: g.label,
      band: g.band,
      expectedShare: g.expectedShare,
      proposed: g.key === 'exceeds' || g.key === 'meets' ? 1 : 0,
      final: g.key === 'meets' ? 1 : 0,
      current: g.key === 'exceeds' || g.key === 'meets' ? 1 : 0,
      expected: Math.round((2 * g.expectedShare) / 100),
    })),
    rated: 2,
    grid: (['high', 'medium', 'low'] as const).flatMap((band) =>
      (['high', 'medium', 'low'] as const).map((potential) => ({
        band,
        potential,
        people: band === 'high' && potential === 'high' ? [{ id: fakeId(201), displayName: 'Report A1' }] : band === 'medium' && potential === 'medium' ? [{ id: fakeId(202), displayName: 'Report A2' }] : [],
      })),
    ),
    unplaced: 1,
    withoutFinal: 2,
    ...over,
  });
  const answers = (table: () => WsReviewCalibration) => ({
    ...on(WS_REVIEWS_ENDPOINTS['API-287'], () => ({ items: [summary(2, 'calibration'), summary(1, 'closed')] })),
    ...on(WS_REVIEWS_ENDPOINTS['API-290'], () => table()),
  });

  it('shows the grade distribution, the nine cells of the grid with how many are in each, and every review', async () => {
    const worker = signedIn(ADMIN, answers(() => calibration()));
    await openApp('/reviews?tab=calibration', worker);
    expect((await screen.findByRole('button', { name: REVIEWS.calibration.publish })).getAttribute('data-tour')).toBe('reviews.primary');
    // the figures only read: one group of tiles, none of them a choice
    expect(screen.getByRole('group', { name: REVIEWS.calibration.tiles.label })).toBeTruthy();
    expect(screen.getByRole('region', { name: REVIEWS.calibration.distribution.heading })).toBeTruthy();
    // the grid: nine cells, each a button named for its cell, how many are in it and their share; no avatars and no names in the cells
    const grid = screen.getByRole('group', { name: REVIEWS.calibration.grid.caption });
    expect(within(grid).getAllByRole('button')).toHaveLength(9);
    const top = within(grid).getByRole('button', { name: REVIEWS.calibration.grid.cellLabel(REVIEWS.calibration.grid.names.high.high, 1, 50) });
    expect(within(grid).getByRole('button', { name: REVIEWS.calibration.grid.cellLabel(REVIEWS.calibration.grid.names.high.low, 0, 0) })).toBeTruthy();
    expect(grid.textContent).not.toContain('Report A1');
    // a cell shows its count and its name, never the share beside the count; the button's name starts with its visible text (WCAG 2.5.3)
    for (const cell of within(grid).getAllByRole('button')) {
      expect(cell.textContent).not.toContain('%');
      expect(cell.getAttribute('aria-label')?.startsWith((cell.textContent ?? '').trim())).toBe(true);
    }
    // the list's filter is a FilterSelect in the card's header, not a row of segments (segments only switch how the same data is shown)
    expect(screen.queryByRole('radio', { name: REVIEWS.calibration.table.filter.todo })).toBeNull();
    expect(within(screen.getByRole('region', { name: REVIEWS.calibration.table.heading })).getByRole('button', { name: new RegExp(REVIEWS.team.show) })).toBeTruthy();
    // the legend says what the colours mean, in words
    for (const zone of Object.values(REVIEWS.calibration.grid.zones)) expect(screen.getByText(zone)).toBeTruthy();
    // a cell opens its people in a side panel with an address, and each person's calibration is one link away
    await act(() => fireEvent.click(top));
    const panel = await screen.findByRole('dialog', { name: REVIEWS.calibration.grid.panelTitle(REVIEWS.calibration.grid.names.high.high, 1) });
    expect(within(panel).getByRole('link', { name: REVIEWS.calibration.grid.calibrate('Report A1') }).getAttribute('href')).toContain(`person=${fakeId(201)}`);
    await act(() => fireEvent.click(within(panel).getAllByRole('button', { name: REVIEWS.calibration.grid.close })[0] as HTMLElement));
    const table = screen.getByRole('table', { name: REVIEWS.calibration.caption });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2); // the people the tiles count: the admin's own review is held back from the table and from the figures
    expectOneLineRows(table);
    expect(within(table).queryByText(REVIEWS.calibration.table.held)).toBeNull();
    expect(screen.getByText(REVIEWS.calibration.table.page.range(1, 2, 2))).toBeTruthy();
    expect(screen.getByRole('group', { name: REVIEWS.calibration.tiles.inCycle }).textContent).toContain('2'); // two in the cycle, two listed
  });

  it('opens a person in a drawer at an address, and saves a final grade with a note', async () => {
    const bodies: unknown[] = [];
    const detail: WsReviewDetail = reviewDetail({ viewer: { self: false, manager: false, recordedManager: false, admin: true }, proposedGrade: 'exceeds', proposedPotential: 'high', cycleState: 'calibration' });
    const worker = signedIn(ADMIN, {
      ...answers(() => calibration()),
      ...on(WS_REVIEWS_ENDPOINTS['API-282'], () => detail),
      ...on(WS_REVIEWS_ENDPOINTS['API-285'], ({ body }) => {
        bodies.push(body);
        return { id: fakeId(201), at: '2026-12-09T05:30:00.000Z' };
      }),
    });
    const { router } = await openApp(`/reviews?tab=calibration&person=${fakeId(201)}`, worker);
    const drawer = await screen.findByRole('dialog', { name: REVIEWS.calibration.drawer.title('Report A1') });
    // prefilled from the proposal
    await waitFor(() => expect((within(drawer).getByRole('radio', { name: /Exceeds expectations/ }) as HTMLInputElement).checked).toBe(true));
    await act(() => fireEvent.click(within(drawer).getByRole('radio', { name: /Outstanding/ })));
    await act(() => fireEvent.change(within(drawer).getByLabelText(REVIEWS.calibration.drawer.note), { target: { value: 'Matches the whole team.' } }));
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: REVIEWS.calibration.drawer.save })));
    expect((await screen.findAllByText(REVIEWS.calibration.drawer.saved)).length).toBeGreaterThan(0);
    expect(bodies[0]).toEqual({ finalGrade: 'outstanding', finalPotential: 'high', note: 'Matches the whole team.' });
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('person'));
  });

  it("starts each person from their own grade and note: opening another never carries over what was typed for the last", async () => {
    const detail = reviewDetail({ viewer: { self: false, manager: false, recordedManager: false, admin: true }, proposedGrade: 'exceeds', proposedPotential: 'high', cycleState: 'calibration' });
    const worker = signedIn(ADMIN, { ...answers(() => calibration()), ...on(WS_REVIEWS_ENDPOINTS['API-282'], () => detail) });
    const { router } = await openApp(`/reviews?tab=calibration&person=${fakeId(201)}`, worker);
    let drawer = await screen.findByRole('dialog', { name: REVIEWS.calibration.drawer.title('Report A1') });
    await act(() => fireEvent.change(within(drawer).getByLabelText(REVIEWS.calibration.drawer.note), { target: { value: 'Typed for the first person.' } }));
    await act(() => fireEvent.click(within(drawer).getByRole('radio', { name: /Outstanding/ })));
    await act(() => router.navigate({ href: `/reviews?tab=calibration&person=${fakeId(202)}` }));
    drawer = await screen.findByRole('dialog', { name: REVIEWS.calibration.drawer.title('Report A2') });
    expect((within(drawer).getByLabelText(REVIEWS.calibration.drawer.note) as HTMLTextAreaElement).value).toBe('');
    await waitFor(() => expect((within(drawer).getByRole('radio', { name: /Exceeds expectations/ }) as HTMLInputElement).checked).toBe(true));
  });

  it("will not set an admin's own grade: it says whose it is to set", async () => {
    await openApp(`/reviews?tab=calibration&person=${fakeId(203)}`, signedIn(ADMIN, answers(() => calibration())));
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByText(REVIEWS.calibration.drawer.own)).toBeTruthy();
    expect(within(drawer).queryByRole('button', { name: REVIEWS.calibration.drawer.save })).toBeNull();
  });

  it('says there is nothing to calibrate before a cycle has started', async () => {
    const worker = signedIn(ADMIN, { ...on(WS_REVIEWS_ENDPOINTS['API-287'], () => ({ items: [summary(3, 'draft')] })) });
    await openApp('/reviews?tab=calibration', worker);
    expect(screen.getByText(REVIEWS.calibration.empty.title)).toBeTruthy();
    expect(screen.getByRole('button', { name: REVIEWS.calibration.empty.action })).toBeTruthy();
  });
});

describe('Grade scale', () => {
  it('saves the scale, refusing shares that do not add up beside the page and keeping what was typed', async () => {
    const bodies: unknown[] = [];
    const worker = signedIn(ADMIN, {
      ...on(WS_REVIEWS_ENDPOINTS['API-292'], () => ({ gradeScale: [...SCALE] })),
      ...on(WS_REVIEWS_ENDPOINTS['API-293'], ({ body }) => {
        bodies.push(body);
        return body;
      }),
    });
    const { go } = await openApp('/reviews?tab=grades', worker);
    // a compact table, best first, each row opening its grade's drawer; the share is the last column
    const table = screen.getByRole('table', { name: REVIEWS.grades.caption });
    expect(within(table).getAllByRole('row')).toHaveLength(6);
    expectOneLineRows(table);
    expect(within(table).getAllByRole('columnheader').map((head) => head.textContent).at(-1)).toBe(REVIEWS.grades.columns.share);
    const edit = async (name: string, change: (drawer: HTMLElement) => void): Promise<void> => {
      // the row's link is the grade's address
      const row = screen.getByRole('link', { name: new RegExp(`^${name}`) });
      expect(row.getAttribute('href')).toContain('tab=grades&grade=');
      await go(row.getAttribute('href') as string);
      const drawer = await screen.findByRole('dialog', { name });
      change(drawer);
      await act(() => fireEvent.click(within(drawer).getByRole('button', { name: REVIEWS.grades.done })));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    };
    const share = (drawer: HTMLElement, value: string): void => {
      const field = within(drawer).getByRole('textbox', { name: REVIEWS.grades.fields.share });
      fireEvent.change(field, { target: { value } });
      fireEvent.blur(field);
    };
    await edit('Outstanding', (drawer) => share(drawer, '30'));
    await press(REVIEWS.grades.save);
    expect(await screen.findByText(REVIEWS.grades.errors.shares)).toBeTruthy();
    expect(bodies).toHaveLength(0);

    await edit('Outstanding', (drawer) => {
      fireEvent.change(within(drawer).getByLabelText(REVIEWS.grades.fields.label), { target: { value: 'Exceptional' } });
      share(drawer, '10');
    });
    await press(REVIEWS.grades.save);
    expect(await screen.findByText(REVIEWS.grades.saved)).toBeTruthy();
    expect((bodies[0] as { gradeScale: { key: string; label: string }[] }).gradeScale[0]).toMatchObject({ key: 'outstanding', label: 'Exceptional', expectedShare: 10 });
  });

  it('is not offered to anyone but admins', async () => {
    await openApp('/reviews?tab=grades', signedIn({}, on(WS_REVIEWS_ENDPOINTS['API-280'], () => ({ items: [] }))));
    expect(screen.queryByRole('table', { name: REVIEWS.grades.caption })).toBeNull(); // the URL falls back to my reviews
    expect(screen.getByText(REVIEWS.mine.empty.title)).toBeTruthy();
  });
});

function reviewDetail(over: {
  viewer?: WsReviewDetail['viewer'];
  cycleState?: WsReviewDetail['cycle']['state'];
  can?: Partial<WsReviewDetail['can']>;
  proposedGrade?: string | null;
  proposedPotential?: 'low' | 'medium' | 'high' | null;
  finalGrade?: string | null;
  publishedAt?: string | null;
  assessment?: WsReviewDetail['assessment'];
  promotion?: WsReviewDetail['promotion'];
  self?: WsReviewDetail['self'];
} = {}): WsReviewDetail {
  return {
    id: fakeId(201),
    cycle: { ...brief(2, over.cycleState ?? 'self_review'), questions: [...QUESTIONS], gradeScale: [...SCALE] },
    subject: wsPerson(11, 'Report A1', { designation: 'Engineer' }),
    manager: wsPerson(5, 'Manager A'),
    viewer: over.viewer ?? { self: true, manager: false, recordedManager: false, admin: false },
    can: { writeSelf: false, writeManager: false, calibrate: false, acknowledge: false, ...over.can },
    selfDueOn: '2026-12-20',
    managerDueOn: '2027-01-10',
    self: over.self ?? null,
    assessment: over.assessment ?? null,
    proposedGrade: over.proposedGrade ?? null,
    proposedPotential: over.proposedPotential ?? null,
    finalGrade: over.finalGrade ?? null,
    finalPotential: null,
    promotion: over.promotion ?? null,
    calibrationNote: null,
    publishedAt: over.publishedAt ?? null,
    acknowledgedAt: null,
    acknowledgementNote: null,
    context: {
      goals: { objectives: [{ id: fakeId(300), title: 'Raise onboarding completion', status: 'at_risk', progress: 70, weight: 60, keyResultCount: 2 }], averageProgress: 70 },
      targets: [{ id: fakeId(301), metricName: 'Leads a month', periodLabel: '2026-H2', unit: 'number', targetValue: 100000, actualValue: 50000, achievementPercent: 50 }],
      feedback: null,
    },
    history: [{ id: fakeId(100), cycle: brief(1, 'closed'), finalGrade: { key: 'meets', label: 'Meets expectations', tier: 'middle' } }],
  };
}

describe('One review', () => {
  it('shows the period beside the review: goals, targets, 360 and earlier grades, and the self review as read-only text for a manager', async () => {
    const detail = reviewDetail({
      viewer: { self: false, manager: true, recordedManager: true, admin: false },
      self: { answers: [{ questionId: 'achievements', rating: null, text: 'Shipped the rewrite.' }, { questionId: 'growth', rating: null, text: null }], suggestedGrade: 'exceeds', submittedAt: '2026-12-02T05:30:00.000Z' },
    });
    await openApp(`/reviews/${fakeId(201)}`, signedIn(MANAGER, on(WS_REVIEWS_ENDPOINTS['API-282'], () => detail)));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Report A1: Half year 2');
    expect(screen.getByText('Shipped the rewrite.')).toBeTruthy();
    expect(screen.getByText('Exceeds expectations')).toBeTruthy();
    const aside = screen.getByRole('complementary');
    expect(within(aside).getByText('Raise onboarding completion')).toBeTruthy();
    expect(within(aside).getByText(REVIEWS.review.context.status.at_risk)).toBeTruthy();
    expect(within(aside).getByText('Leads a month')).toBeTruthy();
    // one card, four rows: a row with nothing says so in one muted word, not a card of its own
    expect(within(aside).getByRole('heading', { level: 2, name: REVIEWS.review.context.heading })).toBeTruthy();
    expect(within(within(aside).getByRole('region', { name: REVIEWS.review.context.feedback.heading })).getByText(REVIEWS.review.context.noneYet)).toBeTruthy();
    expect(within(aside).getByText('Meets expectations')).toBeTruthy();
  });

  it('keeps the period card one row high and scrolling inside, and shows no weight on goals that have none', async () => {
    const detail = reviewDetail({ viewer: { self: false, manager: true, recordedManager: true, admin: false } });
    detail.context.goals.objectives = [
      { id: fakeId(300), title: 'Raise onboarding completion', status: 'at_risk', progress: 70, weight: 0, keyResultCount: 2 },
      { id: fakeId(302), title: 'Cut support backlog', status: 'on_track', progress: 90, weight: 0, keyResultCount: 1 },
    ];
    await openApp(`/reviews/${fakeId(201)}`, signedIn(MANAGER, on(WS_REVIEWS_ENDPOINTS['API-282'], () => detail)));
    const aside = screen.getByRole('complementary');
    const card = within(aside).getByRole('heading', { level: 2, name: REVIEWS.review.context.heading }).closest('[data-component="card"]');
    expect(card?.hasAttribute('data-fixed')).toBe(true); // a fixed card: its body is the kit's ScrollArea, so a long list never grows the page
    expect(card?.querySelector('[data-component="scroll-area"]')).not.toBeNull();
    // no weight was set, so no goal says "0% of goals"
    expect(aside.textContent).not.toContain(REVIEWS.review.context.goals.weight(0));
    expect(aside.textContent).toContain(REVIEWS.review.context.goals.keyResults(2));
  });

  it('says what a part of the review is at the stage the cycle is in: not open before it, closed after it', async () => {
    const open = async (state: 'draft' | 'self_review' | 'manager_review' | 'calibration' | 'published'): Promise<string> => {
      const detail = reviewDetail({ cycleState: state, viewer: { self: true, manager: false, recordedManager: false, admin: false } });
      await openApp(`/reviews/${fakeId(201)}`, signedIn({}, on(WS_REVIEWS_ENDPOINTS['API-282'], () => detail)));
      const text = screen.getByRole('main').textContent ?? '';
      cleanup();
      return text;
    };
    expect(await open('draft')).toContain(REVIEWS.review.notOpen.self);
    // in calibration the self review is over: it is not "not open yet"
    const later = await open('calibration');
    expect(later).not.toContain(REVIEWS.review.notOpen.self);
    expect(later).toContain(REVIEWS.review.self.notSentClosed);
  });

  it('says what each written part is at every stage of the cycle, to the person and to their manager: never "not open yet" once it has been', async () => {
    const STAGES = ['draft', 'self_review', 'manager_review', 'calibration', 'published', 'closed'] as const;
    const R = REVIEWS.review;
    const read = async (state: (typeof STAGES)[number], viewer: WsReviewDetail['viewer'], own: Parameters<typeof reviewDetail>[0] = {}): Promise<string> => {
      const detail = reviewDetail({ cycleState: state, viewer, ...own });
      await openApp(`/reviews/${fakeId(201)}`, signedIn(viewer.self ? {} : MANAGER, on(WS_REVIEWS_ENDPOINTS['API-282'], () => detail)));
      const text = screen.getByRole('main').textContent ?? '';
      cleanup();
      return text;
    };
    for (const state of STAGES) {
      const index = STAGES.indexOf(state);
      // the person, with no self review: "not open yet" only before its stage; "no self review was sent" only after it
      const person = await read(state, { self: true, manager: false, recordedManager: false, admin: false });
      expect(person.includes(R.notOpen.self), `self note at ${state}`).toBe(index < 1);
      expect(person.includes(R.self.notSentClosed), `self closed at ${state}`).toBe(index > 1);
      // the recorded manager, with no assessment: "opens when the cycle moves to manager review" only before that stage
      const manager = await read(state, { self: false, manager: true, recordedManager: true, admin: false });
      expect(manager.includes(R.notOpen.manager), `manager note at ${state}`).toBe(index < 2);
      expect(manager.includes(R.manager.notWrittenClosed), `manager closed at ${state}`).toBe(index > 2);
    }
    // a draft nobody can send any more says so, not "until you send it"
    const draft = { answers: [], suggestedGrade: null, submittedAt: null };
    expect(await read('calibration', { self: true, manager: false, recordedManager: false, admin: false }, { self: draft })).toContain(R.self.draftClosed);
    expect(await read('self_review', { self: true, manager: false, recordedManager: false, admin: false }, { self: draft })).toContain(R.self.draftNote);
    const note = { comments: 'Steady.', submittedAt: null };
    expect(await read('published', { self: false, manager: true, recordedManager: true, admin: false }, { assessment: note })).toContain(R.manager.draftClosed);
  }, 20_000); // it opens the app fifteen times: about 3.5 s alone, past the default 5 s when the whole suite shares the machine

  it("is 'Page not found' for a review the API says is not there", async () => {
    await openApp(`/reviews/${fakeId(999)}`, signedIn({}, on(WS_REVIEWS_ENDPOINTS['API-282'], () => apiError('NOT_FOUND', 404))));
    expect(screen.getByText(/not found/i)).toBeTruthy();
  });

  /** Presses a section's button and waits for the drawer it opens. */
  const openDrawer = async (button: string): Promise<HTMLElement> => {
    await act(() => fireEvent.click(screen.getByRole('button', { name: button })));
    return screen.findByRole('dialog');
  };

  it('lets the person write their self review in a drawer: the questions, the grade they suggest, and Send', async () => {
    const detail = reviewDetail({ can: { writeSelf: true } });
    await openApp(`/reviews/${fakeId(201)}`, signedIn({}, on(WS_REVIEWS_ENDPOINTS['API-282'], () => detail)));
    // the page holds no form: the section says what it is, and a button opens the drawer
    expect(screen.queryByLabelText(/What are you most proud/)).toBeNull();
    expect(screen.getByRole('button', { name: REVIEWS.review.self.write })).toBeTruthy();
    const drawer = await openDrawer(REVIEWS.review.self.write);
    expect(within(drawer).getByRole('heading', { name: REVIEWS.review.self.heading })).toBeTruthy();
    // one part at a time: a list of the parts, the first question, and no Send until the last part
    expect(within(screen.getByRole('navigation', { name: REVIEWS.review.steps.label })).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByLabelText(/What are you most proud/)).toBeTruthy();
    expect(screen.queryByLabelText(/Where do you want to grow/)).toBeNull();
    expect(screen.queryByRole('button', { name: REVIEWS.review.self.submit })).toBeNull();
    await next();
    expect(screen.getByLabelText(/Where do you want to grow/)).toBeTruthy();
    await next();
    expect(screen.getByRole('radio', { name: /Meets expectations/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: REVIEWS.review.self.submit })).toBeTruthy();
    expect(screen.queryByRole('button', { name: REVIEWS.review.steps.next })).toBeNull();
  });

  it('sends the self review: required answers checked first, then a draft save and the send, a toast, and the page read again', async () => {
    const bodies: { submit: boolean; answers: { questionId: string; text: string | null }[]; suggestedGrade: string | null }[] = [];
    let detail = reviewDetail({ can: { writeSelf: true } });
    const worker = signedIn({}, {
      ...on(WS_REVIEWS_ENDPOINTS['API-282'], () => detail),
      ...on(WS_REVIEWS_ENDPOINTS['API-283'], ({ body }) => {
        bodies.push(body);
        if (body.submit) detail = reviewDetail({ self: { answers: body.answers, suggestedGrade: body.suggestedGrade, submittedAt: '2026-12-09T05:30:00.000Z' } });
        return { id: fakeId(201), at: '2026-12-09T05:30:00.000Z' };
      }),
    });
    await openApp(`/reviews/${fakeId(201)}`, worker);
    await openDrawer(REVIEWS.review.self.write);
    // nothing answered: Send is on the last part, and sending names what is missing, takes the person to the first part with something to fix, and sends nothing
    await next();
    await next();
    await act(() => fireEvent.click(screen.getByRole('button', { name: REVIEWS.review.self.submit })));
    expect(await screen.findAllByText(REVIEWS.review.self.required)).not.toHaveLength(0);
    expect(await screen.findByLabelText(/What are you most proud/)).toBeTruthy();
    expect(bodies).toHaveLength(0);

    await act(() => fireEvent.change(screen.getByLabelText(/What are you most proud/), { target: { value: 'Shipped the rewrite.' } }));
    await next();
    await next();
    await act(() => fireEvent.click(screen.getByRole('radio', { name: /Exceeds expectations/ })));
    await act(() => fireEvent.click(screen.getByRole('button', { name: REVIEWS.review.self.submit })));
    expect((await screen.findAllByText(REVIEWS.review.self.saved)).length).toBeGreaterThan(0);
    const sent = bodies.at(-1);
    expect(sent).toMatchObject({ submit: true, suggestedGrade: 'exceeds' });
    expect(sent?.answers.find((a) => a.questionId === 'achievements')?.text).toBe('Shipped the rewrite.');
    // the page was read again: the form is gone and the answer is read-only text
    await waitFor(() => expect(screen.queryByRole('button', { name: REVIEWS.review.self.submit })).toBeNull());
    expect(screen.getByText('Shipped the rewrite.')).toBeTruthy();
  });

  it("lets the recorded manager write the assessment: a grade, a potential, and a note when they recommend a promotion", async () => {
    const bodies: { submit: boolean; proposedGrade: string | null; proposedPotential: string | null; promotionRecommended: boolean; promotionNote: string }[] = [];
    const detail = reviewDetail({
      viewer: { self: false, manager: true, recordedManager: true, admin: false },
      cycleState: 'manager_review',
      can: { writeManager: true },
      self: { answers: [{ questionId: 'achievements', rating: null, text: 'Shipped the rewrite.' }], suggestedGrade: 'exceeds', submittedAt: '2026-12-02T05:30:00.000Z' },
    });
    const worker = signedIn(MANAGER, {
      ...on(WS_REVIEWS_ENDPOINTS['API-282'], () => detail),
      ...on(WS_REVIEWS_ENDPOINTS['API-284'], ({ body }) => {
        bodies.push(body);
        return { id: fakeId(201), at: '2026-12-09T05:30:00.000Z' };
      }),
    });
    await openApp(`/reviews/${fakeId(201)}`, worker);
    expect(screen.getByText('Shipped the rewrite.')).toBeTruthy(); // the person's self review, on the page
    await openDrawer(REVIEWS.review.manager.write);
    await act(() => fireEvent.change(screen.getByLabelText(REVIEWS.review.manager.comments, { exact: false }), { target: { value: 'Steady work.' } }));
    await next();
    await act(() => fireEvent.click(screen.getByRole('radio', { name: /Meets expectations/ })));
    await next();
    await act(() => fireEvent.click(screen.getByRole('radio', { name: REVIEWS.potentialShort.high })));
    await next();
    await act(() => fireEvent.click(screen.getByRole('checkbox', { name: new RegExp(REVIEWS.review.manager.promotion) })));
    await act(() => fireEvent.click(screen.getByRole('button', { name: REVIEWS.review.manager.submit })));
    expect((await screen.findAllByText(REVIEWS.review.manager.promotionNoteRequired)).length).toBeGreaterThan(0);
    expect(bodies).toHaveLength(0);
    await act(() => fireEvent.change(screen.getByLabelText(REVIEWS.review.manager.promotionNote, { exact: false }), { target: { value: 'Ready.' } }));
    await act(() => fireEvent.click(screen.getByRole('button', { name: REVIEWS.review.manager.submit })));
    expect((await screen.findAllByText(REVIEWS.review.manager.saved)).length).toBeGreaterThan(0);
    expect(bodies.at(-1)).toEqual({ comments: 'Steady work.', proposedGrade: 'meets', proposedPotential: 'high', promotionRecommended: true, promotionNote: 'Ready.', submit: true });
  });

  it('shows a saved draft as read-only text on the page, with "Edit" as the way back into the drawer, filled with what was saved', async () => {
    const detail = reviewDetail({
      can: { writeSelf: true },
      self: { answers: [{ questionId: 'achievements', rating: null, text: 'Half-finished thought.' }], suggestedGrade: null, submittedAt: null },
    });
    await openApp(`/reviews/${fakeId(201)}`, signedIn({}, on(WS_REVIEWS_ENDPOINTS['API-282'], () => detail)));
    expect(screen.getByText('Half-finished thought.')).toBeTruthy();
    expect(screen.getByText(REVIEWS.review.self.draftNote)).toBeTruthy();
    expect(screen.queryByRole('button', { name: REVIEWS.review.self.write })).toBeNull();
    const drawer = await openDrawer(REVIEWS.review.self.edit);
    expect((within(drawer).getByLabelText(/What are you most proud/) as HTMLTextAreaElement).value).toBe('Half-finished thought.');
  });

  it("offers no way into a form to someone who cannot write it: a manager reading the person's self review, the person reading the assessment", async () => {
    const detail = reviewDetail({
      viewer: { self: false, manager: true, recordedManager: false, admin: false },
      self: { answers: [{ questionId: 'achievements', rating: null, text: 'Shipped the rewrite.' }], suggestedGrade: 'exceeds', submittedAt: '2026-12-02T05:30:00.000Z' },
    });
    await openApp(`/reviews/${fakeId(201)}`, signedIn(MANAGER, on(WS_REVIEWS_ENDPOINTS['API-282'], () => detail)));
    expect(screen.queryByRole('button', { name: new RegExp(`${REVIEWS.review.self.write}|${REVIEWS.review.self.edit}|${REVIEWS.review.manager.write}|${REVIEWS.review.manager.edit}`) })).toBeNull();
  });

  it("names the person once, in the title: the summary row has no Person column, for the person and for their manager", async () => {
    for (const viewer of [{ self: true, manager: false, recordedManager: false, admin: false }, { self: false, manager: true, recordedManager: true, admin: false }]) {
      const detail = reviewDetail({ viewer });
      await openApp(`/reviews/${fakeId(201)}`, signedIn(viewer.self ? {} : MANAGER, on(WS_REVIEWS_ENDPOINTS['API-282'], () => detail)));
      const summary = await screen.findByRole('group', { name: REVIEWS.review.summary.heading });
      expect(within(summary).queryByText('Person')).toBeNull();
      expect(within(summary).queryByText('Report A1')).toBeNull();
      cleanup();
    }
  });

  it('says the promotion as plain text, like the other lines of the assessment, with its note under it', async () => {
    const detail = reviewDetail({
      viewer: { self: false, manager: true, recordedManager: true, admin: false },
      cycleState: 'calibration',
      assessment: { comments: 'Steady work.', submittedAt: '2026-12-05T05:30:00.000Z' },
      promotion: { recommended: true, note: 'Ready for the next level.' },
    });
    await openApp(`/reviews/${fakeId(201)}`, signedIn(MANAGER, on(WS_REVIEWS_ENDPOINTS['API-282'], () => detail)));
    const term = screen.getByText(REVIEWS.review.manager.promotion, { selector: 'dt' });
    const value = term.parentElement as HTMLElement;
    expect(value.textContent).toContain(REVIEWS.review.manager.recommended);
    expect(value.textContent).toContain('Ready for the next level.');
    expect(value.querySelector('[data-component="status-chip"]')).toBeNull();
  });

  it("shows no person in the summary row (the title names them) and no final grade there (the result section has it), and the promotion line as plain text", async () => {
    const detail = reviewDetail({
      viewer: { self: false, manager: true, recordedManager: true, admin: false },
      cycleState: 'calibration',
      finalGrade: 'meets',
      assessment: { comments: 'Steady work.', submittedAt: '2026-12-05T05:30:00.000Z' },
      proposedGrade: 'meets',
      promotion: { recommended: true, note: 'Ready for more.' },
    });
    await openApp(`/reviews/${fakeId(201)}`, signedIn(MANAGER, on(WS_REVIEWS_ENDPOINTS['API-282'], () => detail)));
    const summary = screen.getByRole('group', { name: REVIEWS.review.summary.heading });
    expect(within(summary).queryByText('Report A1')).toBeNull();
    expect(within(summary).queryByText('Person')).toBeNull();
    expect(within(summary).queryByText(REVIEWS.review.result.finalGrade)).toBeNull();
    const promotion = screen.getByText(REVIEWS.review.manager.recommended);
    expect(promotion.closest('[data-component="status-chip"]')).toBeNull();
    expect(screen.getByText('Ready for more.')).toBeTruthy();
  });

  it('is read-only, with its reason, when an admin views as the person', async () => {
    const viewing: Partial<Session> = { viewingAs: { displayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z', expiresAt: '2099-12-09T05:30:00.000Z' } };
    const detail = reviewDetail({ can: { writeSelf: true } });
    await openApp(`/reviews/${fakeId(201)}`, signedIn(viewing, on(WS_REVIEWS_ENDPOINTS['API-282'], () => detail)));
    expect(screen.queryByRole('button', { name: REVIEWS.review.self.submit })).toBeNull();
    expect(screen.queryByRole('button', { name: REVIEWS.review.self.write })).toBeNull(); // no way into the form
    expect(screen.getByText(REVIEWS.review.viewOnly)).toBeTruthy();
  });

  it('shows the person their published grade and the manager’s comments, and acknowledges once with a comment', async () => {
    const bodies: unknown[] = [];
    const detail = reviewDetail({
      cycleState: 'published',
      can: { acknowledge: true },
      finalGrade: 'exceeds',
      publishedAt: '2026-12-08T05:30:00.000Z',
      assessment: { comments: 'Steady, careful work.', submittedAt: '2026-12-05T05:30:00.000Z' },
    });
    const worker = signedIn({}, {
      ...on(WS_REVIEWS_ENDPOINTS['API-282'], () => detail),
      ...on(WS_REVIEWS_ENDPOINTS['API-286'], ({ body }) => {
        bodies.push(body);
        return { id: fakeId(201), at: '2026-12-09T05:30:00.000Z' };
      }),
    });
    await openApp(`/reviews/${fakeId(201)}`, worker);
    expect(screen.getByText('Steady, careful work.')).toBeTruthy();
    expect(screen.getAllByText('Exceeds expectations').length).toBeGreaterThan(0);
    expect(screen.queryByText(REVIEWS.review.manager.promotion)).toBeNull(); // never the person's
    await act(() => fireEvent.change(screen.getByLabelText(REVIEWS.review.result.acknowledge.comment), { target: { value: 'Thank you.' } }));
    await press(REVIEWS.review.result.acknowledge.submit);
    expect(await screen.findByText(REVIEWS.review.result.acknowledge.done)).toBeTruthy();
    expect(bodies[0]).toEqual({ comment: 'Thank you.' });
  });
});

describe('One review: limits', () => {
  it('refuses an acknowledgement comment over 1,000 characters beside the field, keeping it, and sends nothing', async () => {
    const bodies: unknown[] = [];
    const detail = reviewDetail({ cycleState: 'published', can: { acknowledge: true }, finalGrade: 'exceeds', publishedAt: '2026-12-08T05:30:00.000Z' });
    const worker = signedIn({}, {
      ...on(WS_REVIEWS_ENDPOINTS['API-282'], () => detail),
      ...on(WS_REVIEWS_ENDPOINTS['API-286'], ({ body }) => {
        bodies.push(body);
        return { id: fakeId(201), at: '2026-12-09T05:30:00.000Z' };
      }),
    });
    await openApp(`/reviews/${fakeId(201)}`, worker);
    const long = 'a'.repeat(1001);
    await act(() => fireEvent.change(screen.getByLabelText(REVIEWS.review.result.acknowledge.comment), { target: { value: long } }));
    await press(REVIEWS.review.result.acknowledge.submit);
    expect(screen.getByText(REVIEWS.review.tooLong(1000))).toBeTruthy();
    expect((screen.getByLabelText(REVIEWS.review.result.acknowledge.comment) as HTMLTextAreaElement).value).toBe(long);
    expect(bodies).toHaveLength(0);
  });
});

describe('the pure parts', () => {
  it('reads the query string, keeping only what it knows', () => {
    expect(reviewsSearch({ tab: 'cycles', cycle: 'x', show: 'todo', detail: 'd', person: 'p', new: '1', junk: 'y' })).toEqual({ tab: 'cycles', cycle: 'x', show: 'todo', detail: 'd', person: 'p', new: '1' });
    expect(reviewsSearch({ tab: 'nope', show: 'all', new: '2' })).toEqual({ tab: undefined, cycle: undefined, show: undefined, detail: undefined, person: undefined, new: undefined });
    expect(reviewsHref({}, {})).toBe('/reviews');
    expect(reviewsHref({ tab: 'team' }, { cycle: 'c', show: 'todo' })).toBe('/reviews?tab=team&cycle=c&show=todo');
  });

  it('gives each person the tabs they may use', () => {
    expect(tabsFor([])).toEqual(['mine']);
    expect(tabsFor(['workspace.manager'])).toEqual(['mine', 'team']);
    expect(tabsFor(['workspace.admin'])).toEqual(['mine', 'team', 'cycles', 'calibration', 'grades']);
  });

  it('moves dates without a clock, across months and years', () => {
    expect(addDays('2026-12-09', 14)).toBe('2026-12-23');
    expect(addDays('2026-12-25', 10)).toBe('2027-01-04');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(cycleDefaults('2026-12-09')).toEqual({ name: 'Second half 2026 review', periodFrom: '2026-07-01', periodTo: '2026-12-31', selfDueOn: '2026-12-23', managerDueOn: '2027-01-06' });
    expect(cycleDefaults('2027-03-15').periodFrom).toBe('2027-01-01');
  });

  it('makes a grade key from a name, never one already taken', () => {
    expect(keyFor('Exceeds Expectations!', new Set())).toBe('exceeds_expectations');
    expect(keyFor('Meets', new Set(['meets']))).toBe('meets_2');
    expect(keyFor('1st rate', new Set())).toBe('st_rate');
    expect(keyFor('???', new Set())).toBe('grade');
  });

  it('colours a grade by its place in the scale: the top two green, the middle sky, the one above the last amber, the last red', () => {
    const scale = (n: number) => Array.from({ length: n }, (_, i) => ({ key: `g${i}`, label: `Grade ${i}`, description: '', band: 'medium' as const, expectedShare: null }));
    expect(SCALE.map((g) => tierOf(SCALE as never, g.key))).toEqual(['top', 'upper', 'middle', 'lower', 'bottom']);
    expect([0, 1, 2].map((i) => tierOf(scale(3), `g${i}`))).toEqual(['top', 'middle', 'bottom']);
    expect([0, 1].map((i) => tierOf(scale(2), `g${i}`))).toEqual(['top', 'bottom']);
    expect(tierOf(scale(5), 'missing')).toBeNull();
  });
});
