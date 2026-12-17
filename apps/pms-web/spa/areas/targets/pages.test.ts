// @vitest-environment happy-dom
// Targets through the fake Worker: My targets loaded, empty and failed, the skeleton, the team table, a target's drawer
// opened by the URL, the add-entry write with its toast and its refusal, and view-only mode. Synthetic people, by role.
import { toast } from '@pms/ui';
import {
  WS_TARGETS_ENDPOINTS,
  type WsTarget,
  type WsTargetDetail,
} from '@pms/contracts/api';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { istToday } from '../../format.ts';
import { VIEW_ONLY_REASON_ID } from '../../shared/viewAs/index.ts';
import { PAGE_STATES } from '../../shared/copy.ts';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { expectOneLineRows } from '../../testing/oneLine.ts';
import { type FakeWorker, apiError, fakeId, on, signedIn, wsPerson } from '../../testing/fakeWorker.ts';
import { TARGETS } from './copy.ts';
import { periodWords } from './model.ts';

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

const ME = wsPerson(100, 'Sample Person');
const REPORT = wsPerson(2, 'Report A1', { designation: 'Media buyer' });

const target = (n: number, more: Partial<WsTarget> = {}): WsTarget => ({
  id: fakeId(n),
  subject: ME,
  setBy: { id: fakeId(1), displayName: 'Manager A' },
  metricName: `Leads ${n}`,
  unit: 'number',
  direction: 'higher',
  aggregation: 'sum',
  cadence: 'daily',
  periodLabel: 'December 2026',
  periodFrom: '2026-12-01',
  periodTo: '2026-12-31',
  targetValue: 1_000_000,
  state: 'active',
  goal: null,
  actualValue: 400_000,
  achievementPercent: 40,
  elapsedPercent: 29,
  pace: 'ahead',
  entryCount: 3,
  lastEntryOn: '2026-12-08',
  entryDue: false,
  trend: [100_000, 200_000, 100_000],
  ...more,
});

const CAMPAIGN = target(10, { metricName: 'Qualified leads' });
const SPEND = target(11, { metricName: 'Ad spend', unit: 'currency', direction: 'lower', actualValue: 200_000_000, targetValue: 500_000_000, achievementPercent: 250, pace: 'behind', entryDue: true });

const detailOf = (t: WsTarget, more: Partial<WsTargetDetail> = {}): WsTargetDetail => ({
  target: t,
  entries: [{ id: fakeId(900), entryOn: '2026-12-08', value: 150_000, note: 'Corrected', enteredBy: { id: t.subject.id, displayName: t.subject.displayName }, updatedAt: '2026-12-08T10:00:00.000Z' }],
  changes: [{ id: fakeId(901), summary: 'Set the target', createdAt: '2026-12-01T05:00:00.000Z', actor: { id: fakeId(1), displayName: 'Manager A' } }],
  canEdit: false,
  canEnter: true,
  ...more,
});

const mine = (items: readonly WsTarget[]) => on(WS_TARGETS_ENDPOINTS['API-220'], ({ query }) => ({ items: query.scope === 'past' ? [] : [...items], truncated: false }));
const press = (name: string | RegExp) => act(() => fireEvent.click(screen.getByRole('button', { name })));
/** The page's one primary action, found by the tour's landmark, since each card has an Add entry button of its own. */
const primary = (): HTMLElement => document.querySelector<HTMLElement>('[data-tour="targets.primary"]') as HTMLElement;
const list = () => within(document.querySelector('[data-tour="targets.list"]') as HTMLElement);
const reads = (worker: FakeWorker, path: string) => worker.calls.filter((call) => call.startsWith(`GET ${path}`)).length;

async function openTargets(worker: FakeWorker, path = '/targets') {
  const app = await openApp(path, worker);
  await waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());
  return app;
}

describe('My targets: the data', () => {
  it('shows a card for each target with its figures, progress, pace and the one primary action', async () => {
    await openTargets(signedIn({}, mine([CAMPAIGN, SPEND])));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(TARGETS.title);
    expect(document.title).toBe('Targets · PMS');
    const cards = list().getAllByRole('listitem');
    expect(cards).toHaveLength(2);
    const first = within(cards[0] as HTMLElement);
    expect(first.getByRole('link', { name: 'Qualified leads' }).getAttribute('href')).toBe(`/targets?target=${CAMPAIGN.id}`);
    expect(first.getByText('400')).toBeTruthy();
    expect(first.getByText('of 1,000')).toBeTruthy();
    // one bar, whose tick is the pace; the achievement is written beside the figure
    expect(first.getAllByRole('progressbar').map((bar) => bar.getAttribute('aria-valuetext'))).toEqual([TARGETS.card.paceText(40, 29)]);
    expect(first.getByText('40%')).toBeTruthy();
    expect(first.getByText(TARGETS.pace.ahead)).toBeTruthy();
    expect(first.queryByRole('img', { name: TARGETS.entryDue })).toBeNull();
    const second = within(cards[1] as HTMLElement);
    expect(second.getByText('₹2,00,000')).toBeTruthy();
    expect(second.getByText(TARGETS.pace.behind)).toBeTruthy();
    // an entry that is due is said in the footer (the chip is the pace alone): one chip on the card, and a mark with its name
    expect(second.getByRole('img', { name: TARGETS.entryDue })).toBeTruthy();
    expect(second.queryByText(TARGETS.entryDue)).toBeNull();
    // one primary button in the page, in the header; the view switch is for managers only
    expect(screen.getAllByRole('button').filter((button) => button.getAttribute('data-variant') === 'primary')).toHaveLength(1);
    expect(screen.queryByRole('radiogroup', { name: TARGETS.views.label })).toBeNull();
    expect(document.querySelector('[data-tour="targets.primary"]')?.textContent).toBe(TARGETS.addEntry);
    expect(document.querySelector('[data-tour="targets.views"]')).not.toBeNull();
    expect(document.querySelector('[data-tour="targets.list"]')).not.toBeNull();
  });

  it('leads with the figures, each with its comparison and the way to the targets behind it', async () => {
    await openTargets(signedIn({}, mine([CAMPAIGN, SPEND])));
    const tiles = [...document.querySelectorAll<HTMLElement>('[data-component="kpi-strip-item"]')];
    expect(tiles).toHaveLength(4);
    expect(within(tiles[1] as HTMLElement).getByText('of 2')).toBeTruthy();
    // each figure is a link to the targets it counts: on track, behind and due, and the average opens them all
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: TARGETS.tiles.showOnTrack }).getAttribute('href')).toBe('/targets?pace=on_track');
    expect(main.getByRole('link', { name: TARGETS.tiles.showBehind }).getAttribute('href')).toBe('/targets?pace=behind');
    expect(main.getByRole('link', { name: TARGETS.tiles.showDue }).getAttribute('href')).toBe('/targets?pace=due');
    expect(within(screen.getByRole('main')).getByRole('link', { name: TARGETS.tiles.showAll }).getAttribute('href')).toBe('/targets');
    // the comparison: the achievement against the share of the period gone (40% and 25% achieved, 29% gone)
    expect(screen.getByRole('group', { name: TARGETS.tiles.average }).textContent).toContain(TARGETS.tiles.vsPace(29));
    // one value to a tile: "1 of 2", and no share of the same fact under it
    expect(screen.getByRole('main').textContent).not.toContain('% of targets');
    // the breakdown says what the strip already says, so it is gone
    expect(screen.queryByText('Targets by pace')).toBeNull();
  });

  it('filters by status from the URL, and says when nothing matches', async () => {
    const { go } = await openTargets(signedIn({}, mine([CAMPAIGN, SPEND])), '/targets?pace=behind');
    expect(list().getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Ad spend' })).toBeTruthy();
    await go('/targets?pace=due');
    expect(screen.getByRole('link', { name: 'Ad spend' })).toBeTruthy();
    await go('/targets');
    expect(list().getAllByRole('listitem')).toHaveLength(2);
  });

  it('reads another scope when the filter says so', async () => {
    const seen: string[] = [];
    const worker = signedIn({}, on(WS_TARGETS_ENDPOINTS['API-220'], ({ query }) => {
      seen.push(query.scope);
      return { items: query.scope === 'archived' ? [target(12, { metricName: 'Old metric', state: 'archived' })] : [], truncated: false };
    }));
    const { go } = await openTargets(worker);
    await go('/targets?scope=archived');
    expect(await screen.findByRole('link', { name: 'Old metric' })).toBeTruthy();
    expect(seen).toEqual(['current', 'past', 'archived']); // the live ones are two reads (the quarter shown may end after or begin before today)
    // an archived target takes no entries
    expect(screen.queryByRole('button', { name: TARGETS.addEntry })).toBeNull();
  });
});

describe('My targets: the toolbar and the cards\' period', () => {
  const OTHER = target(13, { metricName: 'Quarterly pipeline', periodLabel: 'Q4 2026', periodFrom: '2026-10-01', periodTo: '2026-12-31' });

  it('puts the view switch and the filters in one row, with the labels inside the controls', async () => {
    await openTargets(signedIn({ capabilities: ['workspace.manager'] }, mine([CAMPAIGN, SPEND])));
    const toolbar = within(screen.getByRole('group', { name: TARGETS.filters.label }));
    const views = within(toolbar.getByRole('radiogroup', { name: TARGETS.views.label }));
    expect(views.getAllByRole('radio').map((radio) => radio.textContent)).toEqual([TARGETS.views.mine, TARGETS.views.team]);
    expect(views.getByRole('radio', { name: TARGETS.views.mine }).getAttribute('aria-checked')).toBe('true');
    // what to show and the status, each a chip with its label inside, and the quarter as a picker: no stacked labels, no breakdown row
    expect(toolbar.getByRole('button', { name: `${TARGETS.scope.label}: ${TARGETS.scope.current}` })).toBeTruthy();
    expect(toolbar.getByRole('button', { name: `${TARGETS.filters.pace}: ${TARGETS.filters.allPaces}` })).toBeTruthy();
    expect(toolbar.getByRole('group', { name: TARGETS.period.label })).toBeTruthy();
    expect(toolbar.getByRole('button', { name: /Q4 2026/ })).toBeTruthy();
    expect(screen.queryByText('Show breakdown')).toBeNull();
    expect(document.querySelector('details')).toBeNull();
  });

  it('states the quarter once, in the picker, and a card says its own period only when it is not that quarter', async () => {
    await openTargets(signedIn({}, mine([CAMPAIGN, SPEND, OTHER])));
    const cards = list().getAllByRole('listitem').map((card) => within(card as HTMLElement));
    // the December targets are not the quarter, so they say their own; the quarter's own target does not repeat the picker
    expect(cards[0]?.getByText(periodWords(CAMPAIGN))).toBeTruthy();
    expect(cards[1]?.getByText(periodWords(SPEND))).toBeTruthy();
    expect(cards[2]?.queryByText(periodWords(OTHER))).toBeNull();
  });

  it('narrows the list to the quarter in the address, and reads nothing again for it', async () => {
    const worker = signedIn({}, mine([CAMPAIGN, SPEND, OTHER]));
    const { go } = await openTargets(worker, '/targets?period=2026-Q1');
    expect(screen.getByText(TARGETS.mine.empty.current('past', 'Q1 2026'))).toBeTruthy(); // none in that quarter, said as of a closed one: no dead "Clear filters"
    expect(screen.queryByRole('button', { name: TARGETS.noMatch.action })).toBeNull();
    const before = reads(worker, '/api/v1/targets/mine');
    await go('/targets?period=2026-Q4');
    expect(await screen.findByRole('link', { name: 'Quarterly pipeline' })).toBeTruthy();
    expect(reads(worker, '/api/v1/targets/mine')).toBe(before);
  });

  it('shows the last entry in the footer, in amber with its mark while an entry is due', async () => {
    await openTargets(signedIn({}, mine([CAMPAIGN, SPEND])));
    const cards = list().getAllByRole('listitem').map((card) => within(card as HTMLElement));
    expect(cards[0]?.getByText(TARGETS.card.lastEntry('Tue 8 Dec')).hasAttribute('data-due')).toBe(false);
    expect(cards[1]?.getByText(TARGETS.card.lastEntry('Tue 8 Dec')).hasAttribute('data-due')).toBe(true);
  });

  it('opens the team view from the switch', async () => {
    const worker = signedIn({ capabilities: ['workspace.manager'] }, { ...mine([]), ...on(WS_TARGETS_ENDPOINTS['API-221'], ({ query }) => ({ items: query.scope === 'past' ? [] : [], truncated: false, departments: [] })) });
    await openTargets(worker);
    await act(() => fireEvent.click(screen.getByRole('radio', { name: TARGETS.views.team })));
    await waitFor(() => expect(worker.calls.some((call) => call.startsWith('GET /api/v1/targets/team'))).toBe(true));
  });
});

describe('My targets: the empty state', () => {
  it('says there are none yet and who sets them, with nothing to press, to a person with no team', async () => {
    await openTargets(signedIn({}, mine([])));
    expect(screen.getByText(TARGETS.mine.empty.current('current', 'Q4 2026'))).toBeTruthy();
    expect(within(screen.getByRole('main')).queryByRole('button', { name: TARGETS.addEntry })).toBeNull();
    // the figures keep their place, as the skeleton drew them, and say there is nothing to open
    expect(document.querySelectorAll('[data-component="kpi-strip-item"]')).toHaveLength(4);
    expect(screen.queryByRole('link', { name: TARGETS.tiles.showOnTrack })).toBeNull();
    expect([...document.querySelectorAll('[data-component="kpi-strip-item"]')].filter((tile) => tile.textContent?.includes(TARGETS.tiles.noTargets('current', 'Q4 2026')))).toHaveLength(1);
  });

  it('shows the figures of no targets as a dash and bare counts: no "0%", no "of 0", no unit and no colour (ui-standards 4)', async () => {
    await openTargets(signedIn({}, mine([])));
    const average = screen.getByRole('group', { name: TARGETS.tiles.average });
    expect(average.querySelector('[class*="value"]')?.textContent).toBe(TARGETS.tiles.noFigure);
    expect(average.querySelector('[class*="unit"]')).toBeNull();
    for (const label of [TARGETS.tiles.onTrack, TARGETS.tiles.behind, TARGETS.tiles.due]) expect(screen.getByRole('group', { name: label }).querySelector('[class*="unit"]')).toBeNull();
    const tiles = [...document.querySelectorAll('[data-component="kpi-strip-item"]')];
    expect(tiles.some((tile) => (tile as HTMLElement).dataset['tone'] !== undefined)).toBe(false);
    const text = tiles.map((tile) => tile.textContent ?? '').join(' | ');
    expect(text).not.toMatch(/(^|\D)0%/);
    expect(text).not.toMatch(/\bof 0\b/);
  });

  it('points a manager to the team view with one primary action', async () => {
    const { router } = await openTargets(signedIn({ capabilities: ['workspace.manager'] }, { ...mine([]), ...on(WS_TARGETS_ENDPOINTS['API-221'], ({ query }) => ({ items: query.scope === 'past' ? [] : [], truncated: false, departments: [] })) }));
    expect(screen.getByRole('radiogroup', { name: TARGETS.views.label })).toBeTruthy();
    await press(TARGETS.mine.empty.teamAction);
    await waitFor(() => expect(router.state.location.search).toMatchObject({ view: 'team' }));
    expect(await screen.findByText(TARGETS.team.empty.current('current', 'Q4 2026'))).toBeTruthy();
    // the header keeps its one filled action, and the empty card is one line with no button
    const set = screen.getAllByRole('button', { name: TARGETS.setTarget });
    expect(set).toHaveLength(1);
    expect(set[0]?.getAttribute('data-variant')).toBe('primary');
    expect(set[0]?.closest('[data-component="page-header"]')).not.toBeNull();
    expect(within(screen.getByRole('group', { name: TARGETS.team.caption }).closest('section') as HTMLElement).queryByRole('button', { name: TARGETS.setTarget })).toBeNull();
  });
});

describe('Targets: loading and errors', () => {
  it('shows its skeleton in the page\'s own boxes after 300 ms, then the page', async () => {
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const worker = signedIn({}, on(WS_TARGETS_ENDPOINTS['API-220'], ({ query }) => ready.then(() => ({ items: query.scope === 'past' ? [] : [CAMPAIGN], truncated: false }))));
    const { router } = await openApp('/home', worker);
    act(() => {
      void router.navigate({ to: '/targets' });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    const region = document.querySelector('main [aria-busy="true"]');
    expect(region?.getAttribute('data-skeleton')).toBe('shown');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(TARGETS.title);
    expect(region?.querySelectorAll('[data-component="kpi-strip-item"]')).toHaveLength(4);
    expect(region?.querySelectorAll('[data-component="kpi-strip"]')).toHaveLength(1); // the four figures are one strip
    expect(region?.querySelectorAll('[data-component="card"]')).toHaveLength(2); // and two target cards
    act(() => answer());
    await act(() => vi.advanceTimersByTimeAsync(250));
    await waitFor(() => expect(document.querySelector('main [aria-busy]')).toBeNull());
    expect(screen.getByRole('link', { name: 'Qualified leads' })).toBeTruthy();
  });

  it('says it has nothing to show when the read fails, and its button reads again', async () => {
    let up = false;
    const worker = signedIn({}, on(WS_TARGETS_ENDPOINTS['API-220'], ({ query }) => (up ? { items: query.scope === 'past' ? [] : [CAMPAIGN], truncated: false } : apiError('INTERNAL', 500))));
    await openTargets(worker);
    expect(screen.getByText(TARGETS.failed)).toBeTruthy();
    up = true;
    await press(PAGE_STATES.reload);
    expect(await screen.findByRole('link', { name: 'Qualified leads' })).toBeTruthy();
    expect(reads(worker, '/api/v1/targets/mine')).toBe(4); // two reads each time: the live targets whose period has not ended, and those whose has
  });
});

describe('Team targets', () => {
  const rows = [target(20, { subject: REPORT, metricName: 'Leads generated', pace: 'behind', achievementPercent: 20, entryDue: true }), target(21, { subject: wsPerson(3, 'Report A2'), metricName: 'Spend' })];
  const team = (departments: { id: string; name: string }[] = []) => on(WS_TARGETS_ENDPOINTS['API-221'], ({ query }) => ({ items: query.scope === 'past' ? [] : rows, truncated: false, departments }));

  it('lists each person\'s target with its achievement, status and figures, and opens one in the drawer', async () => {
    const worker = signedIn({ capabilities: ['workspace.manager'] }, { ...mine([]), ...team(), ...on(WS_TARGETS_ENDPOINTS['API-223'], ({ params }) => detailOf(rows.find((row) => row.id === params.id) ?? rows[0]!, { canEdit: true })) });
    const { router } = await openTargets(worker, '/targets?view=team');
    const table = screen.getByRole('table', { name: TARGETS.team.caption });
    const body = within(table).getAllByRole('row').slice(1);
    expect(body).toHaveLength(2);
    expect(within(body[0] as HTMLElement).getByText('Report A1')).toBeTruthy();
    // a row is one line (44 high): the designation is not a second line under the name; it is in the drawer the row opens
    expect(expectOneLineRows(table, { inline: [TARGETS.team.columns.target, TARGETS.team.columns.actual] })).toHaveLength(2);
    expect(body[0]?.textContent).not.toContain('Media buyer');
    expect(within(body[0] as HTMLElement).getByText(TARGETS.pace.behind)).toBeTruthy();
    expect(within(body[0] as HTMLElement).getByText(TARGETS.entryDue)).toBeTruthy();
    expect(screen.getAllByRole('button').filter((button) => button.getAttribute('data-variant') === 'primary').map((button) => button.textContent)).toEqual([TARGETS.setTarget]);
    // a row is a link to the drawer: only the query string changes, so the list is not read again
    const link = within(body[0] as HTMLElement).getByRole('link', { name: /Report A1/ });
    expect(link.getAttribute('href')).toBe(`/targets?view=team&target=${rows[0]?.id}`);
    await act(() => router.navigate({ href: link.getAttribute('href') ?? '' }));
    const drawer = await screen.findByRole('dialog', { name: 'Leads generated' });
    expect(await within(drawer).findByText('Corrected')).toBeTruthy();
    expect(within(drawer).getByText('Set the target')).toBeTruthy();
    expect(within(drawer).getByText('Media buyer')).toBeTruthy();
    // the entries table in the drawer is one line a row too: who entered each is a column of its own
    const entries = within(drawer).getByRole('table', { name: TARGETS.details.entriesCaption });
    expect(within(entries).getAllByRole('columnheader').map((head) => head.textContent)).toEqual([TARGETS.details.entryDate, TARGETS.details.entryNote, TARGETS.details.entryBy, TARGETS.details.entryValue]);
    expect(expectOneLineRows(entries)).toHaveLength(1);
    expect(within(entries).getByText('Corrected')).toBeTruthy();
    expect(within(entries).getAllByText('Report A1').length).toBeGreaterThan(0);
    expect(within(drawer).getByRole('button', { name: TARGETS.details.edit })).toBeTruthy();
    expect(within(drawer).getByRole('button', { name: TARGETS.details.archive })).toBeTruthy();
    expect(reads(worker, '/api/v1/targets/team')).toBe(2); // the live targets are two reads
  });

  it("states the quarter once, in the toolbar: no period line under a target of that quarter, one with the other's; one chip, the entry due in the last entry cell, and a pace tick", async () => {
    const quarter = { periodLabel: 'Q4 2026', periodFrom: '2026-10-01', periodTo: '2026-12-31' };
    const data = [
      target(30, { ...quarter, subject: REPORT, metricName: 'Leads generated', pace: 'behind', achievementPercent: 20, entryDue: true }),
      target(31, { ...quarter, subject: REPORT, metricName: 'Spend', pace: 'on_pace' }),
      target(32, { subject: REPORT, metricName: 'Calls made' }), // a month, which is not the quarter the toolbar states
    ];
    const worker = signedIn({ capabilities: ['workspace.manager'] }, { ...mine([]), ...on(WS_TARGETS_ENDPOINTS['API-221'], ({ query }) => ({ items: query.scope === 'past' ? [] : data, truncated: false, departments: [] })) });
    await openTargets(worker, '/targets?view=team&period=2026-Q4');
    const table = screen.getByRole('table', { name: TARGETS.team.caption });
    const [due, onPace, month] = within(table).getAllByRole('row').slice(1) as HTMLElement[];
    expect(within(due as HTMLElement).queryByText('Q4 2026')).toBeNull();
    expect(within(onPace as HTMLElement).queryByText('Q4 2026')).toBeNull();
    expect(within(month as HTMLElement).getByText('December 2026')).toBeTruthy();
    // the period of the other target follows its name on the same line: the row is still one line
    expectOneLineRows(table, { inline: [TARGETS.team.columns.target, TARGETS.team.columns.actual] });
    // one status chip in the row: the pace. The due entry is said in the Last entry cell, in amber, on one line
    expect(within(due as HTMLElement).getAllByText(TARGETS.pace.behind)).toHaveLength(1);
    expect(within(due as HTMLElement).getAllByText(TARGETS.entryDue)).toHaveLength(1);
    expect(within(due as HTMLElement).getByText(TARGETS.entryDue).closest('[data-component="status-chip"]')).toBeNull();
    // the achievement is one bar with the pace's tick, in the colour of the pace chip beside it
    for (const row of [due, onPace]) {
      const bar = within(row as HTMLElement).getByRole('progressbar');
      expect(bar.querySelector('[data-part="tick"]')).not.toBeNull();
    }
    expect(within(onPace as HTMLElement).getByRole('progressbar').getAttribute('data-tone')).toBe('positive');
    expect(within(due as HTMLElement).getByRole('progressbar').getAttribute('data-tone')).toBe('warning');
    // the table sits in a fixed card of a row's height, with its pager in the card's foot, so the page never grows
    const card = table.closest('[data-component="card"]');
    expect(card?.hasAttribute('data-fixed')).toBe(true);
    expect(card?.closest('[data-tour="targets.list"]')).not.toBeNull();
  });

  it('gives an admin the department filter, read from the URL', async () => {
    const seen: (string | undefined)[] = [];
    const worker = signedIn({ capabilities: ['workspace.admin'] }, {
      ...mine([]),
      ...on(WS_TARGETS_ENDPOINTS['API-221'], ({ query }) => {
        seen.push(query.departmentId);
        return { items: query.scope === 'past' ? [] : rows, truncated: false, departments: [{ id: fakeId(50), name: 'Department A' }] };
      }),
    });
    await openTargets(worker, `/targets?view=team&dept=${fakeId(50)}`);
    expect(screen.getByRole('button', { name: /Department/ })).toBeTruthy();
    expect(seen).toEqual([fakeId(50), fakeId(50)]); // the live ones are two reads
  });
});

describe('Adding an entry', () => {
  it('sends the date, the value in thousandths and the note, then says so and shows the new figures', async () => {
    let items = [CAMPAIGN];
    const worker = signedIn({}, {
      ...on(WS_TARGETS_ENDPOINTS['API-220'], ({ query }) => ({ items: query.scope === 'past' ? [] : items, truncated: false })),
      ...on(WS_TARGETS_ENDPOINTS['API-227'], ({ params, body }) => {
        items = [{ ...CAMPAIGN, actualValue: 520_000, achievementPercent: 52, entryCount: 4 }];
        expect(params.id).toBe(CAMPAIGN.id);
        expect(body.value).toBe(120_000);
        return { id: fakeId(999), replaced: false };
      }),
    });
    await openTargets(worker);
    await act(() => fireEvent.click(primary())); // the header's
    const dialog = await screen.findByRole('dialog', { name: TARGETS.entry.title });
    const value = within(dialog).getByRole('textbox', { name: TARGETS.entry.value });
    act(() => value.focus());
    act(() => fireEvent.change(value, { target: { value: '120' } }));
    act(() => value.blur());
    act(() => fireEvent.change(within(dialog).getByRole('textbox', { name: /Note/ }), { target: { value: 'Day one' } }));
    await act(() => fireEvent.click(within(dialog).getByRole('button', { name: TARGETS.entry.save })));
    expect((await screen.findAllByText(TARGETS.entry.saved)).length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: TARGETS.entry.title })).toBeNull());
    expect(await screen.findByText('520')).toBeTruthy();
    const sent = worker.requests.find((request) => request.url.includes('/entries'));
    expect(sent?.body).toMatchObject({ value: 120_000, note: 'Day one' });
  });

  it('sends an entry of 12 as 12 000 thousandths, and the card then shows 12', async () => {
    let items = [CAMPAIGN];
    const worker = signedIn({}, {
      ...on(WS_TARGETS_ENDPOINTS['API-220'], ({ query }) => ({ items: query.scope === 'past' ? [] : items, truncated: false })),
      ...on(WS_TARGETS_ENDPOINTS['API-227'], ({ body }) => {
        expect(body.value).toBe(12_000);
        items = [{ ...CAMPAIGN, actualValue: body.value, achievementPercent: 1 }];
        return { id: fakeId(998), replaced: false };
      }),
    });
    await openTargets(worker);
    await act(() => fireEvent.click(primary()));
    const dialog = await screen.findByRole('dialog', { name: TARGETS.entry.title });
    const value = within(dialog).getByRole('textbox', { name: TARGETS.entry.value });
    act(() => value.focus());
    act(() => fireEvent.change(value, { target: { value: '12' } }));
    act(() => value.blur());
    await act(() => fireEvent.click(within(dialog).getByRole('button', { name: TARGETS.entry.save })));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: TARGETS.entry.title })).toBeNull());
    await waitFor(() => expect(list().getByText('12')).toBeTruthy());
    expect(worker.requests.find((request) => request.url.includes('/entries'))?.body).toMatchObject({ value: 12_000 });
  });

  it('asks for a value before sending anything', async () => {
    const worker = signedIn({}, mine([CAMPAIGN]));
    await openTargets(worker);
    await act(() => fireEvent.click(primary()));
    const dialog = await screen.findByRole('dialog', { name: TARGETS.entry.title });
    await act(() => fireEvent.click(within(dialog).getByRole('button', { name: TARGETS.entry.save })));
    expect(within(dialog).getByText(TARGETS.entry.errors.value)).toBeTruthy();
    expect(worker.calls.some((call) => call.startsWith('POST'))).toBe(false);
  });

  it('keeps the dialog open, with what was typed, and says why when the server refuses', async () => {
    const worker = signedIn({}, { ...mine([CAMPAIGN]), ...on(WS_TARGETS_ENDPOINTS['API-227'], () => apiError('VALIDATION_FAILED', 400, { fields: ['entryOn'] })) });
    await openTargets(worker);
    await act(() => fireEvent.click(primary()));
    const dialog = await screen.findByRole('dialog', { name: TARGETS.entry.title });
    const value = within(dialog).getByRole('textbox', { name: TARGETS.entry.value });
    act(() => value.focus());
    act(() => fireEvent.change(value, { target: { value: '5' } }));
    act(() => value.blur());
    await act(() => fireEvent.click(within(dialog).getByRole('button', { name: TARGETS.entry.save })));
    expect(await within(dialog).findByText(TARGETS.entry.errors.date)).toBeTruthy();
    expect((within(dialog).getByRole('textbox', { name: TARGETS.entry.value }) as HTMLInputElement).value).toBe('5');
    expect(screen.queryByText(TARGETS.entry.saved)).toBeNull();
  });
});

describe('Setting and archiving targets', () => {
  const rows = [target(20, { subject: REPORT, metricName: 'Leads generated' })];
  const managerWorker = (more: Record<string, ReturnType<typeof on>[string]> = {}) =>
    signedIn({ capabilities: ['workspace.manager'] }, {
      ...mine([]),
      ...on(WS_TARGETS_ENDPOINTS['API-221'], ({ query }) => ({ items: query.scope === 'past' ? [] : rows, truncated: false, departments: [] })),
      ...on(WS_TARGETS_ENDPOINTS['API-222'], () => ({ items: [REPORT, wsPerson(3, 'Report A2')] })),
      ...on(WS_TARGETS_ENDPOINTS['API-223'], () => detailOf(rows[0] as WsTarget, { canEdit: true })),
      ...more,
    });

  it('sets one target for the people chosen, in the period it starts from, and says so', async () => {
    let sent: unknown;
    const worker = managerWorker(on(WS_TARGETS_ENDPOINTS['API-224'], ({ body }) => {
      sent = body;
      return { ids: [fakeId(60), fakeId(61)] };
    }));
    await openTargets(worker, '/targets?view=team');
    await act(() => fireEvent.click(primary()));
    const drawer = await screen.findByRole('dialog', { name: TARGETS.form.createTitle });
    const next = () => act(() => fireEvent.click(within(drawer).getByRole('button', { name: TARGETS.form.next })));
    // three short steps: nothing is sent, and a step is not left, until what it asks for is there
    expect(within(drawer).getByRole('navigation', { name: TARGETS.form.stepsLabel }).textContent).toContain(TARGETS.form.steps.what);
    expect(within(drawer).queryByRole('button', { name: TARGETS.form.create })).toBeNull();
    await next();
    expect(within(drawer).getByText(TARGETS.form.errors.people)).toBeTruthy();
    act(() => fireEvent.click(within(drawer).getByRole('checkbox', { name: /Report A1/ })));
    act(() => fireEvent.click(within(drawer).getByRole('checkbox', { name: /Report A2/ })));
    expect(within(drawer).getByText(/2 people chosen/)).toBeTruthy();
    await next();
    await next();
    expect(within(drawer).getByText(TARGETS.form.errors.metric)).toBeTruthy();
    act(() => fireEvent.change(within(drawer).getByRole('textbox', { name: new RegExp(TARGETS.form.metric) }), { target: { value: 'Calls made' } }));
    const value = within(drawer).getByRole('textbox', { name: new RegExp(TARGETS.form.target) });
    act(() => value.focus());
    act(() => fireEvent.change(value, { target: { value: '2500' } }));
    act(() => value.blur());
    await next();
    // the last step says it all before anything is sent
    expect(within(drawer).getByText('Calls made: 2,500')).toBeTruthy();
    expect(worker.calls.some((call) => call.startsWith('POST'))).toBe(false);
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: TARGETS.form.create })));
    expect((await screen.findAllByText(TARGETS.form.created(2))).length).toBeGreaterThan(0);
    expect(sent).toMatchObject({
      subjectPersonIds: [REPORT.id, fakeId(3)],
      metricName: 'Calls made',
      unit: 'number',
      direction: 'higher',
      aggregation: 'sum',
      cadence: 'daily',
      periodFrom: '2026-12-01',
      periodTo: '2026-12-31',
      targetValue: 2_500_000,
    });
  });

  it('asks before archiving, over the drawer, and archives only on the confirmation', async () => {
    let archived = 0;
    const worker = managerWorker(on(WS_TARGETS_ENDPOINTS['API-226'], () => {
      archived += 1;
      return { id: rows[0]?.id ?? '' };
    }));
    await openTargets(worker, `/targets?view=team&target=${rows[0]?.id}`);
    const drawer = await screen.findByRole('dialog', { name: 'Leads generated' });
    const archive = await within(drawer).findByRole('button', { name: TARGETS.details.archive });
    await act(() => fireEvent.click(archive));
    const confirm = await screen.findByRole('alertdialog', { name: TARGETS.archive.title('Leads generated') });
    expect(archived).toBe(0);
    expect(within(confirm).getByText(TARGETS.archive.body)).toBeTruthy();
    await act(() => fireEvent.click(within(confirm).getByRole('button', { name: TARGETS.archive.confirm })));
    expect((await screen.findAllByText(TARGETS.archive.done)).length).toBeGreaterThan(0);
    expect(archived).toBe(1);
  });

  it('opens the edit form in the same drawer, from the URL, filled in with the target', async () => {
    const worker = managerWorker();
    await openTargets(worker, `/targets?view=team&target=${rows[0]?.id}&do=edit`);
    const drawer = await screen.findByRole('dialog', { name: TARGETS.form.editTitle });
    expect((await within(drawer).findByRole('textbox', { name: new RegExp(TARGETS.form.metric) }) as HTMLInputElement).value).toBe('Leads generated');
    expect(within(drawer).getByRole('button', { name: TARGETS.form.save })).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull(); // a target's person never changes
  });
});

describe('View-only mode', () => {
  it('disables every write while an admin views as someone', async () => {
    const worker = signedIn(
      { viewingAs: { displayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z', expiresAt: '2026-12-09T05:30:00.000Z' } },
      mine([CAMPAIGN]),
    );
    await openTargets(worker);
    // the header's button and the card's own, which says which target it adds to
    const add = screen.getAllByRole('button', { name: new RegExp(`^${TARGETS.addEntry}`) });
    expect(add).toHaveLength(2);
    for (const button of add) {
      expect(button.getAttribute('aria-disabled')).toBe('true');
      expect(button.getAttribute('aria-describedby')).toContain(VIEW_ONLY_REASON_ID);
    }
  });
});

// Found in review: each case is one a first pass missed.
describe('review: what the drawer and the cards offer', () => {
  const rows = [target(30, { subject: REPORT, metricName: 'Leads generated' }), target(31, { subject: wsPerson(3, 'Report A2'), metricName: 'Spend' })];
  const teamWorker = () =>
    signedIn({ capabilities: ['workspace.manager'] }, {
      ...mine([]),
      ...on(WS_TARGETS_ENDPOINTS['API-221'], ({ query }) => ({ items: query.scope === 'past' ? [] : rows, truncated: false, departments: [] })),
      ...on(WS_TARGETS_ENDPOINTS['API-223'], ({ params }) => detailOf(rows.find((row) => row.id === params.id) ?? (rows[0] as WsTarget), { canEdit: true })),
    });
  const metricField = (drawer: HTMLElement) => within(drawer).findByRole('textbox', { name: new RegExp(TARGETS.form.metric) }) as Promise<HTMLInputElement>;

  it("never carries what was typed for one target's edit into another's", async () => {
    const { router } = await openTargets(teamWorker(), `/targets?view=team&target=${rows[0]?.id}&do=edit`);
    const first = await screen.findByRole('dialog', { name: TARGETS.form.editTitle });
    const typed = await metricField(first);
    await waitFor(() => expect(typed.value).toBe('Leads generated'));
    act(() => fireEvent.change(typed, { target: { value: 'Typed for the first one' } }));
    await act(() => router.navigate({ href: '/targets?view=team' }));
    await act(() => router.navigate({ href: `/targets?view=team&target=${rows[1]?.id}&do=edit` }));
    await waitFor(async () => expect((await metricField(await screen.findByRole('dialog', { name: TARGETS.form.editTitle }))).value).toBe('Spend'));
  });

  it('starts the same target afresh when its edit is opened again', async () => {
    const { router } = await openTargets(teamWorker(), `/targets?view=team&target=${rows[0]?.id}&do=edit`);
    const typed = await metricField(await screen.findByRole('dialog', { name: TARGETS.form.editTitle }));
    await waitFor(() => expect(typed.value).toBe('Leads generated'));
    act(() => fireEvent.change(typed, { target: { value: 'Abandoned edit' } }));
    await act(() => router.navigate({ href: '/targets?view=team' }));
    await act(() => router.navigate({ href: `/targets?view=team&target=${rows[0]?.id}&do=edit` }));
    await waitFor(async () => expect((await metricField(await screen.findByRole('dialog', { name: TARGETS.form.editTitle }))).value).toBe('Leads generated'));
  });

  it('names the drawer by what it shows: the details, when the person may not edit', async () => {
    await openTargets(signedIn({}, { ...mine([CAMPAIGN]), ...on(WS_TARGETS_ENDPOINTS['API-223'], () => detailOf(CAMPAIGN)) }), `/targets?target=${CAMPAIGN.id}&do=edit`);
    const drawer = await screen.findByRole('dialog', { name: CAMPAIGN.metricName });
    expect(await within(drawer).findByText('Corrected')).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: TARGETS.form.editTitle })).toBeNull();
  });

  it('offers no entry for a target whose period has not started', async () => {
    const next = target(40, { metricName: 'Next month leads', periodLabel: 'Later', periodFrom: '2099-01-01', periodTo: '2099-01-31', actualValue: null, achievementPercent: 0, elapsedPercent: 0, pace: null, entryCount: 0, lastEntryOn: null, trend: [] });
    await openTargets(signedIn({}, { ...mine([next]), ...on(WS_TARGETS_ENDPOINTS['API-223'], () => detailOf(next, { entries: [] })) }), `/targets?target=${next.id}`);
    expect(within(screen.getByRole('main')).queryByRole('button', { name: TARGETS.addEntry })).toBeNull();
    expect(primary()).toBeNull();
    const drawer = await screen.findByRole('dialog', { name: next.metricName });
    await within(drawer).findByText(TARGETS.details.entriesEmpty);
    expect(within(drawer).queryByRole('button', { name: TARGETS.addEntry })).toBeNull();
  });

  it('says the period has ended only once its last day has passed', async () => {
    const lastDay = target(41, { metricName: 'Ends today', periodTo: istToday(), elapsedPercent: 100 });
    await openTargets(signedIn({}, mine([lastDay])));
    const bars = list().getAllByRole('progressbar').map((bar) => bar.getAttribute('aria-valuetext'));
    expect(bars).toEqual([TARGETS.card.paceText(40, 100)]);
    // after its last day, the bar says the period has ended
    cleanup();
    const over = target(42, { metricName: 'Ended', periodTo: '2026-12-08', elapsedPercent: 100 });
    await openTargets(signedIn({}, mine([over])));
    expect(list().getAllByRole('progressbar').map((bar) => bar.getAttribute('aria-valuetext'))).toEqual([TARGETS.card.paceEnded(40)]);
  });
});

// Structure and accessibility found in the audit: each case failed before the refactor that fixed it.
describe('accessibility', () => {
  const rows = [target(50, { subject: REPORT, metricName: 'Leads generated' })];
  const managerWorker = () =>
    signedIn({ capabilities: ['workspace.manager'] }, {
      ...mine([]),
      ...on(WS_TARGETS_ENDPOINTS['API-221'], ({ query }) => ({ items: query.scope === 'past' ? [] : rows, truncated: false, departments: [] })),
      ...on(WS_TARGETS_ENDPOINTS['API-223'], () => detailOf(rows[0] as WsTarget, { canEdit: true })),
    });
  const levelOf = (heading: HTMLElement): number => Number(heading.tagName.slice(1));

  it("names each card's add-entry button by its target, so several are told apart", async () => {
    await openTargets(signedIn({}, mine([CAMPAIGN, SPEND])));
    const buttons = list().getAllByRole('button', { name: /^Add entry/ });
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([TARGETS.card.addEntryFor('Qualified leads'), TARGETS.card.addEntryFor('Ad spend')]);
    // a quiet icon button: no words drawn, so only the header's has the words "Add entry"
    for (const button of buttons) expect(button.textContent).toBe('');
  });

  it('gives focus back to the card button that opened the entry dialog', async () => {
    await openTargets(signedIn({}, mine([CAMPAIGN])));
    const opener = list().getByRole('button', { name: TARGETS.card.addEntryFor('Qualified leads') });
    act(() => opener.focus());
    await act(() => fireEvent.click(opener));
    const dialog = await screen.findByRole('dialog', { name: TARGETS.entry.title });
    await act(() => fireEvent.click(within(dialog).getByRole('button', { name: TARGETS.entry.cancel })));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: TARGETS.entry.title })).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it('gives focus back to the card link that opened the drawer', async () => {
    const { router } = await openTargets(signedIn({}, { ...mine([CAMPAIGN]), ...on(WS_TARGETS_ENDPOINTS['API-223'], () => detailOf(CAMPAIGN)) }));
    const opener = list().getByRole('link', { name: 'Qualified leads' });
    act(() => opener.focus());
    // a press on the link is a client-side navigation to its address
    await act(() => router.navigate({ href: opener.getAttribute('href') ?? '' }));
    const drawer = await screen.findByRole('dialog', { name: 'Qualified leads' });
    await within(drawer).findByText('Corrected');
    await act(() => fireEvent.click(within(drawer).getAllByRole('button', { name: TARGETS.details.close })[0] as HTMLElement));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Qualified leads' })).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("gives focus back to a row's menu after its archive confirmation is dismissed", async () => {
    await openTargets(managerWorker(), '/targets?view=team');
    const trigger = within(screen.getByRole('table', { name: TARGETS.team.caption })).getAllByRole('button', { name: new RegExp(`^${TARGETS.team.rowActions}: `) })[0] as HTMLElement;
    act(() => trigger.focus());
    await act(() => fireEvent.click(trigger));
    const archive = await screen.findByRole('menuitem', { name: TARGETS.menu.archive });
    await act(() => fireEvent.click(archive));
    const confirm = await screen.findByRole('alertdialog');
    await act(() => fireEvent.click(within(confirm).getByRole('button', { name: TARGETS.archive.keep })));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("marks the entry's date and value as required, for a screen reader", async () => {
    await openTargets(signedIn({}, mine([CAMPAIGN])));
    await act(() => fireEvent.click(primary()));
    const dialog = await screen.findByRole('dialog', { name: TARGETS.entry.title });
    expect(within(dialog).getByRole('textbox', { name: TARGETS.entry.value }).getAttribute('aria-required')).toBe('true');
    expect(dialog.querySelector('input[type="date"]')?.getAttribute('aria-required')).toBe('true');
    expect(within(dialog).getByRole('textbox', { name: /Note/ }).getAttribute('aria-required')).not.toBe('true');
  });

  it('says in words which fields are required, in the entry form', async () => {
    await openTargets(signedIn({}, mine([CAMPAIGN])));
    await act(() => fireEvent.click(primary()));
    const entry = await screen.findByRole('dialog', { name: TARGETS.entry.title });
    expect(within(entry).getByText(TARGETS.entry.requiredNote)).toBeTruthy();
  });

  it('says in words which fields are required, after the people step of setting a target and in the edit form', async () => {
    const worker = signedIn({ capabilities: ['workspace.manager'] }, {
      ...mine([]),
      ...on(WS_TARGETS_ENDPOINTS['API-221'], ({ query }) => ({ items: query.scope === 'past' ? [] : rows, truncated: false, departments: [] })),
      ...on(WS_TARGETS_ENDPOINTS['API-222'], () => ({ items: [REPORT] })),
      ...on(WS_TARGETS_ENDPOINTS['API-223'], () => detailOf(rows[0] as WsTarget, { canEdit: true })),
    });
    await openTargets(worker, '/targets?view=team');
    await act(() => fireEvent.click(primary()));
    const create = await screen.findByRole('dialog', { name: TARGETS.form.createTitle });
    expect(within(create).queryByText(TARGETS.form.allRequired)).toBeNull();
    const person = await within(create).findByRole('checkbox', { name: /Report A1/ });
    await act(() => fireEvent.click(person));
    await act(() => fireEvent.click(within(create).getByRole('button', { name: TARGETS.form.next })));
    expect(within(create).getByText(TARGETS.form.allRequired)).toBeTruthy();
    cleanup();
    await openTargets(worker, `/targets?view=team&target=${rows[0]?.id}&do=edit`);
    const edit = await screen.findByRole('dialog', { name: TARGETS.form.editTitle });
    expect(within(edit).getAllByText(TARGETS.form.allRequired)).toHaveLength(1);
  });

  it('says in words that choosing people is required', async () => {
    const worker = signedIn({ capabilities: ['workspace.manager'] }, { ...mine([]), ...on(WS_TARGETS_ENDPOINTS['API-221'], ({ query }) => ({ items: query.scope === 'past' ? [] : [], truncated: false, departments: [] })), ...on(WS_TARGETS_ENDPOINTS['API-222'], () => ({ items: [REPORT] })) });
    await openTargets(worker, '/targets?view=team');
    await act(() => fireEvent.click(primary()));
    const drawer = await screen.findByRole('dialog', { name: TARGETS.form.createTitle });
    const people = await within(drawer).findByRole('group', { name: TARGETS.form.people });
    expect(people.getAttribute('aria-describedby')).not.toBeNull();
    expect(within(drawer).getByText(TARGETS.form.peopleHelp(25, 0))).toBeTruthy();
  });

  it("keeps the keyboard inside the drawer when a form replaces the button that opened it, and when it goes back", async () => {
    await openTargets(managerWorker(), `/targets?view=team&target=${rows[0]?.id}`);
    const drawer = await screen.findByRole('dialog', { name: 'Leads generated' });
    const edit = await within(drawer).findByRole('button', { name: TARGETS.details.edit });
    act(() => edit.focus());
    await act(() => fireEvent.click(edit));
    const editing = await screen.findByRole('dialog', { name: TARGETS.form.editTitle });
    await waitFor(() => expect(editing.contains(document.activeElement) && document.activeElement !== editing).toBe(true));
    await act(() => fireEvent.click(within(editing).getByRole('button', { name: TARGETS.form.cancel })));
    const back = await screen.findByRole('dialog', { name: 'Leads generated' });
    await waitFor(() => expect(back.contains(document.activeElement)).toBe(true));
  });

  it("never skips a heading level in the drawer: its title, then its sections", async () => {
    await openTargets(managerWorker(), `/targets?view=team&target=${rows[0]?.id}`);
    const drawer = await screen.findByRole('dialog', { name: 'Leads generated' });
    await within(drawer).findByText('Corrected');
    const levels = within(drawer).getAllByRole('heading').map(levelOf);
    expect(levels[0]).toBe(2);
    levels.forEach((level, index) => expect(level - (levels[index - 1] ?? 1)).toBeLessThanOrEqual(1));
    expect(levels).toContain(3);
  });

  it('has one h1 and no heading that skips a level on the page', async () => {
    await openTargets(signedIn({}, mine([CAMPAIGN, SPEND])));
    const levels = screen.getAllByRole('heading').map(levelOf);
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    levels.forEach((level, index) => expect(level - (levels[index - 1] ?? 0)).toBeLessThanOrEqual(1));
  });

  it("disables the drawer's writes with the one reason while an admin views as someone, and still shows the data", async () => {
    const worker = signedIn(
      { capabilities: ['workspace.manager'], viewingAs: { displayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z', expiresAt: '2026-12-09T05:30:00.000Z' } },
      { ...mine([]), ...on(WS_TARGETS_ENDPOINTS['API-221'], ({ query }) => ({ items: query.scope === 'past' ? [] : rows, truncated: false, departments: [] })), ...on(WS_TARGETS_ENDPOINTS['API-223'], () => detailOf(rows[0] as WsTarget, { canEdit: true })) },
    );
    await openTargets(worker, `/targets?view=team&target=${rows[0]?.id}`);
    const drawer = await screen.findByRole('dialog', { name: 'Leads generated' });
    expect(await within(drawer).findByText('Corrected')).toBeTruthy();
    for (const name of [TARGETS.details.edit, TARGETS.details.archive, TARGETS.addEntry]) {
      const button = within(drawer).getByRole('button', { name });
      expect(button.getAttribute('aria-disabled')).toBe('true');
      expect(button.getAttribute('aria-describedby')).toContain(VIEW_ONLY_REASON_ID);
    }
  });
});

describe('My targets: the quarter and the two reads', () => {
  const ENDED = target(30, { metricName: 'September pipeline', periodLabel: 'Q3 2026', periodFrom: '2026-07-01', periodTo: '2026-09-30' });
  const both = (current: readonly WsTarget[], past: readonly WsTarget[]) => on(WS_TARGETS_ENDPOINTS['API-220'], ({ query }) => ({ items: query.scope === 'past' ? [...past] : query.scope === 'current' ? [...current] : [], truncated: false }));

  it('shows a target that ended in an earlier quarter only under that quarter, and offers no entry for the quarter shown on an ended one', async () => {
    const { go } = await openTargets(signedIn({}, both([CAMPAIGN], [ENDED])));
    expect(screen.queryByRole('link', { name: 'September pipeline' })).toBeNull();
    // the header's picker lists the quarter's targets only
    await act(() => fireEvent.click(primary()));
    const dialog = await screen.findByRole('dialog', { name: TARGETS.entry.title });
    expect(within(dialog).queryByText('September pipeline')).toBeNull();
    await act(() => fireEvent.click(within(dialog).getByRole('button', { name: TARGETS.entry.cancel })));
    await go('/targets?period=2026-Q3');
    expect(await screen.findByRole('link', { name: 'September pipeline' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Qualified leads' })).toBeNull();
  });

  it('offers "Clear filters" only when a filter is set', async () => {
    const { go } = await openTargets(signedIn({}, both([CAMPAIGN], [])), '/targets?pace=behind');
    expect(screen.getByRole('button', { name: TARGETS.noMatch.action })).toBeTruthy();
    await go('/targets');
    expect(screen.queryByRole('button', { name: TARGETS.noMatch.action })).toBeNull();
  });
});
