// My tasks' model (09 SCR-02, §3.4; UX-07, UX-08): groups and the words around each task, from today's IST date.
// A task's link, name and due badge are tested with them, in ../../shared/tasks.test.ts.
// Synthetic people only, named by role.
import { WS_HOME_ATTENTION_KINDS, type Task, type WsHomeAttention } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { HOME_PAGE } from '../home/copy.ts';
import { attentionHref as homeHref, attentionRows as homeRows } from '../home/model.ts';
import { TASKS } from './copy.ts';
import { attentionGroup, attentionHref, attentionRow } from './attention.ts';
import { THIS_WEEK_DAYS, groupOf, groupTasks, listOf, taskContext, taskKey } from './model.ts';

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
  it("gives a check-in's programme and month, and the manager a delegate runs it for", () => {
    expect(taskContext(hold('2027-02-26'))).toEqual(['Tech growth check-ins', 'February 2027']);
    const delegated = hold('2027-02-26', { onBehalfOf: { id: '9c8b7a6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d', displayName: 'Manager B' } });
    expect(taskContext(delegated)).toEqual(['Tech growth check-ins', 'February 2027', 'for Manager B']);
    expect(taskContext(acknowledge('2027-02-26'))).toEqual(['Tech growth check-ins']);
  });
});

describe('what needs the person: the same list as Home', () => {
  const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const item = (kind: WsHomeAttention['kind'], more: Partial<WsHomeAttention> = {}): WsHomeAttention => ({ kind, id: id(1), title: 'Renewal rate', detail: 'Engineer C', dueOn: '2027-02-26', count: 1, ...more });

  it('says every kind in the words Home says it in, and opens it at the same address, one by one and as a group', () => {
    for (const kind of WS_HOME_ATTENTION_KINDS) {
      for (const more of [{}, { id: null, count: 4 }, { count: 2 }]) {
        const one = item(kind, more);
        expect(attentionRow(one, TODAY).title, `${kind} ${JSON.stringify(more)}`).toBe(HOME_PAGE.attention.heading(one));
        expect(attentionHref(one)).toBe(homeHref(one));
        expect(attentionRow(one, TODAY).href).toBe(homeHref(one));
        expect(TASKS_KIND(kind)).toBe(HOME_PAGE.attention.kind[kind]);
      }
    }
  });

  it('holds the same rows as Home, whatever the order: nothing is left out of either', () => {
    const items = WS_HOME_ATTENTION_KINDS.map((kind, n) => item(kind, { id: id(n + 1) }));
    const tasks = [hold('2027-02-20'), hold('2027-03-31', { assignmentId: '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a' })];
    const mine = listOf(tasks, items, TODAY, undefined).entries.map((entry) => entry.row.title).sort();
    const home = homeRows(items, tasks, TODAY).map((row) => row.title).sort();
    expect(mine).toEqual(home);
  });

  it('puts an item in a group by its date, and one with none (a goal to update, a target behind) among this week', () => {
    expect(attentionGroup(item('feedback_to_give', { dueOn: '2027-02-20' }), TODAY)).toBe('overdue');
    expect(attentionGroup(item('feedback_to_give', { dueOn: '2027-02-28' }), TODAY)).toBe('thisWeek');
    expect(attentionGroup(item('feedback_to_give', { dueOn: '2027-03-30' }), TODAY)).toBe('later');
    expect(attentionGroup(item('key_result_stale', { dueOn: null }), TODAY)).toBe('thisWeek');
    expect(attentionGroup(item('target_behind', { dueOn: '2027-03-31' }), TODAY)).toBe('thisWeek');
  });

  it('counts every open item in the figures whatever the filter, and lists the most urgent group first', () => {
    const items = [item('feedback_to_give', { dueOn: '2027-03-30' }), item('self_review', { dueOn: '2027-02-20' })];
    const all = listOf([hold('2027-02-26')], items, TODAY, undefined);
    expect(all.entries.map((entry) => entry.group)).toEqual(['overdue', 'thisWeek', 'later']);
    const later = listOf([hold('2027-02-26')], items, TODAY, 'later');
    expect(later.entries).toHaveLength(1);
    expect(later.groups).toHaveLength(3);
  });

  it("says what check-ins share once only when the list holds nothing else", () => {
    const twoTasks = [hold('2027-02-26'), hold('2027-02-27', { assignmentId: '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a' })];
    expect(listOf(twoTasks, [], TODAY, undefined).shared).toEqual(['Tech growth check-ins', 'February 2027']);
    expect(listOf(twoTasks, [item('self_review')], TODAY, undefined).shared).toEqual([]);
  });
});

const TASKS_KIND = (kind: WsHomeAttention['kind']): string => TASKS.attention.kind[kind];
