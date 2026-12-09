// The facts statements' rows are checked before anything decides on them (08 §6.3): a malformed row is a bug, never
// a decision. The SQL itself runs against the schema in apps/pms-web/src/policy-facts.worker.test.ts.
import { describe, expect, it } from 'vitest';
import type { IsoInstant } from '@pms/platform/time';
import { capabilityFacts, capabilityQuery } from './capabilities.ts';
import { relationshipFacts, relationshipQuery } from './facts.ts';

const ROW = {
  is_primary_manager: 1,
  is_skip_level: 0,
  is_department_head: 0,
  is_assigned_reviewer: 1,
  delegation_covers_from: null,
  department_id: 'department-tech',
  joined_on: '2025-04-01',
};

describe('relationshipFacts', () => {
  it('reads a row into relationships, the delegation, the department and the joining date', () => {
    expect(relationshipFacts(ROW)).toEqual({
      rels: new Set(['primary_manager', 'assigned_reviewer']),
      delegationCoversFrom: null,
      subjectDepartmentId: 'department-tech',
      currentPeriodFrom: '2025-04-01',
    });
    const delegate = relationshipFacts({ ...ROW, is_primary_manager: 0, is_assigned_reviewer: 0, delegation_covers_from: '2026-11-01' });
    expect(delegate.rels).toEqual(new Set(['delegate']));
    expect(delegate.delegationCoversFrom).toBe('2026-11-01');
    expect(relationshipFacts({ ...ROW, department_id: null, joined_on: null })).toMatchObject({ subjectDepartmentId: null, currentPeriodFrom: null });
  });

  it.each([
    ['no row', undefined],
    ['a flag that is not 0 or 1', { ...ROW, is_skip_level: 2 }],
    ['a missing flag', { ...ROW, is_department_head: undefined }],
    ['a covers_from that is not a date', { ...ROW, delegation_covers_from: '2026-11' }],
    ['a joining date that is not a date', { ...ROW, joined_on: 20250401 }],
    ['a department that is not an id', { ...ROW, department_id: 7 }],
  ])('fails INTERNAL on %s', (_label, row) => {
    expect(() => relationshipFacts(row)).toThrow(expect.objectContaining({ code: 'INTERNAL', reason: 'policy_facts_invalid' }));
  });

  it("binds the principal, the subject and the request's IST date", () => {
    // 20:00 UTC on the 4th is the 5th in IST
    const q = relationshipQuery('me', 'them', '2026-12-04T20:00:00.000Z' as IsoInstant);
    expect(q.params).toEqual({ me: 'me', s: 'them', today: '2026-12-05' });
  });
});

describe('capabilityFacts', () => {
  const FLAGS = {
    has_reports: 1,
    is_skip_level: 0,
    is_department_head: 0,
    is_delegate: 0,
    has_reviewees: 1,
    has_goal_reviewees: 0,
    in_goals: 1,
    move_waiting: 0,
    has_checkin_work: 1,
  };

  it('reads a row of flags', () => {
    expect(capabilityFacts(FLAGS)).toEqual({
      hasReports: true,
      isSkipLevel: false,
      isDepartmentHead: false,
      isDelegate: false,
      hasReviewees: true,
      hasGoalReviewees: false,
      inGoals: true,
      moveWaiting: false,
      hasCheckinWork: true,
    });
    expect(capabilityQuery('me', '2026-12-04T20:00:00.000Z' as IsoInstant).params).toEqual({ p: 'me', today: '2026-12-05' });
  });

  it('fails INTERNAL on a missing row or a flag that is not 0 or 1', () => {
    for (const row of [undefined, null, { ...FLAGS, in_goals: true }, { ...FLAGS, move_waiting: undefined }]) {
      expect(() => capabilityFacts(row)).toThrow(expect.objectContaining({ code: 'INTERNAL' }));
    }
  });
});
