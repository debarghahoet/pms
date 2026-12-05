import { describe, expect, it } from 'vitest';
import { CYCLE_ENDPOINTS, Cycle, CycleDatesBody, CycleDetail, CycleQuery, PauseExtendBody, PeriodKey, RosterRow, WaiverBody, WaiverReopenBody } from './cycles.ts';

const CYCLE = '3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b';
const PERSON = '6b1d0f4e-2a3c-4b5d-8e9f-0a1b2c3d4e5f';
const ASSIGNMENT = '9c8b7a6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const WINDOW = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const PROGRAMME = '0f1e2d3c-4b5a-4968-8776-655443322110';

const row = {
  id: CYCLE,
  programme: { id: PROGRAMME, title: 'Monthly check-ins' },
  kind: 'checkin',
  periodKey: '2027-03',
  periodFrom: '2027-03-01',
  periodTo: '2027-03-31',
  state: 'scheduled',
  releaseOn: null,
  rosterFrozenAt: null,
  needsExtension: false,
};
const scheduled = {
  ...row,
  windows: [
    { id: WINDOW, key: 'main', state: 'scheduled', openAt: '2027-02-28T18:30:00.000Z', dueAt: '2027-03-31T18:29:59.999Z', graceUntil: '2027-04-05T18:29:59.999Z', closeAt: '2027-04-05T18:29:59.999Z' },
  ],
  departmentHeadReview: null,
  rosterCounts: { people: 39, components: [{ key: 'monthly_checkin', eligible: 37, waived: 2 }] },
  checklist: [
    { item: 'guide_published', ok: true, count: null },
    { item: 'no_blocking_data_issues', ok: false, count: 1 },
    { item: 'reviewers_resolved', ok: true, count: 0 },
  ],
};

describe('cycles (API-055 to API-061)', () => {
  it('lists cycles as rows, without the windows, counts and checklist that only API-056 computes', () => {
    expect(CYCLE_ENDPOINTS['API-055'].response.safeParse({ items: [row], nextCursor: 'AAEC' }).success).toBe(true);
    expect(Cycle.safeParse(scheduled).success).toBe(false);
    expect(Cycle.safeParse({ ...row, state: 'running' }).success).toBe(false);
  });

  it("shows one cycle with SCR-14's windows, checklist and roster counts", () => {
    expect(CycleDetail.safeParse(scheduled).success).toBe(true);
    for (const id of ['API-056', 'API-057', 'API-058', 'API-061'] as const) expect(CYCLE_ENDPOINTS[id].response, id).toBe(CycleDetail);
    expect(CycleDetail.safeParse({ ...scheduled, checklist: undefined }).success).toBe(false);
  });

  it('keys periods as CFG-009 and 08 §3.7 name them', () => {
    for (const key of ['2027-01', 'FY2026', 'FY2026-Q4', 'FY2026-H1', '2027-W03']) expect(PeriodKey.safeParse(key).success, key).toBe(true);
    for (const key of ['2027-13', 'FY26', 'FY2026-Q5', '2027-W54', '2027']) expect(PeriodKey.safeParse(key).success, key).toBe(false);
  });

  it('filters by programme, state and kind', () => {
    expect(CycleQuery.parse({ programme: PROGRAMME, state: 'open', kind: 'goals' })).toEqual({ programme: PROGRAMME, state: 'open', kind: 'goals', limit: 50 });
    expect(CycleQuery.safeParse({ programme: 'tech' }).success).toBe(false);
  });

  it('edits dates with a reason: a window changes at least one date, each window once', () => {
    const due = { key: 'main', dueAt: '2027-04-02T18:29:59.999Z' };
    expect(CycleDatesBody.safeParse({ windows: [due], reasonCode: 'pause_recovery' }).success).toBe(true);
    expect(CycleDatesBody.safeParse({ releaseOn: '2027-10-20', reasonCode: 'calendar' }).success).toBe(true);
    expect(CycleDatesBody.safeParse({ windows: [due] }).success).toBe(false);
    expect(CycleDatesBody.safeParse({ windows: [{ key: 'main' }], reasonCode: 'calendar' }).success).toBe(false);
    expect(CycleDatesBody.safeParse({ windows: [due, due], reasonCode: 'calendar' }).success).toBe(false);
    const nothing = CycleDatesBody.safeParse({ reasonCode: 'calendar' });
    expect(nothing.error?.issues.map((i) => i.path)).toEqual([['windows']]);
  });

  it('extends windows after a pause, each window once', () => {
    const window = { id: WINDOW, dueAt: '2027-04-02T18:29:59.999Z', closeAt: '2027-04-07T18:29:59.999Z' };
    expect(PauseExtendBody.safeParse({ windows: [window], reasonCode: 'pause_recovery' }).success).toBe(true);
    expect(PauseExtendBody.safeParse({ windows: [], reasonCode: 'pause_recovery' }).success).toBe(false);
    expect(PauseExtendBody.safeParse({ windows: [window, window], reasonCode: 'pause_recovery' }).success).toBe(false);
  });

  it('shares the cycle path between reading and editing dates', () => {
    expect(CYCLE_ENDPOINTS['API-056'].path).toBe(CYCLE_ENDPOINTS['API-058'].path);
    expect([CYCLE_ENDPOINTS['API-056'].method, CYCLE_ENDPOINTS['API-058'].method]).toEqual(['GET', 'PATCH']);
  });
});

describe('waivers (API-034, API-035)', () => {
  it('waives an assignment, or every open assignment of a person in a cycle', () => {
    expect(WaiverBody.safeParse({ assignmentId: ASSIGNMENT, reasonCode: 'leave' }).success).toBe(true);
    expect(WaiverBody.safeParse({ cycleId: CYCLE, personId: PERSON, reasonCode: 'on_notice' }).success).toBe(true);
  });

  it('refuses both targets or neither, each at its own path', () => {
    const both = WaiverBody.safeParse({ assignmentId: ASSIGNMENT, cycleId: CYCLE, personId: PERSON, reasonCode: 'leave' });
    expect(both.error?.issues.map((i) => i.path)).toEqual([['assignmentId']]);
    const neither = WaiverBody.safeParse({ reasonCode: 'leave' });
    expect(neither.error?.issues.map((i) => i.path)).toEqual([['cycleId'], ['personId']]);
    expect(WaiverBody.safeParse({ cycleId: CYCLE, reasonCode: 'leave' }).success).toBe(false);
  });

  it("takes the reason category from the waiver list, and leaves 'other' without a note to the guard (REASON_REQUIRED)", () => {
    expect(WaiverBody.safeParse({ assignmentId: ASSIGNMENT, reasonCode: 'holiday' }).success).toBe(false);
    expect(WaiverBody.safeParse({ assignmentId: ASSIGNMENT, reasonCode: 'other' }).success).toBe(true);
  });

  it('reopens with a reason and a close date', () => {
    expect(WaiverReopenBody.safeParse({ reasonCode: 'waived_in_error', closeOn: '2027-04-09' }).success).toBe(true);
    expect(WaiverReopenBody.safeParse({ reasonCode: 'waived_in_error' }).success).toBe(false);
  });
});

describe('the roster (API-033)', () => {
  const row = {
    person: { id: PERSON, displayName: 'Engineer C' },
    department: { id: PROGRAMME, name: 'Engineering' },
    primaryManager: { id: ASSIGNMENT, displayName: 'Manager B' },
    reviewer: { id: ASSIGNMENT, displayName: 'Manager B' },
    reviewerOverride: false,
    joinedOn: '2026-11-02',
    tenureDays: 119,
    eligibility: 'eligible',
    profileKey: null,
    addedAfterFreeze: false,
    assignments: [{ id: ASSIGNMENT, componentKey: 'monthly_checkin', kind: 'checkin', state: 'waived', dueAt: '2027-03-31T18:29:59.999Z', closeAt: '2027-04-05T18:29:59.999Z' }],
    waivers: [{ id: WINDOW, componentKey: '*', state: 'active', reason: { code: 'leave', note: null } }],
  };

  it("shows HR the waiver's reason, and the programme owner the same row without it", () => {
    expect(RosterRow.safeParse(row).success).toBe(true);
    const withoutReason = { ...row, waivers: [{ id: WINDOW, componentKey: '*', state: 'active' }] };
    expect(RosterRow.safeParse(withoutReason).success).toBe(true);
  });

  it('filters by assignment state and eligibility', () => {
    const query = CYCLE_ENDPOINTS['API-033'].query;
    expect(query.safeParse({ state: 'missed', eligibility: 'conversation_only' }).success).toBe(true);
    expect(query.safeParse({ state: 'late' }).success).toBe(false);
  });
});
