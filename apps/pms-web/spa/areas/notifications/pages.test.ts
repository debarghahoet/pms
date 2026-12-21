// @vitest-environment happy-dom
// The Notifications page and the bell on the fake Worker, in the pilot's app: the unread and all views, an item's sentence and state, opening an item
// (marks it read), "Mark all read", the empty and failed states, and the bell in the top bar (its count and its name, "9+", re-read on a route change).
import { PILOT_NOTIFY_ENDPOINTS } from '@pms/contracts/api';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { openApp } from '../../testing/app.ts';
import { apiError, on, signedIn } from '../../testing/fakeWorker.ts';
import { mineAnswer } from '../self-feedback/fixtures.ts';
import { NOTIFICATIONS as COPY } from './copy.ts';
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
  const bell = () => document.querySelector('[data-component="shell-bell"]') as HTMLElement | null;
  const badge = () => document.querySelector('[data-component="shell-bell-badge"]');

  it('is the last control in the top bar of a pilot page, named with the count, with the count in its badge', async () => {
    await openPilot(signedIn(manager, inboxAnswers(ITEMS)), '/self-feedback');
    await waitFor(() => expect(bell()?.getAttribute('aria-label')).toBe(COPY.bell.name(2)));
    expect(bell()?.getAttribute('href')).toBe('/notifications');
    expect(badge()?.textContent).toBe('2');
    expect(bell()?.closest('header')).not.toBeNull();
  });

  it('is named plainly, with no badge, when nothing is unread', async () => {
    await openPilot(signedIn({}, inboxAnswers([ITEMS[2]!])), '/self-feedback');
    await waitFor(() => expect(bell()).not.toBeNull());
    expect(bell()?.getAttribute('aria-label')).toBe('Notifications');
    expect(badge()).toBeNull();
  });

  it('reads 9+ above nine', async () => {
    const many = Array.from({ length: 12 }, (_, n) => item(10 + n, 'checkin_due', n + 1));
    await openPilot(signedIn({}, inboxAnswers(many)), '/self-feedback');
    await waitFor(() => expect(badge()?.textContent).toBe('9+'));
    expect(bell()?.getAttribute('aria-label')).toBe(COPY.bell.name(12));
  });

  it('shows no badge when the count could not be read, and does not break the page', async () => {
    await openPilot(signedIn({}, { ...mineAnswer(), ...on(PILOT_NOTIFY_ENDPOINTS['API-406'], () => apiError('INTERNAL', 500)) }), '/self-feedback');
    await waitFor(() => expect(bell()).not.toBeNull());
    expect(badge()).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Self feedback' })).toBeTruthy();
  });

  it('reads the count again on every route change', async () => {
    let unread = 1;
    const worker = signedIn({}, { ...mineAnswer(), ...on(PILOT_NOTIFY_ENDPOINTS['API-406'], () => ({ unread })), ...on(PILOT_NOTIFY_ENDPOINTS['API-405'], () => ({ items: [], unread })) });
    const app = await openPilot(worker, '/self-feedback');
    await waitFor(() => expect(badge()?.textContent).toBe('1'));
    unread = 4;
    await app.go('/notifications');
    await waitFor(() => expect(badge()?.textContent).toBe('4'));
  });

  it('is not in the full product', async () => {
    const worker = signedIn({}, inboxAnswers([]));
    await openApp('/home', worker, 'full');
    expect(bell()).toBeNull();
    expect(worker.calls.filter((call) => call.includes('/notifications'))).toEqual([]);
  });
});
