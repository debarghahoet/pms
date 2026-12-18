// A synthetic target for the area's pure tests: people by role, one active period.
import type { WsTarget } from '@pms/contracts/api';

export const target = (more: Partial<WsTarget>): WsTarget => ({
  id: '00000000-0000-4000-8000-000000000001',
  subject: { id: '00000000-0000-4000-8000-000000000002', displayName: 'Report A1', designation: null, department: null },
  setBy: { id: '00000000-0000-4000-8000-000000000003', displayName: 'Manager A' },
  metricName: 'Leads',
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
  entryCount: 2,
  lastEntryOn: '2026-12-08',
  entryDue: false,
  trend: [],
  ...more,
});

