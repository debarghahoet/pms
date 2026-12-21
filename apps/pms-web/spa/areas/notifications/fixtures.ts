// Test only: the fake Worker's answers for the inbox, and the helpers the page and bell tests share. People are roles; no item holds a name or text.
import { PILOT_NOTIFY_ENDPOINTS, type PilotNotification, type PilotNotificationKind, type PilotNotificationList } from '@pms/contracts/api';
import { addMs, type IsoInstant } from '@pms/platform/time';
import { toast } from '@pms/ui';
import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { type FakeWorker, fakeId, on } from '../../testing/fakeWorker.ts';

/** The moment the tests are set at (IST 09 Dec, 11:00). */
export const NOW_ISO = '2026-12-09T05:30:00.000Z';
const minutesAgo = (m: number): string => addMs(NOW_ISO as IsoInstant, -m * 60_000);

/** An item as API-405 gives it, made `ago` minutes before NOW; unread, not done, with a deadline for a reminder. */
export function item(n: number, kind: PilotNotificationKind, ago: number, patch: Partial<PilotNotification> = {}): PilotNotification {
  const reminder = kind !== 'self_feedback_asked';
  const rating = kind === 'rating_due' || kind === 'rating_last_call';
  const checkin = kind === 'checkin_due' || kind === 'checkin_last_call';
  return {
    id: fakeId(500 + n),
    kind,
    createdAt: minutesAgo(ago) as PilotNotification['createdAt'],
    readAt: null,
    doneAt: null,
    done: false,
    dueOn: reminder ? ('2026-12-31' as PilotNotification['dueOn']) : null,
    href: rating ? '/team' : checkin ? '/kpis' : '/self-feedback',
    count: reminder ? 3 : 0,
    periodId: rating ? '2026-11' : null,
    month: checkin ? '2026-11' : null,
    ...patch,
  };
}

/** The unread view of a list: what API-406 counts. */
export const unreadOf = (items: readonly PilotNotification[]): number => items.filter((i) => i.readAt === null && !i.done).length;

/** The inbox's reads, from a list that a test may change: API-405 and API-406 answer from it. */
export function inboxAnswers(items: PilotNotification[]) {
  return {
    ...on(PILOT_NOTIFY_ENDPOINTS['API-405'], (): PilotNotificationList => ({ items, unread: unreadOf(items) })),
    ...on(PILOT_NOTIFY_ENDPOINTS['API-406'], () => ({ unread: unreadOf(items) })),
  };
}

export const posts = (worker: FakeWorker, path: string) => worker.requests.filter((request) => request.init.method === 'POST' && request.url.split('?')[0] === path);

export function useNotificationsTestSetup(): void {
  beforeAll(async () => {
    await import('./pages.tsx');
  });
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: Date.parse(NOW_ISO) });
    mountAnnouncer();
  });
  afterEach(() => {
    cleanup();
    toast.clear();
    unmountAnnouncer();
    document.title = '';
    vi.useRealTimers();
  });
}

/** The pilot app at `path`, once the page has stopped being a skeleton. */
export async function openPilot(worker: FakeWorker, path: string) {
  const app = await openApp(path, worker, 'pilot');
  await waitFor(() => {
    if (document.querySelector('main [aria-busy="true"]') !== null) throw new Error('still loading');
  });
  return app;
}
