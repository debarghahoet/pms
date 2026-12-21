// Fixtures the KPI screens' tests share: a person's KPIs as the API answers them, on 9 December 2026, and the fake Worker's answers.
import { PILOT_KPI_ENDPOINTS, PILOT_LEVELS, type PilotKpi, type PilotKpiView } from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { mountAnnouncer, unmountAnnouncer } from '../../testing/app.ts';
import { fakeId, on, wsPerson } from '../../testing/fakeWorker.ts';

export const AT = '2026-12-02T05:30:00.000Z';
export const MANAGER = { id: fakeId(1), displayName: 'Tech Manager A' };
export const ENGINEER = wsPerson(2, 'Tech Engineer A', { designation: 'Engineer' });

export const kpi = (n: number, title: string, more: Partial<PilotKpi> = {}): PilotKpi => ({
  id: fakeId(100 + n),
  title,
  description: '',
  origin: 'assigned',
  state: 'active',
  period: 'monthly',
  checkin: 'monthly',
  createdBy: MANAGER,
  createdAt: '2026-10-01T05:30:00.000Z',
  closedAt: null,
  version: 1,
  canEdit: false,
  canDelete: false,
  notes: [],
  ratings: [],
  ratingOpen: ['2026-11', '2026-12'],
  ...more,
});

export const viewOf = (more: Partial<PilotKpiView> = {}): PilotKpiView => ({
  person: ENGINEER,
  window: { current: '2026-12', previous: '2026-11' },
  levels: PILOT_LEVELS.map((l) => ({ level: l.level, label: l.label })),
  today: '2026-12-09',
  defaultPeriod: 'monthly',
  defaultCheckin: 'monthly',
  isSelf: true,
  canAssign: false,
  canRate: false,
  assigned: [],
  own: [],
  ...more,
});

export const MINE = viewOf({
  assigned: [
    kpi(1, 'Ship the payments retry service', { notes: [
        { month: '2026-12', comment: 'Shipped, with the runbook.', at: AT },
        { month: '2026-11', comment: 'Went well.', at: AT },
      ], ratings: [{ periodId: '2026-11', level: 4, comment: 'Excellent delivery.', by: MANAGER, at: AT }] }),
    kpi(2, 'Keep review turnaround under a day', { period: 'quarterly', ratingOpen: ['2026-Q4'] }),
  ],
  own: [kpi(3, 'Write the migration guide', { origin: 'own', createdBy: { id: ENGINEER.id, displayName: ENGINEER.displayName }, canEdit: true, canDelete: true, description: 'Covers the new billing tables.' })],
});

export const mineOf = (view: PilotKpiView = MINE) => on(PILOT_KPI_ENDPOINTS['API-370'], () => view);

/** The hooks every KPI test file has: fake timers that still advance, the live announcer, a clean page after. */
export function useKpiTestSetup(): void {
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
