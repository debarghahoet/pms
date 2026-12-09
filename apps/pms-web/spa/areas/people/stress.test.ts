// @vitest-environment happy-dom
// The people screens with a lot of data and with none (ui-standards, "Scale: design for any number"): 500 people, names of 60
// characters, 60 departments, counts of seven digits. Layout itself is measured in a browser (the lane's capture script); what a
// unit test can hold is the structure that keeps it: a page of rows and no more, long text in a cell that fades out and carries
// its whole text as a tooltip, and a table card of fixed height whether it is full, empty, failed or loading.
import { WS_PEOPLE_ENDPOINTS, type WsPeopleAdminRow, type WsPeopleCard, type WsPeopleDepartment } from '@pms/contracts/api';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { openApp } from '../../testing/app.ts';
import { apiError, fakeId, on, signedIn } from '../../testing/fakeWorker.ts';
import { PEOPLE } from './copy.ts';
import { ADMIN, adminRow, card, DEPARTMENTS, departmentsOf, main, open, usePeopleTestSetup } from './fixtures.ts';
import { PAGE_SIZE } from './queries.ts';

usePeopleTestSetup();

const LONG = (n: number): string => `Person ${String(n).padStart(3, '0')} ${'with a very long name '.repeat(3)}`.slice(0, 60).trimEnd().padEnd(60, 'x');
const CARDS: WsPeopleCard[] = Array.from({ length: 500 }, (_, i) => card(i + 1, LONG(i + 1), { designation: 'A designation that is also rather long, to be sure it does not wrap' }));
const ROWS: WsPeopleAdminRow[] = Array.from({ length: 500 }, (_, i) => adminRow(i + 1, LONG(i + 1), { state: i % 3 === 0 ? 'invited' : 'active' }));
const SIXTY: WsPeopleDepartment[] = Array.from({ length: 60 }, (_, i) => ({ id: fakeId(2000 + i), name: `Department ${i + 1} ${'of the long names '.repeat(3)}`.slice(0, 60).trimEnd(), parent: null, head: null, peopleCount: 1_234_567 + i }));

/** A paged read of `items`: what the server does with `limit` and `offset`. */
const paged = <T>(items: readonly T[], query: { limit?: string | number; offset?: string | number }) => {
  const start = Number(query.offset ?? 0);
  return { items: items.slice(start, start + Number(query.limit ?? PAGE_SIZE)), total: items.length };
};
const directory = (items: WsPeopleCard[]) => on(WS_PEOPLE_ENDPOINTS['API-300'], ({ query }) => paged(items, query));
const roster = (items: WsPeopleAdminRow[]) =>
  on(WS_PEOPLE_ENDPOINTS['API-302'], ({ query }) => ({
    ...paged(items, query),
    counts: { all: items.length, invited: items.filter((p) => p.state === 'invited').length, active: items.filter((p) => p.state === 'active').length, deactivated: 0 },
  }));

/** The one fixed-height card the table sits in, in the dashboard's chart row. */
const tableCard = (): HTMLElement => {
  // an empty card is the kit's EmptyCard: the same fixed card, with one muted line
  const found = main().querySelector<HTMLElement>('[data-tour="people.list"] [data-component="card"][data-fixed]');
  expect(found, 'the table is in a fixed-height card').not.toBeNull();
  return found as HTMLElement;
};
const bodyRows = (root: HTMLElement): HTMLElement[] => within(root).getAllByRole('row').slice(1);

describe('People at scale: 500 people with names of 60 characters', () => {
  it('shows one page of the directory, with the pager saying where it is, and the long text fading out whole in its cell', async () => {
    const worker = signedIn({}, { ...directory(CARDS), ...departmentsOf() });
    await open('/people', worker, LONG(1));
    const card = tableCard();
    expect(bodyRows(card)).toHaveLength(PAGE_SIZE);
    expect(within(card).getByRole('status').textContent).toBe(PEOPLE.pager.shown(1, PAGE_SIZE, 500));
    // the table fades long text at the cell's edge and never wraps it, so every row is one height
    expect(card.querySelector('[data-component="data-table"]')?.hasAttribute('data-truncate')).toBe(true);
    const nameCell = card.querySelector('tbody th[title]') as HTMLElement;
    expect(nameCell.getAttribute('title')).toBe(LONG(1)); // the whole name stays available
    // the card does not grow with the page: its rows scroll inside it
    expect(card.querySelector('[data-component="scroll-area"]')).not.toBeNull();
  });

  it('moves to the next page of 25 and reads only that page', async () => {
    const worker = signedIn({}, { ...directory(CARDS), ...departmentsOf() });
    const { router } = await open('/people', worker, LONG(1));
    act(() => fireEvent.click(within(tableCard()).getByRole('button', { name: PEOPLE.pager.next })));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ page: 2 }));
    await screen.findAllByText(LONG(26));
    expect(bodyRows(tableCard())).toHaveLength(PAGE_SIZE);
    expect(within(tableCard()).getByRole('status').textContent).toBe(PEOPLE.pager.shown(26, 50, 500));
    expect(screen.queryByText(LONG(1))).toBeNull();
  });

  it('shows one page of the admin table, and the figures with seven digits where they are large', async () => {
    const worker = signedIn(ADMIN, { ...directory(CARDS), ...departmentsOf(SIXTY), ...roster(ROWS) });
    await open('/people?view=admin', worker, LONG(1));
    expect(bodyRows(tableCard())).toHaveLength(PAGE_SIZE);
    expect(within(tableCard()).getByRole('status').textContent).toBe(PEOPLE.pager.shown(1, PAGE_SIZE, 500));
    expect(screen.getByRole('group', { name: PEOPLE.admin.tiles.departments.label }).textContent).toContain('60');
    // every row has its menu, and no more than the page has
    expect(screen.getAllByRole('button', { name: new RegExp(`^${PEOPLE.actions.menuLabel}: `) })).toHaveLength(PAGE_SIZE);
  });

  it('pages 60 departments, with the counts of seven digits in their own right-aligned column', async () => {
    const worker = signedIn(ADMIN, { ...directory(CARDS), ...departmentsOf(SIXTY), ...roster(ROWS) });
    await open('/people?view=departments', worker, SIXTY[0]?.name ?? '');
    expect(bodyRows(tableCard())).toHaveLength(PAGE_SIZE);
    expect(within(tableCard()).getByRole('status').textContent).toBe(PEOPLE.pager.shown(1, PAGE_SIZE, 60));
    expect(within(tableCard()).getByRole('link', { name: PEOPLE.count(1_234_567) })).toBeTruthy();
    act(() => fireEvent.click(within(tableCard()).getByRole('button', { name: PEOPLE.pager.next })));
    await screen.findAllByText(SIXTY[25]?.name ?? '');
    expect(within(tableCard()).getByRole('status').textContent).toBe(PEOPLE.pager.shown(26, 50, 60));
    act(() => fireEvent.click(within(tableCard()).getByRole('button', { name: PEOPLE.pager.next })));
    await screen.findAllByText(SIXTY[55]?.name ?? '');
    expect(bodyRows(tableCard())).toHaveLength(10); // the last page
  });
});

describe('People with no one: the card keeps its box', () => {
  it('keeps the fixed card, with the empty state inside it, in the directory, the admin table and the departments', async () => {
    const worker = signedIn(ADMIN, { ...directory([]), ...departmentsOf([]), ...roster([]) });
    const { go } = await open('/people', worker, PEOPLE.directory.empty.title);
    expect(within(tableCard()).getByText(new RegExp(PEOPLE.directory.empty.title))).toBeTruthy();
    expect(within(tableCard()).getByRole('heading', { level: 2 }).textContent).toBe(PEOPLE.cards.directory);
    await go('/people?view=admin');
    await screen.findByText(new RegExp(PEOPLE.admin.empty.title));
    expect(within(tableCard()).getByText(new RegExp(PEOPLE.admin.empty.title))).toBeTruthy();
    await go('/people?view=departments');
    await screen.findByText(new RegExp(PEOPLE.departments.empty.title));
    expect(within(tableCard()).getByText(new RegExp(PEOPLE.departments.empty.title))).toBeTruthy();
  });

  it('keeps the fixed card when the read fails: the message is inside it', async () => {
    const worker = signedIn({}, { ...on(WS_PEOPLE_ENDPOINTS['API-300'], () => apiError('INTERNAL', 500)), ...departmentsOf(DEPARTMENTS) });
    await openApp('/people', worker);
    const message = await screen.findByText(PEOPLE.failed);
    expect(tableCard().contains(message)).toBe(true);
  });
});
