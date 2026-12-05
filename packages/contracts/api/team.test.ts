import { describe, expect, it } from 'vitest';
import { CorrectionBody, ExitBody, JoinerBody, MoveBody, MoveDecisionBody, TEAM_ENDPOINTS, TeamChange, TeamChangeQuery } from './team.ts';

const JOINER = '3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b';
const MANAGER = '6b1d0f4e-2a3c-4b5d-8e9f-0a1b2c3d4e5f';
const RECEIVER = '9c8b7a6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const DEPARTMENT = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
/** Built at run time, on a reserved test domain, so no address is written in the file. */
const email = (local: string) => [local, 'Example.TEST'].join('@');

const joiner = { displayName: 'New Joiner A', workEmail: email('Joiner.A'), employmentType: 'employee', joinedOn: '2027-01-11' };
const move = {
  id: '0f1e2d3c-4b5a-4968-8776-655443322110',
  kind: 'move',
  state: 'requested',
  subject: { id: JOINER, displayName: 'New Joiner A' },
  requestedBy: { id: MANAGER, displayName: 'Manager B' },
  requestedByRole: 'manager',
  fromManager: { id: MANAGER, displayName: 'Manager B' },
  toManager: { id: RECEIVER, displayName: 'Manager C' },
  toDepartmentId: null,
  effectiveOn: '2027-02-01',
  expiresOn: '2027-01-25',
  reasonCode: null,
  decidedAt: null,
  appliedAt: null,
  correctedById: null,
};

describe('a joiner (API-131)', () => {
  it("takes the person's facts, lower-casing the work email for person.work_email", () => {
    const body = JoinerBody.parse({ ...joiner, designation: 'Engineer', departmentId: DEPARTMENT, managerId: MANAGER });
    expect(body.workEmail).toBe(email('Joiner.A').toLowerCase());
  });

  it("refuses an unknown employment type, a missing joining date and keys outside the schema", () => {
    expect(JoinerBody.safeParse({ ...joiner, employmentType: 'unknown' }).success).toBe(false);
    expect(JoinerBody.safeParse({ ...joiner, joinedOn: undefined }).success).toBe(false);
    expect(JoinerBody.safeParse({ ...joiner, status: 'active' }).success).toBe(false);
    expect(JoinerBody.safeParse({ ...joiner, workEmail: 'Joiner.A' }).success).toBe(false);
  });
});

describe('notice, exit and moves (API-132 to API-137)', () => {
  it('needs a reason for an exit, and a receiver and a date for a move', () => {
    expect(ExitBody.safeParse({ effectiveOn: '2027-03-31' }).success).toBe(false);
    expect(ExitBody.safeParse({ effectiveOn: '2027-03-31', reasonCode: 'resigned' }).success).toBe(true);
    expect(MoveBody.safeParse({ toManagerId: RECEIVER, effectiveOn: '2027-02-01' }).success).toBe(true);
    expect(MoveBody.safeParse({ effectiveOn: '2027-02-01' }).success).toBe(false);
  });

  it('lets the receiver only accept or decline (D50)', () => {
    expect(MoveDecisionBody.safeParse({ decision: 'accept' }).success).toBe(true);
    expect(MoveDecisionBody.safeParse({ decision: 'approve' }).success).toBe(false);
  });
});

describe('an HR correction (API-139)', () => {
  const correction = { effectiveOn: '2027-01-04', reasonCode: 'wrong_manager', changes: { managerId: RECEIVER } };

  it('changes what a team change records, with a reason', () => {
    expect(CorrectionBody.safeParse(correction).success).toBe(true);
    expect(CorrectionBody.safeParse({ ...correction, reasonCode: undefined }).success).toBe(false);
  });

  it('refuses an empty correction at changes, and fields the schema records elsewhere', () => {
    const empty = CorrectionBody.safeParse({ ...correction, changes: {} });
    expect(empty.error?.issues.map((i) => i.path)).toEqual([['changes']]);
    expect(CorrectionBody.safeParse({ ...correction, changes: { status: 'exited' } }).success).toBe(false);
    expect(CorrectionBody.safeParse({ ...correction, changes: { workEmail: email('joiner.b') } }).success).toBe(false);
  });
});

describe('the HR feed (API-138)', () => {
  it('pages 50 at a time by default, up to 100', () => {
    expect(TeamChangeQuery.parse({})).toEqual({ limit: 50 });
    expect(TeamChangeQuery.parse({ limit: '100', role: 'receiver', state: 'requested' })).toEqual({ limit: 100, role: 'receiver', state: 'requested' });
    for (const limit of ['0', '101', '5.5', 'ten']) expect(TeamChangeQuery.safeParse({ limit }).success, limit).toBe(false);
    expect(TeamChangeQuery.safeParse({ role: 'hr' }).success).toBe(false);
    expect(TeamChangeQuery.safeParse({ sort: 'name' }).success).toBe(false);
  });

  it('lists team changes as metadata, every field present', () => {
    const response = TEAM_ENDPOINTS['API-138'].response;
    expect(response.safeParse({ items: [move], nextCursor: null }).success).toBe(true);
    expect(TeamChange.safeParse({ ...move, toManager: undefined }).success).toBe(false);
    expect(TeamChange.safeParse({ ...move, detailsJson: '{}' }).success).toBe(false);
  });
});
