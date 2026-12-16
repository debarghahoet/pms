// The pure parts of Home: the address, where each attention item opens, how dates read, the attention list's order, and
// which getting-started lists show.
import type { Task, WsHomeAttention, WsHomeChecklist } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { attentionHref, attentionRows, checklistView, dueText, taskRow, upNextMeetings, urgencyOf, whenText } from './model.ts';
import { homeHref, homeSearch } from './route.ts';

const TODAY = '2026-12-09';
const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const item = (more: Partial<WsHomeAttention>): WsHomeAttention => ({ kind: 'key_result_stale', id: id(1), title: 'Renewal rate', detail: null, dueOn: null, count: 1, ...more });

describe('the address', () => {
  it('keeps a quarter key, and drops anything else, so the default is the address with no period', () => {
    expect(homeSearch({ period: '2026-Q3' })).toEqual({ period: '2026-Q3' });
    expect(homeSearch({ period: '2027-Q1' })).toEqual({ period: '2027-Q1' });
    expect(homeSearch({})).toEqual({ period: undefined });
    for (const period of ['quarter', 'month', 'year', 'decade', '2026-Q5', '2026-Q0', '26-Q1', '2026-q1', '2026-Q1x', 7, null, ['2026-Q1']]) {
      expect(homeSearch({ period }), String(period)).toEqual({ period: undefined });
    }
  });

  it('writes a quarter into the address, and the current one as no period at all', () => {
    expect(homeHref('2026-Q3')).toBe('/home?period=2026-Q3');
    expect(homeHref(undefined)).toBe('/home');
  });

  it('keeps the record a draft check-in is written in (`write`), which opens its drawer over Home, and drops an empty one', () => {
    expect(homeSearch({ period: '2026-Q3', write: id(7) })).toEqual({ period: '2026-Q3', write: id(7) });
    expect(homeSearch({ write: '' })).toEqual({ period: undefined, write: undefined });
    expect(homeSearch({ write: 7 })).toEqual({ period: undefined, write: undefined });
  });
});

describe('where an attention item opens', () => {
  it('opens the record, or the list when a group of them is one item', () => {
    expect(attentionHref(item({ kind: 'feedback_to_give' }))).toBe(`/feedback?tab=give&respond=${id(1)}`);
    expect(attentionHref(item({ kind: 'feedback_to_give', id: null }))).toBe('/feedback?tab=give');
    expect(attentionHref(item({ kind: 'target_behind', id: null }))).toBe('/targets?pace=behind');
    expect(attentionHref(item({ kind: 'approvals_waiting' }))).toBe('/goals?view=team');
  });
});

describe('dates in words', () => {
  it('says when it was due, today, or the date with how far off', () => {
    expect(dueText('2026-12-07', TODAY)).toBe('Was due Mon 7 Dec');
    expect(dueText('2026-12-08', TODAY)).toBe('Was due Tue 8 Dec');
    expect(dueText(TODAY, TODAY)).toBe('Due today');
    expect(dueText('2026-12-12', TODAY)).toBe('Due Sat 12 Dec');
  });

  it('colours a date by how urgent it is, so urgency is the glyph and the date is said once', () => {
    expect(urgencyOf('2026-12-07', TODAY)).toBe('overdue');
    expect(urgencyOf(TODAY, TODAY)).toBe('soon');
    expect(urgencyOf('2026-12-11', TODAY)).toBe('soon');
    expect(urgencyOf('2026-12-12', TODAY)).toBeNull();
  });

  it('says today, tomorrow or the date, with the time in IST when there is one', () => {
    expect(whenText(TODAY, TODAY, null)).toBe('Today');
    expect(whenText('2026-12-10', TODAY, '15:30')).toBe('Tomorrow at 15:30 IST');
    expect(whenText('2026-12-14', TODAY, null)).toBe('Mon 14 Dec');
  });
});

describe('the attention list', () => {
  const task = (more: Partial<Extract<Task, { kind: 'hold_checkin' }>>): Task => ({
    kind: 'hold_checkin',
    state: 'pending',
    assignmentId: id(40),
    recordId: null,
    programme: { id: id(41), title: 'Tech growth check-ins' },
    cycle: { id: id(42), periodKey: '2026-12' },
    subject: { id: id(2), displayName: 'Tech Engineer B' },
    onBehalfOf: null,
    dueOn: '2026-12-11',
    closesOn: '2026-12-18',
    ...more,
  });

  it('puts the overdue first, keeping the order within each group, and mixes in the check-in tasks', () => {
    const rows = attentionRows(
      [item({ id: id(1), dueOn: null }), item({ kind: 'action_items_due', id: id(2), dueOn: '2026-12-08' })],
      [task({}), task({ assignmentId: id(43), dueOn: '2026-12-01' })],
      TODAY,
    );
    expect(rows.map((row) => [row.kind, row.urgency === 'overdue'])).toEqual([
      ['action_items_due', true],
      ['checkin', true],
      ['key_result_stale', false],
      ['checkin', false],
    ]);
  });

  it('never counts a meeting as overdue, and shows no date for a target that is behind', () => {
    const [meeting, target] = attentionRows([item({ kind: 'meeting_soon', dueOn: '2026-12-08' }), item({ kind: 'target_behind', dueOn: '2026-12-31' })], [], TODAY);
    expect(meeting).toMatchObject({ urgency: null, meta: '1:1 · Tue 8 Dec' });
    expect(target).toMatchObject({ urgency: null, meta: 'Target' });
  });

  it('gives each row one form of its date and no second one: the date in the meta line, the urgency in the glyph', () => {
    const rows = attentionRows(
      [item({ id: id(1), dueOn: '2026-12-21' }), item({ kind: 'action_items_due', id: id(2), dueOn: '2026-12-07' })],
      [task({ dueOn: '2026-12-11' })],
      TODAY,
    );
    expect(rows.map((row) => [row.meta, row.urgency])).toEqual([
      ['1:1 · Was due Mon 7 Dec', 'overdue'],
      ['Goal · Due Mon 21 Dec', null],
      ['Check-in · Due Fri 11 Dec', 'soon'],
    ]);
    for (const row of rows) {
      expect(row).not.toHaveProperty('relative');
      expect(row.meta).not.toMatch(/ in \d+ days?|days? (late|overdue)|was due/);
    }
  });

  it('leaves none out, so "View all" is the whole list My tasks shows', () => {
    const many = Array.from({ length: 15 }, (_, n) => item({ id: id(n + 1) }));
    expect(attentionRows(many, [], TODAY)).toHaveLength(15);
  });
});

describe('the getting-started lists', () => {
  const list = (audience: WsHomeChecklist['audience'], more: Partial<WsHomeChecklist> = {}): WsHomeChecklist => ({
    audience,
    dismissed: false,
    steps: [{ id: 'first_goal', done: false, progress: null }],
    ...more,
  });

  it('shows what is to do and not hidden, and offers back what was hidden before it was done', () => {
    const finished = list('manager', { steps: [{ id: 'approve_goal', done: true, progress: null }] });
    const view = checklistView([list('everyone'), finished, list('admin', { dismissed: true })], new Set());
    expect(view.shown.map((l) => l.audience)).toEqual(['everyone']);
    expect(view.hidden.map((l) => l.audience)).toEqual(['admin']);
  });

  it('moves a list hidden this visit from shown to hidden before the server has been read again', () => {
    const view = checklistView([list('everyone'), list('manager')], new Set(['manager']));
    expect(view.shown.map((l) => l.audience)).toEqual(['everyone']);
    expect(view.hidden.map((l) => l.audience)).toEqual(['manager']);
  });
});

describe('Up next', () => {
  const meeting = (n: number) => ({ id: id(n), with: { id: id(1), displayName: 'Tech Manager A' }, scheduledOn: '2026-12-10', startTime: null });
  const soon = (n: number | null): WsHomeAttention => ({ kind: 'meeting_soon', id: n === null ? null : id(n), title: null, detail: 'Tech Manager A', dueOn: '2026-12-10', count: 1 });
  const upcoming = [meeting(60), meeting(61), meeting(62)];

  it('lists every meeting when the attention list holds none of them', () => {
    expect(upNextMeetings(upcoming, attentionRows([], [], TODAY)).map((m) => m.id)).toEqual([id(60), id(61), id(62)]);
  });

  it('leaves out a meeting that is a row of the attention list, so no fact is shown twice', () => {
    expect(upNextMeetings(upcoming, attentionRows([soon(60), soon(62)], [], TODAY)).map((m) => m.id)).toEqual([id(61)]);
  });

  it('leaves out all of them when the attention list groups the next 1:1s into one row, and has nothing left to show', () => {
    expect(upNextMeetings(upcoming, attentionRows([soon(null)], [], TODAY))).toEqual([]);
  });

  it('keeps a meeting whose action items are in the list: that row is about the follow-ups, not the meeting', () => {
    const items: WsHomeAttention[] = [{ kind: 'action_items_due', id: id(60), title: null, detail: 'Tech Manager A', dueOn: '2026-12-08', count: 2 }];
    expect(upNextMeetings(upcoming, attentionRows(items, [], TODAY))).toHaveLength(3);
  });
});

describe('where a check-in task opens', () => {
  const task = (recordId: string | null): Task => ({
    kind: 'hold_checkin',
    state: recordId === null ? 'pending' : 'in_progress',
    assignmentId: id(40),
    recordId,
    programme: { id: id(41), title: 'Tech growth check-ins' },
    cycle: { id: id(42), periodKey: '2026-12' },
    subject: { id: id(2), displayName: 'Tech Engineer B' },
    onBehalfOf: null,
    dueOn: '2026-12-11',
    closesOn: '2026-12-18',
  });

  it('starts one not begun at the start address, with `over` so its drawer opens over Home as it is, and opens a draft over Home with the period kept', () => {
    expect(taskRow(task(null), TODAY).href).toBe(`/check-ins/${id(40)}/edit?over=%2Fhome`);
    expect(taskRow(task(null), TODAY, 'period=month').href).toBe(`/check-ins/${id(40)}/edit?over=%2Fhome%3Fperiod%3Dmonth`);
    expect(taskRow(task(id(5)), TODAY).href).toBe(`/home?write=${id(5)}`);
    expect(taskRow(task(id(5)), TODAY, 'period=month').href).toBe(`/home?period=month&write=${id(5)}`);
    expect(attentionRows([], [task(id(5))], TODAY, 'period=year')[0]?.href).toBe(`/home?period=year&write=${id(5)}`);
  });
});

describe('what an attention item says', () => {
  it('never glues a verb to a goal title: the title is quoted, in Home and on My tasks alike', async () => {
    const { HOME_PAGE } = await import('./copy.ts');
    const { TASKS } = await import('../tasks/copy.ts');
    for (const heading of [HOME_PAGE.attention.heading, TASKS.attention.heading]) {
      expect(heading(item({ kind: 'goal_returned', title: 'Run a hiring retrospective' }))).toBe('Revise the goal “Run a hiring retrospective”');
      expect(heading(item({ kind: 'goal_returned', title: null }))).toBe('Revise your goal');
      expect(heading(item({ kind: 'key_result_stale', title: 'Renewal rate' }))).toBe('“Renewal rate” needs an update');
      expect(heading(item({ kind: 'target_behind', title: 'Calls made' }))).toBe('“Calls made” is behind pace');
      expect(heading(item({ kind: 'goal_returned', id: null, count: 2, title: null }))).toBe('2 goals were sent back to you');
    }
  });

  it('puts the unit after each count in the review gauge\'s screen-reader text: "1 of 1 self review", "2 of 3 manager reviews"', async () => {
    const { HOME_PAGE } = await import('./copy.ts');
    expect(HOME_PAGE.cycle.summary('Half-year review', 100, 1, 1, 1)).toBe('Half-year review: 100% of steps done. 1 of 1 self review and 1 of 1 manager review are in.');
    expect(HOME_PAGE.cycle.summary('Half-year review', 50, 1, 2, 3)).toContain('1 of 3 self reviews and 2 of 3 manager reviews');
  });
});
