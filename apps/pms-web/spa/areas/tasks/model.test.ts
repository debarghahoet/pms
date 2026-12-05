// My tasks' model (09 SCR-02, §3.4; UX-07, UX-08): groups, links, words and due badges, from today's IST date.
// Synthetic people only, named by role.
import type { Task } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { THIS_WEEK_DAYS, dueBadge, groupOf, groupTasks, taskContext, taskHref, taskKey, taskTitle } from './model.ts';

const TODAY = '2027-02-24'; // a Wednesday

const PROGRAMME = { id: '0f1e2d3c-4b5a-4968-8776-655443322110', title: 'Tech growth check-ins' };

function hold(dueOn: string, overrides: Partial<Extract<Task, { kind: 'hold_checkin' }>> = {}): Task {
  return {
    kind: 'hold_checkin',
    state: 'pending',
    assignmentId: '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f',
    recordId: null,
    programme: PROGRAMME,
    cycle: { id: '2b3c4d5e-6f70-4812-9a3b-4c5d6e7f8091', periodKey: '2027-02' },
    subject: { id: '6b1d0f4e-2a3c-4b5d-8e9f-0a1b2c3d4e5f', displayName: 'Engineer C' },
    onBehalfOf: null,
    dueOn,
    closesOn: '2027-03-03',
    ...overrides,
  };
}

function acknowledge(dueOn: string): Task {
  return { kind: 'acknowledge_checkin', recordId: '3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b', programme: PROGRAMME, recordOn: '2027-02-17', dueOn };
}

describe('the urgency groups (SCR-02, UX-08)', () => {
  it('puts a task due before today under Overdue, today to 7 days on under Due this week, and the rest under Later', () => {
    expect(THIS_WEEK_DAYS).toBe(7);
    expect(groupOf(hold('2027-02-23'), TODAY)).toBe('overdue');
    expect(groupOf(hold('2027-02-24'), TODAY)).toBe('thisWeek');
    expect(groupOf(hold('2027-03-03'), TODAY)).toBe('thisWeek'); // day 7: W-02's acknowledgement due the next Wednesday
    expect(groupOf(hold('2027-03-04'), TODAY)).toBe('later'); // day 8
  });

  it("keeps the API's order inside each group, and leaves out a group with nothing in it", () => {
    const tasks = [acknowledge('2027-02-05'), hold('2027-02-26'), hold('2027-03-31', { assignmentId: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d' })];
    expect(groupTasks(tasks, TODAY).map((group) => [group.key, group.tasks.map(taskKey)])).toEqual([
      ['overdue', ['acknowledge:3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b']],
      ['thisWeek', ['hold:7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f']],
      ['later', ['hold:9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d']],
    ]);
    expect(groupTasks([hold('2027-03-31')], TODAY).map((group) => group.key)).toEqual(['later']);
    expect(groupTasks([], TODAY)).toEqual([]);
  });
});

describe('each task (09 §3.4)', () => {
  it('opens a check-in not started at its start address, a draft and a shared check-in at their record', () => {
    expect(taskHref(hold('2027-02-26'))).toBe('/check-ins/7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f/edit');
    const draft = hold('2027-02-26', { state: 'in_progress', recordId: '3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b' });
    expect(taskHref(draft)).toBe('/check-ins/3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b');
    expect(taskHref(acknowledge('2027-02-26'))).toBe('/check-ins/3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b');
  });

  it('names the task by its verb and object, with the check-in date in the dense format', () => {
    expect(taskTitle(hold('2027-02-26'), TODAY)).toBe('Hold the check-in with Engineer C');
    expect(taskTitle(acknowledge('2027-02-26'), TODAY)).toBe('Acknowledge your check-in of Wed 17 Feb');
  });

  it("gives a check-in's programme and month, and the manager a delegate runs it for", () => {
    expect(taskContext(hold('2027-02-26'))).toEqual(['Tech growth check-ins', 'February 2027']);
    const delegated = hold('2027-02-26', { onBehalfOf: { id: '9c8b7a6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d', displayName: 'Manager B' } });
    expect(taskContext(delegated)).toEqual(['Tech growth check-ins', 'February 2027', 'for Manager B']);
    expect(taskContext(acknowledge('2027-02-26'))).toEqual(['Tech growth check-ins']);
  });
});

describe('the due badge (12 CMP-35; UX-07)', () => {
  it('gives the date first and the relative part beside it, never alone', () => {
    expect(dueBadge(hold('2027-02-24'), TODAY)).toEqual({ text: 'Due Wed 24 Feb · today', overdue: false });
    expect(dueBadge(hold('2027-02-25'), TODAY)).toEqual({ text: 'Due Thu 25 Feb · in 1 day', overdue: false });
    expect(dueBadge(hold('2027-02-26'), TODAY)).toEqual({ text: 'Due Fri 26 Feb · in 2 days', overdue: false });
  });

  it('says how long a check-in past its due date can still be submitted, and only that an acknowledgement is overdue', () => {
    expect(dueBadge(hold('2027-02-23'), TODAY)).toEqual({
      text: 'Overdue by 1 day (was due Tue 23 Feb): it can still be submitted until Wed 3 Mar',
      overdue: true,
    });
    expect(dueBadge(acknowledge('2027-02-05'), TODAY)).toEqual({ text: 'Overdue by 19 days (was due Fri 5 Feb)', overdue: true });
  });
});
