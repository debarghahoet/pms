import { describe, expect, it } from 'vitest';
import { MyTasks, TASK_ENDPOINTS, Task } from './tasks.ts';

const ASSIGNMENT = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f';
const RECORD = '3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b';
const CYCLE = '2b3c4d5e-6f70-4812-9a3b-4c5d6e7f8091';
const PROGRAMME = { id: '0f1e2d3c-4b5a-4968-8776-655443322110', title: 'Tech growth check-ins' };
const SUBJECT = { id: '6b1d0f4e-2a3c-4b5d-8e9f-0a1b2c3d4e5f', displayName: 'Tech Engineer 07' };
const MANAGER = { id: '9c8b7a6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d', displayName: 'Tech Manager A' };

/** Tech Manager A's December check-in with Tech Engineer 07, not started yet. */
const hold = {
  kind: 'hold_checkin',
  state: 'pending',
  assignmentId: ASSIGNMENT,
  recordId: null,
  programme: PROGRAMME,
  cycle: { id: CYCLE, periodKey: '2026-12' },
  subject: SUBJECT,
  onBehalfOf: null,
  dueOn: '2026-12-31',
  closesOn: '2027-01-05',
};

describe('My tasks (API-007)', () => {
  it('holds a check-in not started by its assignment, and one in progress by its draft', () => {
    expect(Task.safeParse(hold).success).toBe(true);
    expect(Task.safeParse({ ...hold, state: 'in_progress', recordId: RECORD }).success).toBe(true);
    expect(Task.safeParse({ ...hold, onBehalfOf: MANAGER }).success).toBe(true); // a delegate's: "for Tech Manager A"
  });

  it('has a record exactly when the check-in is in progress', () => {
    expect(Task.safeParse({ ...hold, recordId: RECORD }).error?.issues.map((i) => i.path)).toEqual([['recordId']]);
    expect(Task.safeParse({ ...hold, state: 'in_progress' }).error?.issues.map((i) => i.path)).toEqual([['recordId']]);
    expect(Task.safeParse({ ...hold, state: 'submitted' }).success).toBe(false); // done work is not a task
  });

  it('asks the subject to acknowledge a shared check-in by its date', () => {
    const ack = { kind: 'acknowledge_checkin', recordId: RECORD, programme: PROGRAMME, recordOn: '2026-11-12', dueOn: '2026-11-20' };
    expect(Task.safeParse(ack).success).toBe(true);
    expect(Task.safeParse({ ...ack, subject: SUBJECT }).success).toBe(false);
  });

  it('answers an object of tasks, so SCR-02 can grow it without a breaking change', () => {
    expect(MyTasks.safeParse({ tasks: [hold] }).success).toBe(true);
    expect(MyTasks.safeParse([hold]).success).toBe(false);
    expect(TASK_ENDPOINTS['API-007']).toMatchObject({ method: 'GET', path: '/api/v1/me/tasks' });
  });
});
