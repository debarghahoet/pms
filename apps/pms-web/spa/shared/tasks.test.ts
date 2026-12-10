// A check-in task's link, name and due badge (09 §3.4; 12 CMP-35; UX-07), from today's IST date, as My tasks and Home
// show them. Synthetic people only, named by role.
import type { Task } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { dueBadge, taskHref, taskTitle } from './tasks.ts';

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

describe('each task (09 §3.4)', () => {
  it('opens a check-in not started at its start address, a draft in its drawer and a shared check-in at its record', () => {
    expect(taskHref(hold('2027-02-26'), { page: 'tasks' })).toBe('/check-ins/7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f/edit');
    expect(taskHref(hold('2027-02-26'), { page: 'home' })).toBe('/check-ins/7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f/edit?over=%2Fhome');
    expect(taskHref(hold('2027-02-26'), { page: 'home', query: 'period=month' })).toBe('/check-ins/7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f/edit?over=%2Fhome%3Fperiod%3Dmonth');
    expect(taskHref(hold('2027-02-26'), { page: 'tasks', query: 'due=overdue' })).toBe('/check-ins/7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f/edit?over=%2Ftasks%3Fdue%3Doverdue');
    const draft = hold('2027-02-26', { state: 'in_progress', recordId: '3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b' });
    expect(taskHref(draft, { page: 'tasks' })).toBe('/tasks?write=3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b');
    expect(taskHref(acknowledge('2027-02-26'), { page: 'tasks' })).toBe('/check-ins/3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b');
  });

  it('opens a draft over the page it was listed on, with that page\'s own query string kept, so nothing behind the drawer changes', () => {
    const draft = hold('2027-02-26', { state: 'in_progress', recordId: '3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b' });
    expect(taskHref(draft, { page: 'tasks', query: 'due=overdue' })).toBe('/tasks?due=overdue&write=3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b');
    expect(taskHref(draft, { page: 'home', query: 'period=month' })).toBe('/home?period=month&write=3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b');
  });

  it('names the task by its verb and object, with the check-in date in the dense format', () => {
    expect(taskTitle(hold('2027-02-26'), TODAY)).toBe('Hold the check-in with Engineer C');
    expect(taskTitle(acknowledge('2027-02-26'), TODAY)).toBe('Acknowledge your check-in of Wed 17 Feb');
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
