// What the one-on-ones tests share: the people, the days, a meeting and a list as the API answers them, and the hooks that
// every test file of the area needs. Every person is a role label.
import { type WsMeetingFigures, type WsMeetingList, type WsMeetingSummary } from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, vi } from 'vitest';
import '../../../../../packages/ui/src/testing/documentInstanceof.ts';
import { istDateOf, istToday } from '../../format.ts';
import { mountAnnouncer, unmountAnnouncer } from '../../testing/app.ts';
import { SESSION, fakeId, wsPerson } from '../../testing/fakeWorker.ts';

/** Registers the area's chunk and what every test cleans up. Call it once at the top of a test file. */
export function installAreaHooks(): void {
  beforeAll(async () => {
    await import('./pages.tsx');
  });
  beforeEach(() => {
    mountAnnouncer();
  });
  afterEach(() => {
    cleanup();
    unmountAnnouncer();
    toast.clear();
    document.title = '';
    vi.useRealTimers();
  });
}

export const TODAY = istToday();
export const MEMBER = { id: SESSION.person.id, displayName: SESSION.person.displayName, designation: null, department: null };
export const MANAGER = wsPerson(1, 'Tech Manager A', { designation: 'Engineering manager' });
export const DAY = (offset: number): string => istDateOf(Date.parse(`${TODAY}T00:00:00Z`) + offset * 86_400_000);

export const meeting = (n: number, more: Partial<WsMeetingSummary> = {}): WsMeetingSummary => ({
  id: fakeId(100 + n),
  organizer: MANAGER,
  participant: MEMBER,
  scheduledOn: DAY(n),
  startTime: null,
  cadence: 'none',
  state: 'scheduled',
  completedAt: null,
  access: 'participant',
  open: { talkingPoints: 0, actionItems: 0 },
  ...more,
});

const FIGURES: WsMeetingFigures = { next: null, upcoming: 0, openActionItems: 0, overdueActionItems: 0, completedLast30: 0, completedPrevious30: 0 };
export const list = (items: WsMeetingSummary[], figures: Partial<WsMeetingFigures> = {}): WsMeetingList => ({
  items,
  hasMore: false,
  figures: { ...FIGURES, upcoming: items.length, ...figures },
});

export const reads = (worker: { calls: string[] }, path = 'GET /api/v1/one-on-ones') => worker.calls.filter((call) => call.startsWith(path));
export const press = (name: string | RegExp) => act(() => fireEvent.click(screen.getByRole('button', { name })));
export const waitSettled = () => waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());
