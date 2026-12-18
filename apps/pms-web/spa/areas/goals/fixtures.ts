// What the goals tests share: the people, a goal, a list and a goal's detail as the API answers them, the hooks every test
// file of the area needs, and the few helpers that open the page and press a button. Every person is a role label.
import {
  WS_OKR_ENDPOINTS,
  type WsOkrContext,
  type WsOkrKeyResult,
  type WsOkrList,
  type WsOkrObjectiveDetail,
  type WsOkrObjectiveRow,
  type WsOkrObjectiveSummary,
  type WsOkrRowCan,
} from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, vi } from 'vitest';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { type FakeWorker, SESSION, fakeId, on, signedIn } from '../../testing/fakeWorker.ts';

/** Registers the area's chunk and what every test cleans up. Call it once at the top of a test file. */
export function installAreaHooks(): void {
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
}

export const ME = { id: SESSION.person.id, displayName: SESSION.person.displayName };
export const REPORT = { id: fakeId(9), displayName: 'Report A1' };
export const AT = '2026-12-01T05:30:00.000Z';

/** What the signed-in person may do with a goal of their own, as the API's list row says it (rules in modules/workspace/okr/data.ts `rowCan`). */
export const canOfOwn = (g: Pick<WsOkrObjectiveSummary, 'state' | 'approvalState'>): WsOkrRowCan => ({
  edit: (g.state === 'draft' && g.approvalState !== 'submitted') || g.state === 'active',
  submit: g.state === 'draft' && (g.approvalState === 'draft' || g.approvalState === 'returned'),
  decide: false,
  changeState: g.state === 'draft' || g.state === 'active' || g.state === 'closed',
});

export const goal = (n: number, more: Partial<WsOkrObjectiveRow> = {}): WsOkrObjectiveRow => {
  const base: WsOkrObjectiveSummary = {
    id: fakeId(n),
    level: 'individual',
    orgUnit: null,
    team: null,
    owner: ME,
    parentId: null,
    title: `Goal ${n}`,
    periodKey: '2026-Q4',
    periodFrom: '2026-10-01',
    periodTo: '2026-12-31',
    state: 'active',
    status: 'on_track',
    weight: 50,
    approvalState: 'approved',
    decisionNote: null,
    progress: 40,
    keyResultCount: 1,
    childCount: 0,
    updatedAt: AT,
    ...more,
  };
  return { ...base, can: more.can ?? canOfOwn(base) };
};

export const listOf = (items: WsOkrObjectiveRow[], more: Partial<WsOkrList> = {}): WsOkrList => ({
  periodKey: '2026-Q4',
  items,
  truncated: false,
  summary: {
    total: items.length,
    onTrack: items.filter((i) => i.status === 'on_track').length,
    atRisk: items.filter((i) => i.status === 'at_risk').length,
    offTrack: items.filter((i) => i.status === 'off_track').length,
    averageProgress: items.length === 0 ? 0 : Math.round(items.reduce((sum, i) => sum + i.progress, 0) / items.length),
    weightTotal: 50,
  },
  previous: { total: 2, averageProgress: 30 },
  weekly: {
    weeks: ['2026-11-18', '2026-11-25', '2026-12-02', '2026-12-09'],
    all: [20, 30, 38, 45],
    onTrack: [30, 40, 50, 60],
    atRisk: [10, 15, 20, 25],
    offTrack: [null, 5, 8, 10],
    waiting: [0, 1, 1, 0],
  },
  ...more,
});

export const CONTEXT: WsOkrContext = {
  today: '2026-12-09',
  currentPeriodKey: '2026-Q4',
  periods: [
    { key: '2026-Q3', from: '2026-07-01', to: '2026-09-30' },
    { key: '2026-Q4', from: '2026-10-01', to: '2026-12-31' },
    { key: '2027-Q1', from: '2027-01-01', to: '2027-03-31' },
  ],
  departments: [],
  me: { departmentId: null, managerIds: [] },
  can: { company: false, department: false, assign: false },
};

export const KR: WsOkrKeyResult = {
  id: fakeId(40),
  objectiveId: fakeId(1),
  title: 'Invoices on the new service',
  metric: 'number',
  unit: 'invoices',
  startValue: 0,
  targetValue: 200_000_000,
  currentValue: 100_000_000,
  weight: 1000,
  owner: ME,
  dueOn: '2026-12-15',
  progress: 50,
  status: 'at_risk',
  lastUpdatedAt: AT,
  canUpdate: true,
};

/** The goal as its own read gives it: the summary, without the row's `can` (the read has its own). */
const summaryOf = (row: WsOkrObjectiveSummary | WsOkrObjectiveRow): WsOkrObjectiveSummary => {
  const copy: Record<string, unknown> = { ...row };
  delete copy.can;
  return copy as WsOkrObjectiveSummary;
};

export const detailOf = (row: WsOkrObjectiveSummary | WsOkrObjectiveRow, more: Partial<WsOkrObjectiveDetail> = {}): WsOkrObjectiveDetail => ({
  objective: { ...summaryOf(row), description: 'Move billing to the new service.', createdBy: ME, createdAt: AT, submittedAt: null, decidedAt: null, decidedBy: null },
  keyResults: [KR],
  targets: [],
  targetCount: 0,
  parent: null,
  ancestors: [],
  children: [],
  weight: { assigned: 50, remaining: 50 },
  can: { edit: true, submit: false, decide: false, changeState: true, addKeyResult: true, alignChild: false },
  ...more,
});

/** `/goals` once its list has loaded (the skeleton, if it showed, is gone). */
export async function openGoals(worker: FakeWorker, path = '/goals') {
  const app = await openApp(path, worker);
  await waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());
  return app;
}

export const press = (name: string | RegExp) => act(() => fireEvent.click(screen.getByRole('button', { name })));
export const typeInto = (field: HTMLElement, value: string) => {
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};

export const reads = (worker: FakeWorker) => worker.calls.filter((call) => call.startsWith('GET /api/v1/goals/objectives?'));

/** A worker that keeps one goal's key result in memory, so a progress update is seen by the next read. */
export function withDetail(extra: Record<string, ReturnType<typeof on>[string]> = {}, can: Partial<WsOkrObjectiveDetail['can']> = {}) {
  const summary = goal(1, { title: 'Ship the billing rewrite' });
  const kr = { ...KR };
  const posted: unknown[] = [];
  const worker = signedIn(
    {},
    {
      ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf([summary])),
      ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT),
      ...on(WS_OKR_ENDPOINTS['API-202'], () => detailOf(summary, { keyResults: [kr], can: { ...detailOf(summary).can, ...can } })),
      ...on(WS_OKR_ENDPOINTS['API-211'], () => ({ items: [] })),
      ...on(WS_OKR_ENDPOINTS['API-212'], () => ({ items: [] })),
      ...on(WS_OKR_ENDPOINTS['API-215'], () => ({ items: [] })),
      ...on(WS_OKR_ENDPOINTS['API-210'], ({ body }) => {
        posted.push(body);
        if (body) {
          kr.currentValue = body.value;
          kr.progress = Math.round((body.value / kr.targetValue) * 100);
          kr.status = body.status;
        }
        return { id: kr.id };
      }),
      ...extra,
    },
  );
  return { worker, posted };
}
