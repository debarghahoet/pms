// Fixtures and helpers the people area's tests share (docs/dev/workspace-ui.md, "Testing with the fake"): synthetic people
// named by role, departments, and the fake Worker's answers for the area's reads.
import {
  WS_PEOPLE_ENDPOINTS,
  type WsPeopleAdminRow,
  type WsPeopleCard,
  type WsPeopleDepartment,
} from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, vi } from 'vitest';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { fakeId, on, type FakeWorker } from '../../testing/fakeWorker.ts';
import { preloadAdmin, preloadPerson } from './lazy.ts';

/**
 * The hooks every people test file has: the area's chunks (the page, and the lazy parts an admin uses) are imported
 * before the first test, so a slow first import never times one out; fake timers that still advance, the live
 * announcer, and a clean page after.
 */
export function usePeopleTestSetup(): void {
  beforeAll(async () => {
    await import('./pages.tsx');
    await Promise.all([preloadPerson(), preloadAdmin()]);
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
}

export const ADMIN = { capabilities: ['workspace.admin' as const] };
export const AT = '2026-12-01T05:30:00.000Z';
export const TECH = { id: fakeId(900), name: 'Technology' };
export const OPS = { id: fakeId(901), name: 'Operations' };

export const DEPARTMENTS: WsPeopleDepartment[] = [
  { id: TECH.id, name: TECH.name, parent: null, head: null, peopleCount: 2 },
  { id: OPS.id, name: OPS.name, parent: null, head: { id: fakeId(1), displayName: 'Tech Manager A' }, peopleCount: 1 },
];

export const card = (n: number, displayName: string, more: Partial<WsPeopleCard> = {}): WsPeopleCard => ({
  id: fakeId(n),
  displayName,
  designation: 'Engineer',
  department: TECH,
  manager: { id: fakeId(1), displayName: 'Tech Manager A' },
  ...more,
});

export const adminRow = (n: number, displayName: string, more: Partial<WsPeopleAdminRow> = {}): WsPeopleAdminRow => ({
  id: fakeId(n),
  displayName,
  pmsEmployeeId: `PMS-${String(n).padStart(5, '0')}`,
  companyCode: null,
  workEmail: `${displayName.toLowerCase().replaceAll(' ', '.')}@synthetic.example`,
  designation: 'Engineer',
  department: TECH,
  manager: { id: fakeId(1), displayName: 'Tech Manager A' },
  employmentType: 'employee',
  joinedOn: '2026-11-02',
  exitedOn: null,
  state: 'active',
  isAdmin: false,
  invitation: null,
  ...more,
});

export const PEOPLE_CARDS = [card(1, 'Tech Manager A', { designation: 'Engineering manager', manager: null }), card(2, 'Tech Engineer A'), card(3, 'Tech Engineer B', { department: null, designation: null })];
export const ROSTER = [
  adminRow(1, 'Tech Manager A', { isAdmin: true }),
  adminRow(2, 'Tech Engineer A', { state: 'invited', invitation: { sendState: 'not_configured', invitedAt: AT, lastSentAt: null } }),
  adminRow(3, 'Tech Engineer B', { state: 'deactivated', exitedOn: '2026-12-01' }),
];

export const directoryOf = (items: WsPeopleCard[], onRead?: (q: string | undefined) => void) =>
  on(WS_PEOPLE_ENDPOINTS['API-300'], ({ query }) => {
    onRead?.(query.q);
    const shown = query.q === undefined ? items : items.filter((p) => p.displayName.toLowerCase().includes(query.q?.toLowerCase() ?? ''));
    return { items: shown, total: shown.length };
  });
export const departmentsOf = (items: WsPeopleDepartment[] = DEPARTMENTS) => on(WS_PEOPLE_ENDPOINTS['API-301'], () => ({ items }));
export const rosterOf = (items: WsPeopleAdminRow[]) =>
  on(WS_PEOPLE_ENDPOINTS['API-302'], ({ query }) => {
    const shown = query.state === undefined ? items : items.filter((p) => p.state === query.state);
    const count = (state: string) => items.filter((p) => p.state === state).length;
    return { items: shown, total: shown.length, counts: { all: items.length, invited: count('invited'), active: count('active'), deactivated: count('deactivated') } };
  });

export const main = () => screen.getByRole('main');
export const press = (name: string | RegExp) => act(() => fireEvent.click(screen.getByRole('button', { name })));
export const reads = (worker: FakeWorker, path: string) => worker.calls.filter((call) => call.startsWith(`GET ${path}`)).length;
export const posts = (worker: FakeWorker, path: string) => worker.requests.filter((request) => request.init.method === 'POST' && request.url === path);

/** `openApp` at `path`, once the table's first rows are in. */
export async function open(path: string, worker: FakeWorker, firstRow = 'Tech Engineer A') {
  const app = await openApp(path, worker);
  await waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());
  await screen.findAllByText(firstRow, { exact: false }); // the same name may also be a drawer's title; an empty card's line is a title and a sentence
  return app;
}
