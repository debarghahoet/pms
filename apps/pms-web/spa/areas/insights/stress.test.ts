// @vitest-environment happy-dom
// Insights with more than a demo has: 500 people with 60-character names and departments, 7-digit values, and with nothing at all.
// happy-dom has no layout, so what is checked is what decides the layout: how many rows are drawn, that every card is the fixed
// kind (a row height from the layout tokens, so none grows to its content), that a long name sits in the cell that fades it, and
// that an empty state is inside the same card. The pixel check of the same screens is the browser capture (docs/design).
import { WS_INSIGHTS_ENDPOINTS, type WsInsightsOverview, type WsInsightsPerson } from '@pms/contracts/api';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { type FakeWorker, fakeId, on, signedIn, wsPerson } from '../../testing/fakeWorker.ts';
import { INSIGHTS } from './copy.ts';
import { PEOPLE_PAGE } from './components/people/PeopleTab.tsx';

beforeAll(async () => {
  await Promise.all([import('./pages.tsx'), import('./components/people/PeopleTab.tsx')]);
});
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  mountAnnouncer();
});
afterEach(() => {
  cleanup();
  unmountAnnouncer();
  document.title = '';
  vi.useRealTimers();
});

const LONG = (what: string): string => `${what} with a very long name that goes on and on`.slice(0, 60).padEnd(60, 'x');
const DEPARTMENTS = Array.from({ length: 40 }, (_, index) => ({ id: fakeId(200 + index), name: LONG(`Department ${index + 1}`) }));
const BIG = 1_234_567;

const person = (n: number): WsInsightsPerson => ({
  person: wsPerson(n, LONG(`Person ${n}`), { designation: LONG('Designation'), department: DEPARTMENTS[n % DEPARTMENTS.length] ?? null }),
  goals: BIG,
  goalsOnTrack: BIG,
  goalsAtRisk: BIG,
  goalsOffTrack: BIG,
  goalsStale: BIG,
  goalsAligned: BIG,
  goalsAwaitingApproval: BIG,
  alignedPercent: 100,
  targets: BIG,
  targetsBehind: BIG,
  targetAchievement: 999,
  oneOnOnesHeld: BIG,
  lastOneOnOneOn: '2026-12-02',
  feedbackPending: BIG,
  feedbackResponded: BIG,
  feedbackReceived: BIG,
  feedbackGiven: BIG,
  reviewStage: 'in_calibration',
});

const MANY: WsInsightsOverview = {
  people: 500,
  truncated: false,
  departments: DEPARTMENTS,
  departmentId: null,
  goals: { active: BIG, onTrack: BIG, atRisk: BIG, offTrack: BIG, stale: BIG, aligned: BIG, awaitingApproval: BIG, alignedPercent: 100, weekly: Array.from({ length: 8 }, () => BIG) },
  targets: { count: BIG, behind: BIG, averageAchievement: 999, averageElapsed: 80 },
  oneOnOnes: { held: BIG, previousHeld: 1, peopleWithNone: 500, weekly: Array.from({ length: 8 }, () => BIG) },
  feedback: { asked: BIG, responded: BIG, responseRate: 100 },
  reviews: { cycle: { id: fakeId(77), name: LONG('Cycle'), state: 'calibration' }, total: BIG, awaitingSelf: BIG, awaitingManager: BIG, inCalibration: BIG, published: BIG, acknowledged: BIG, managerDonePercent: 100 },
  items: Array.from({ length: 500 }, (_, index) => person(index + 1)),
};

const NONE: WsInsightsOverview = {
  ...MANY,
  people: 0,
  departments: [],
  goals: { active: 0, onTrack: 0, atRisk: 0, offTrack: 0, stale: 0, aligned: 0, awaitingApproval: 0, alignedPercent: null, weekly: [0, 0, 0, 0, 0, 0, 0, 0] },
  targets: { count: 0, behind: 0, averageAchievement: null, averageElapsed: null },
  oneOnOnes: { held: 0, previousHeld: 0, peopleWithNone: 0, weekly: [0, 0, 0, 0, 0, 0, 0, 0] },
  feedback: { asked: 0, responded: 0, responseRate: null },
  reviews: { cycle: null, total: 0, awaitingSelf: 0, awaitingManager: 0, inCalibration: 0, published: 0, acknowledged: 0, managerDonePercent: null },
  items: [],
};

const worker = (data: WsInsightsOverview): FakeWorker => signedIn({ capabilities: ['workspace.manager', 'workspace.admin'] as never[] }, on(WS_INSIGHTS_ENDPOINTS['API-350'], () => data));

async function open(data: WsInsightsOverview, path = '/insights'): Promise<void> {
  await openApp(path, worker(data));
  await waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());
}

/** Every card of the page is the fixed kind: it is as tall as its row, whatever it holds. */
const cards = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('main [data-component="card"]')];

describe('Insights with 500 people, long names and 7-digit values', () => {
  it('draws the overview in five fixed cards and four tiles, none of which grows with its data', async () => {
    await open(MANY);
    expect(cards()).toHaveLength(5);
    expect(cards().every((card) => card.hasAttribute('data-fixed'))).toBe(true);
    expect(document.querySelectorAll('[data-component="kpi-strip-item"]')).toHaveLength(4);
    // a 7-digit figure is written short (12.3L), so it keeps to its tile on a phone
    expect(screen.getByRole('group', { name: INSIGHTS.tiles.goals }).textContent).toContain('12.3L');
    // the attention list is six rows at most, however large the counts
    expect(within(screen.getByRole('region', { name: INSIGHTS.attention.title })).getAllByRole('listitem')).toHaveLength(6);
    // each row's link name starts with the words and the figure it shows, in the same format ("12,34,567", not 1234567), so a 7-digit count keeps WCAG 2.5.3
    const links = within(screen.getByRole('region', { name: INSIGHTS.attention.title })).getAllByRole('link');
    expect(links.some((link) => link.textContent?.endsWith(' 12,34,567'))).toBe(true);
    for (const link of links) {
      expect(link.textContent).toMatch(/ [\d,]+$/);
      // as axe reads it, with punctuation set aside (the name sets the figure after its label with a colon)
      const plain = (text: string | null | undefined): string => (text ?? '|').replace(/[^\p{L}\p{N} ]/gu, '').toLowerCase();
      expect(plain(link.getAttribute('aria-label')).startsWith(plain(link.textContent))).toBe(true);
    }
  });

  it('draws one page of the People table, never all 500, in a fixed card with the pager in its foot', async () => {
    await open(MANY, '/insights?tab=people');
    const table = screen.getByRole('table', { name: INSIGHTS.people.caption });
    expect(within(table).getAllByRole('row').slice(1)).toHaveLength(PEOPLE_PAGE);
    expect(cards()).toHaveLength(1);
    expect(cards()[0]?.hasAttribute('data-fixed')).toBe(true);
    expect(within(cards()[0] as HTMLElement).getByText(INSIGHTS.people.pager.range(1, PEOPLE_PAGE, 500))).toBeTruthy();
    // a 60-character name is one line in the cell that fades it, and the full name is in the page
    const first = within(table).getAllByRole('row')[1] as HTMLElement;
    const name = first.querySelector('[class*="name"]');
    expect(name?.textContent).toHaveLength(60);
    expect(name?.className).toMatch(/name/);
  });

  it('keeps the filter to one chip however many departments there are: the choices are in its menu, not on the page', async () => {
    await open(MANY);
    expect(screen.getAllByRole('button', { name: new RegExp(`^${INSIGHTS.filters.department}`) })).toHaveLength(1);
    expect(screen.queryByText(DEPARTMENTS[0]?.name ?? '')).toBeNull();
  });
});

describe('Insights with nothing', () => {
  it('keeps the card, and says there is nothing to measure inside it', async () => {
    await open(NONE);
    expect(cards()).toHaveLength(1);
    const card = cards()[0] as HTMLElement;
    expect(card.hasAttribute('data-fixed')).toBe(true);
    expect(within(card).getByText(INSIGHTS.empty.message(true))).toBeTruthy();
    // the four figures stay, in their boxes, with no value they have not got
    expect(document.querySelectorAll('[data-component="kpi-strip-item"]')).toHaveLength(4);
    expect(document.querySelectorAll('[data-component="kpi-strip-item"][data-tone]')).toHaveLength(0);
  });

  it('keeps the People card, and says there is no one inside it', async () => {
    await open(NONE, '/insights?tab=people');
    expect(cards()).toHaveLength(1);
    expect(within(cards()[0] as HTMLElement).getByText(INSIGHTS.people.none.addMessage)).toBeTruthy();
  });
});
