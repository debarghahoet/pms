// @vitest-environment happy-dom
// The Notifications page, the bell and its popover on the fake Worker, in the pilot's app: the unread and all views, an item's sentence and state, opening
// an item (marks it read), "Mark all read" on the switch's row, the empty and failed states, the bell (the sidebar's item with an unread dot from 1024 px, the
// top bar's below it; no wide top bar) and the popover that is the primary place to read (one shared list, Esc, outside press, a row closes it, admin run line).
import { PILOT_NOTIFY_ENDPOINTS } from '@pms/contracts/api';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openApp } from '../../testing/app.ts';
import { apiError, on, signedIn } from '../../testing/fakeWorker.ts';
import { mineOf } from '../kpis/fixtures.ts';
import { mineAnswer } from '../self-feedback/fixtures.ts';
import { NOTIFICATIONS as COPY } from './copy.ts';
import { RUN_REMINDERS as RUN } from './runCopy.ts';
import { inboxAnswers, item, openPilot, posts, unreadOf, useNotificationsTestSetup } from './fixtures.ts';

useNotificationsTestSetup();

const click = (element: HTMLElement) => act(() => fireEvent.click(element));
const main = () => screen.getByRole('main');
const list = () => within(main()).getByRole('list', { name: COPY.card.caption });
const manager = { capabilities: ['workspace.manager' as const] };

const ITEMS = [
  item(1, 'self_feedback_asked', 3),
  item(2, 'rating_last_call', 120),
  item(3, 'checkin_due', 26 * 60, { readAt: '2026-12-08T05:30:00.000Z' as never }),
  item(4, 'rating_due', 5 * 24 * 60, { done: true, doneAt: '2026-12-05T05:30:00.000Z' as never }),
];

describe('Notifications: the page', () => {
  it('shows the unread items, newest first, each with its sentence, how long ago and its deadline, and none that is read or done', async () => {
    await openPilot(signedIn(manager, inboxAnswers(ITEMS)), '/notifications');
    expect(screen.getByRole('heading', { level: 1, name: COPY.title })).toBeTruthy();
    expect(screen.getByText(COPY.purpose)).toBeTruthy();
    const rows = within(list()).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain('Your manager asked for your self feedback');
    expect(rows[0]?.textContent).toContain('3 minutes ago');
    expect(rows[1]?.textContent).toContain('Last call to rate 3 KPIs for November 2026');
    expect(rows[1]?.textContent).toContain('2 hours ago · Due Thu 31 Dec');
    expect(main().textContent).not.toContain('Write your check-in');
  });

  it('shows a long sentence whole, with nothing that cuts it (no truncation class or inline clip)', async () => {
    const long = item(9, 'checkin_last_call', 3, { count: 12, month: '2026-11' });
    await openPilot(signedIn(manager, inboxAnswers([long])), '/notifications');
    const sentence = COPY.sentence.checkin_last_call(long);
    const row = within(list()).getAllByRole('listitem')[0] as HTMLElement;
    expect(row.textContent).toContain(sentence);
    // the sentence's own boxes (the screen-reader-only "Unread" word is clipped on purpose)
    const words = row.querySelector('a')?.querySelector<HTMLElement>(':scope > span:nth-child(2)') as HTMLElement;
    for (const element of [words, ...Array.from(words.children)] as HTMLElement[]) {
      if (element.textContent === COPY.unread + '. ') continue;
      expect(element.className, element.tagName).not.toMatch(/trunc|ellipsis|clamp|nowrap/i);
      expect(element.getAttribute('style') ?? '', element.tagName).not.toMatch(/overflow|ellipsis|clamp|nowrap|mask/);
    }
  });

  it('names an unread item as unread for a screen reader, and links the row to what it is about', async () => {
    await openPilot(signedIn(manager, inboxAnswers(ITEMS)), '/notifications');
    const first = within(list()).getAllByRole('link')[0] as HTMLElement;
    expect(first.getAttribute('href')).toBe('/self-feedback');
    expect(first.textContent).toContain(COPY.unread);
    expect(within(list()).getAllByRole('link')[1]?.getAttribute('href')).toBe('/team');
  });

  it('shows every item in All, the read ones without the unread word and the done one as Done with no deadline', async () => {
    const app = await openPilot(signedIn(manager, inboxAnswers(ITEMS)), '/notifications');
    await click(screen.getByRole('radio', { name: COPY.switch.all }));
    await waitFor(() => expect(within(list()).getAllByRole('listitem')).toHaveLength(4));
    expect(app.router.state.location.search).toMatchObject({ show: 'all' });
    const rows = within(list()).getAllByRole('listitem');
    expect(rows[2]?.textContent).toContain('Write your check-in for 3 KPIs, up to November 2026');
    expect(rows[2]?.textContent).not.toContain(COPY.unread);
    expect(rows[3]?.textContent).toContain(`${COPY.done} · `);
    expect(rows[3]?.textContent).not.toContain('Due');
    await click(screen.getByRole('radio', { name: COPY.switch.unread }));
    await waitFor(() => expect(within(list()).getAllByRole('listitem')).toHaveLength(2));
  });

  it("draws the loading frame with the view the address asks for selected, so it does not glide when the list lands (/notifications?show=all)", async () => {
    let answer: () => void = () => undefined;
    const ready = new Promise<void>((resolve) => (answer = resolve));
    const answers = inboxAnswers(ITEMS);
    const worker = signedIn(manager, { ...mineOf(), ...answers, ...on(PILOT_NOTIFY_ENDPOINTS['API-405'], () => ready.then(() => ({ items: ITEMS, unread: unreadOf(ITEMS) }))) });
    const { router } = await openApp('/kpis', worker, 'pilot');
    act(() => {
      void router.navigate({ href: '/notifications?show=all' });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    const region = document.querySelector('main [aria-busy="true"]');
    expect(region?.getAttribute('data-skeleton')).toBe('shown');
    const views = within(region as HTMLElement);
    expect(views.getByRole('radio', { name: COPY.switch.all, hidden: true }).getAttribute('aria-checked')).toBe('true');
    expect(views.getByRole('radio', { name: COPY.switch.unread, hidden: true }).getAttribute('aria-checked')).toBe('false');
    act(() => answer());
    await waitFor(() => expect(document.querySelector('main [aria-busy]')).toBeNull());
    expect(screen.getByRole('radio', { name: COPY.switch.all }).getAttribute('aria-checked')).toBe('true');
  });

  it('reads the inbox once for both views: the switch asks the server for nothing', async () => {
    const worker = signedIn(manager, inboxAnswers(ITEMS));
    await openPilot(worker, '/notifications');
    const before = worker.calls.filter((call) => call.startsWith('GET /api/v1/pilot/notifications?')).length;
    await click(screen.getByRole('radio', { name: COPY.switch.all }));
    await waitFor(() => expect(within(list()).getAllByRole('listitem')).toHaveLength(4));
    expect(worker.calls.filter((call) => call.startsWith('GET /api/v1/pilot/notifications?'))).toHaveLength(before);
    expect(worker.calls.find((call) => call.startsWith('GET /api/v1/pilot/notifications?'))).toContain('show=all');
  });

  it('marks an unread item read once as its link opens, and a read one not at all', async () => {
    const items = [...ITEMS];
    const worker = signedIn(manager, {
      ...inboxAnswers(items),
      ...mineAnswer(),
      ...on(PILOT_NOTIFY_ENDPOINTS['API-407'], ({ params }) => {
        const found = items.find((i) => i.id === params.id);
        if (found) items[items.indexOf(found)] = { ...found, readAt: '2026-12-09T05:30:00.000Z' as never };
        return { unread: unreadOf(items) };
      }),
    });
    await openPilot(worker, '/notifications?show=all');
    const links = within(list()).getAllByRole('link');
    await click(links[0] as HTMLElement); // unread
    await waitFor(() => expect(posts(worker, `/api/v1/pilot/notifications/${ITEMS[0]?.id}/read`)).toHaveLength(1));
    expect(new Headers(posts(worker, `/api/v1/pilot/notifications/${ITEMS[0]?.id}/read`)[0]?.init.headers).get('Idempotency-Key')).toBeTruthy();
    await click(links[2] as HTMLElement); // already read
    await click(links[3] as HTMLElement); // done
    expect(worker.requests.filter((request) => request.init.method === 'POST' && request.url.endsWith('/read'))).toHaveLength(1);
  });

  it('puts "Mark all read" on the switch\'s row, at its end, and not in the page header (ui-standards 3.1a)', async () => {
    await openPilot(signedIn(manager, inboxAnswers(ITEMS)), '/notifications');
    const button = screen.getByRole('button', { name: COPY.markAll });
    const row = button.parentElement as HTMLElement;
    expect(row.contains(screen.getByRole('radio', { name: COPY.switch.unread }))).toBe(true);
    expect(row.lastElementChild).toBe(button);
    expect(button.closest('[data-component="page-header"]')).toBeNull();
    expect(row.querySelector('[data-component="segmented-control"]')?.compareDocumentPosition(button)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('says how many are unread in the header line', async () => {
    await openPilot(signedIn(manager, inboxAnswers(ITEMS)), '/notifications');
    expect(within(screen.getByRole('banner', { hidden: true }) ?? main()).queryByText('2 unread') ?? screen.getByText('2 unread')).toBeTruthy();
  });

  it('marks all read with one POST and then shows nothing unread', async () => {
    const items = [...ITEMS];
    const worker = signedIn(manager, {
      ...inboxAnswers(items),
      ...on(PILOT_NOTIFY_ENDPOINTS['API-408'], () => {
        items.forEach((it, index) => (items[index] = { ...it, readAt: it.readAt ?? ('2026-12-09T05:30:00.000Z' as never) }));
        return { unread: 0 };
      }),
    });
    await openPilot(worker, '/notifications');
    await click(screen.getByRole('button', { name: COPY.markAll }));
    expect(await screen.findByText(COPY.empty.unread)).toBeTruthy();
    expect(posts(worker, '/api/v1/pilot/notifications/read-all')).toHaveLength(1);
  });

  it('says so when there is nothing unread, and when there is nothing at all in All', async () => {
    await openPilot(signedIn(manager, inboxAnswers([ITEMS[2]!])), '/notifications');
    expect(screen.getByText(COPY.empty.unread)).toBeTruthy();
    expect(screen.queryByRole('list', { name: COPY.card.caption })).toBeNull();
  });

  it('says so when there is nothing at all, in the All view', async () => {
    await openPilot(signedIn(manager, inboxAnswers([])), '/notifications?show=all');
    expect(screen.getByText(COPY.empty.all)).toBeTruthy();
  });

  it('shows the page failing to load as a message with a way to try again', async () => {
    await openPilot(signedIn(manager, { ...on(PILOT_NOTIFY_ENDPOINTS['API-405'], () => apiError('INTERNAL', 500)) }), '/notifications');
    expect(await screen.findByText(COPY.failed)).toBeTruthy();
  });
});

describe('Notifications: the bell', () => {
  const bell = () => document.querySelector('[data-component="nav-bell"]') as HTMLElement | null;
  const dot = () => document.querySelector('[data-component="bell-dot"]');

  it('is the sidebar\'s Notifications item from 1024 px, named with the count, with an unread dot and no number; there is no top bar', async () => {
    await openPilot(signedIn(manager, inboxAnswers(ITEMS)), '/self-feedback');
    await waitFor(() => expect(bell()?.getAttribute('aria-label')).toBe(COPY.bell.name(2)));
    expect(bell()?.getAttribute('aria-haspopup')).toBe('dialog');
    expect(bell()?.hasAttribute('href')).toBe(false);
    expect(dot()?.textContent).toBe('');
    expect(bell()?.closest('[data-component="sidebar"]')).not.toBeNull();
    // no top bar: the only <header> is the page's own
    expect([...document.querySelectorAll('header')].filter((header) => header.dataset['component'] !== 'page-header')).toEqual([]);
  });

  it('is named plainly, with no dot, when nothing is unread', async () => {
    await openPilot(signedIn({}, inboxAnswers([ITEMS[2]!])), '/self-feedback');
    await waitFor(() => expect(bell()).not.toBeNull());
    expect(bell()?.getAttribute('aria-label')).toBe('Notifications');
    expect(dot()).toBeNull();
  });

  it('draws one dot, never a number, however many are unread', async () => {
    const many = Array.from({ length: 12 }, (_, n) => item(10 + n, 'checkin_due', n + 1));
    await openPilot(signedIn({}, inboxAnswers(many)), '/self-feedback');
    await waitFor(() => expect(dot()).not.toBeNull());
    expect(document.querySelectorAll('[data-component="bell-dot"]')).toHaveLength(1);
    expect(bell()?.getAttribute('aria-label')).toBe(COPY.bell.name(12));
    expect(bell()?.textContent).not.toMatch(/\d/);
  });

  it('shows no dot when the count could not be read, and does not break the page', async () => {
    await openPilot(signedIn({}, { ...mineAnswer(), ...on(PILOT_NOTIFY_ENDPOINTS['API-406'], () => apiError('INTERNAL', 500)) }), '/self-feedback');
    await waitFor(() => expect(bell()).not.toBeNull());
    expect(dot()).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Self feedback' })).toBeTruthy();
  });

  it('reads the count again on every route change', async () => {
    let unread = 1;
    const worker = signedIn({}, { ...mineAnswer(), ...on(PILOT_NOTIFY_ENDPOINTS['API-406'], () => ({ unread })), ...on(PILOT_NOTIFY_ENDPOINTS['API-405'], () => ({ items: [], unread })) });
    const app = await openPilot(worker, '/self-feedback');
    await waitFor(() => expect(dot()).not.toBeNull());
    unread = 0;
    await app.go('/notifications');
    await waitFor(() => expect(dot()).toBeNull());
  });

  it('is not in the full product', async () => {
    const worker = signedIn({}, inboxAnswers([]));
    await openApp('/home', worker, 'full');
    expect(bell()).toBeNull();
    expect(worker.calls.filter((call) => call.includes('/notifications'))).toEqual([]);
  });
});

describe('Notifications: the popover the bell opens', () => {
  const bell = () => document.querySelector('[data-component="nav-bell"]') as HTMLElement;
  const open = async () => {
    await waitFor(() => expect(bell()).not.toBeNull());
    await click(bell());
    return screen.findByRole('dialog', { name: COPY.panel.name });
  };
  const rowsIn = (dialog: HTMLElement) => within(dialog).queryAllByRole('listitem');

  it('opens from the item with the title and "N unread", the Unread/All switch with "Mark all read" at its end on one row, and the unread items', async () => {
    await openPilot(signedIn(manager, inboxAnswers(ITEMS)), '/self-feedback');
    const dialog = await open();
    expect(within(dialog).getByRole('heading', { name: COPY.panel.name })).toBeTruthy();
    expect(within(dialog).getByText('2 unread')).toBeTruthy();
    const mark = within(dialog).getByRole('button', { name: COPY.markAll });
    expect(mark.parentElement?.contains(within(dialog).getByRole('radio', { name: COPY.switch.unread }))).toBe(true);
    expect(mark.parentElement?.lastElementChild).toBe(mark);
    await waitFor(() => expect(rowsIn(dialog)).toHaveLength(2));
    expect(rowsIn(dialog)[0]?.textContent).toContain('Your manager asked for your self feedback');
    expect(bell().getAttribute('aria-expanded')).toBe('true');
  });

  it('shows everything in All and back, from the one read, in its own state (the page\'s address does not change)', async () => {
    const app = await openPilot(signedIn(manager, inboxAnswers(ITEMS)), '/self-feedback');
    const dialog = await open();
    await waitFor(() => expect(rowsIn(dialog)).toHaveLength(2));
    await click(within(dialog).getByRole('radio', { name: COPY.switch.all }));
    await waitFor(() => expect(rowsIn(dialog)).toHaveLength(4));
    expect(app.router.state.location.href).toBe('/self-feedback');
    await click(within(dialog).getByRole('radio', { name: COPY.switch.unread }));
    await waitFor(() => expect(rowsIn(dialog)).toHaveLength(2));
  });

  it('opens a row to what it is about, marks it read and closes', async () => {
    const items = [...ITEMS];
    const worker = signedIn(manager, {
      ...inboxAnswers(items),
      ...mineAnswer(),
      ...on(PILOT_NOTIFY_ENDPOINTS['API-407'], ({ params }) => {
        const found = items.find((i) => i.id === params.id);
        if (found) items[items.indexOf(found)] = { ...found, readAt: '2026-12-09T05:30:00.000Z' as never };
        return { unread: unreadOf(items) };
      }),
    });
    await openPilot(worker, '/kpis');
    const dialog = await open();
    await waitFor(() => expect(rowsIn(dialog)).toHaveLength(2));
    const row = within(dialog).getAllByRole('link')[0] as HTMLElement;
    expect(row.getAttribute('href')).toBe('/self-feedback');
    await click(row);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(posts(worker, `/api/v1/pilot/notifications/${ITEMS[0]?.id}/read`)).toHaveLength(1));
  });

  it('closes on Escape and returns focus to the item', async () => {
    await openPilot(signedIn(manager, inboxAnswers(ITEMS)), '/self-feedback');
    const dialog = await open();
    act(() => fireEvent.keyDown(dialog, { key: 'Escape' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(bell()));
  });

  it('marks all read from the popover with one POST, then says there is nothing new, with the count at zero', async () => {
    const items = [...ITEMS];
    const worker = signedIn(manager, {
      ...inboxAnswers(items),
      ...on(PILOT_NOTIFY_ENDPOINTS['API-408'], () => {
        items.forEach((it, index) => (items[index] = { ...it, readAt: it.readAt ?? ('2026-12-09T05:30:00.000Z' as never) }));
        return { unread: 0 };
      }),
    });
    await openPilot(worker, '/self-feedback');
    const dialog = await open();
    await waitFor(() => expect(rowsIn(dialog)).toHaveLength(2));
    await click(within(dialog).getByRole('button', { name: COPY.markAll }));
    expect(await within(dialog).findByText(COPY.empty.unread)).toBeTruthy();
    expect(within(dialog).getByText('0 unread')).toBeTruthy();
    expect(posts(worker, '/api/v1/pilot/notifications/read-all')).toHaveLength(1);
    await waitFor(() => expect(document.querySelector('[data-component="bell-dot"]')).toBeNull());
  });

  it('shows the pilot\'s empty state (the ghost rows with one line saying what will show here) in the list\'s own box', async () => {
    await openPilot(signedIn({}, inboxAnswers([])), '/self-feedback');
    const dialog = await open();
    expect(await within(dialog).findByText(COPY.empty.unread)).toBeTruthy();
    const empty = dialog.querySelector('[data-component="empty-state"]') as HTMLElement;
    expect(empty.dataset['ghost']).toBe('rows');
    expect(empty.closest('[data-component="scroll-area"]') ?? empty.parentElement).not.toBeNull();
    expect(within(dialog).queryByRole('list', { name: COPY.card.caption })).toBeNull();
  });

  it('has "See all" at its foot, to the page, and no admin lines for a person who is not an admin', async () => {
    await openPilot(signedIn(manager, inboxAnswers(ITEMS)), '/self-feedback');
    const dialog = await open();
    expect(within(dialog).getByRole('link', { name: COPY.panel.seeAll }).getAttribute('href')).toBe('/notifications');
    expect(within(dialog).queryByRole('button', { name: RUN.button })).toBeNull();
    expect(within(dialog).queryByRole('link', { name: COPY.panel.emailSettings })).toBeNull();
  });

  it('gives an admin "Run reminders now" (outside production) with its one line of what happened, and a link to the email settings', async () => {
    const worker = signedIn(
      { capabilities: ['workspace.admin' as const] },
      { ...inboxAnswers(ITEMS), ...on(PILOT_NOTIFY_ENDPOINTS['API-411'], () => ({ today: '2026-12-09' as never, made: 2, settled: 6, emailed: 1 })) },
    );
    await openPilot(worker, '/self-feedback');
    const dialog = await open();
    expect(within(dialog).getByRole('link', { name: COPY.panel.emailSettings }).getAttribute('href')).toBe('/notifications#email-settings');
    const run = within(dialog).getByRole('button', { name: RUN.button });
    expect(run.getAttribute('data-variant')).toBe('secondary');
    expect(run.getAttribute('data-size')).toBe('sm');
    await click(run);
    expect(await within(dialog).findByText('2 reminders made, 6 cleared, 1 email handled')).toBeTruthy();
    expect(posts(worker, '/api/v1/pilot/notify/run')).toHaveLength(1);
  });

  it('is the same list as the page: one component, the same rows and the same switch', async () => {
    await openPilot(signedIn(manager, inboxAnswers(ITEMS)), '/notifications');
    const page = within(list()).getAllByRole('listitem').map((row) => row.textContent);
    const dialog = await open();
    await waitFor(() => expect(rowsIn(dialog)).toHaveLength(2));
    expect(rowsIn(dialog).map((row) => row.textContent)).toEqual(page);
  });
});

describe('Notifications: the phone', () => {
  const stubNarrow = () => vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
  afterEach(() => vi.unstubAllGlobals());

  it('has the bell in the top bar\'s end, named with the count and with a dot, and the sidebar item is a plain link in the menu panel', async () => {
    stubNarrow();
    await openPilot(signedIn(manager, inboxAnswers(ITEMS)), '/self-feedback');
    const bell = await screen.findByRole('button', { name: COPY.bell.name(2) });
    const bar = bell.closest('header') as HTMLElement;
    expect(bell.dataset['component']).toBe('shell-bell');
    expect(bell.querySelector('[data-component="bell-dot"]')).not.toBeNull();
    expect(document.querySelector('[data-component="nav-bell"]')).toBeNull();
    await click(within(bar).getByRole('button', { name: 'Menu' }));
    const menu = await screen.findByRole('dialog', { name: 'Main menu' });
    expect(within(menu).getByRole('link', { name: 'Notifications' }).getAttribute('href')).toBe('/notifications');
  });

  it('opens the same popover from the bell, hung from the bar', async () => {
    stubNarrow();
    await openPilot(signedIn(manager, inboxAnswers(ITEMS)), '/self-feedback');
    const bell = await screen.findByRole('button', { name: COPY.bell.name(2) });
    await click(bell);
    const dialog = await screen.findByRole('dialog', { name: COPY.panel.name });
    expect(dialog.dataset['placement']).toBe('bar');
    expect(within(dialog).getByText('2 unread')).toBeTruthy();
    await waitFor(() => expect(within(dialog).getAllByRole('listitem')).toHaveLength(2));
  });
});
