// Home's pure helpers for its lazy chunk: where each thing opens, how a date reads, the attention list's rows, and which
// getting-started lists show. (The route's own facts, which are eager, are in ./route.ts.) Words come from ./copy.ts.
import type { Task, WsHome, WsHomeAttention, WsHomeChecklist, WsHomeChecklistAudience, WsHomeChecklistStep } from '@pms/contracts/api';
import { daysBetween, formatDate } from '../../format.ts';
import { taskHref, taskTitle } from '../../shared/tasks.ts';
import { HOME_PAGE as H } from './copy.ts';
import type { AttentionRow } from './route.ts';

/** Where an attention item opens: the record, or the list when a group of them is one item. */
export function attentionHref(item: WsHomeAttention): string {
  const id = item.id;
  switch (item.kind) {
    case 'feedback_to_give':
      return id === null ? '/feedback?tab=give' : `/feedback?tab=give&respond=${id}`;
    case 'self_review':
    case 'review_acknowledge':
      return id === null ? '/reviews' : `/reviews/${id}`;
    case 'assessments_waiting':
      return '/reviews?tab=team';
    case 'key_result_stale':
      return id === null ? '/goals?view=mine' : `/goals?objective=${id}`;
    case 'target_behind':
      return id === null ? '/targets?pace=behind' : `/targets?target=${id}`;
    case 'action_items_due':
      return id === null ? '/one-on-ones?tab=actions' : `/one-on-ones/meetings/${id}`;
    case 'meeting_soon':
      return id === null ? '/one-on-ones' : `/one-on-ones/meetings/${id}`;
    case 'approvals_waiting':
      return '/goals?view=team';
    case 'goal_returned':
      return id === null ? '/goals?view=drafts' : `/goals?objective=${id}`;
  }
}

/** Where each getting-started step is done. */
export const STEP_HREF: Readonly<Record<WsHomeChecklistStep, string>> = {
  first_goal: '/goals?new=individual',
  key_result: '/goals?view=mine',
  progress_update: '/goals?view=mine',
  one_on_one: '/one-on-ones?schedule=new',
  feedback: '/feedback?new=feedback',
  approve_goal: '/goals?view=team',
  set_target: '/targets?view=team',
  meet_reports: '/one-on-ones',
  add_people: '/people?add=one',
  departments: '/people?dept=new',
  company_goal: '/goals?new=company',
  review_cycle: '/reviews?tab=cycles&new=1',
};

/** The date of something due: "Due Sat 12 Dec", "Due today" or "Was due Thu 10 Dec". */
export function dueText(dueOn: string, today: string): string {
  const days = daysBetween(today, dueOn);
  if (days === 0) return H.when.dueToday;
  return days < 0 ? H.when.overdueSince(formatDate(dueOn, { dense: true, today })) : H.when.due(formatDate(dueOn, { dense: true, today }));
}

/** When a meeting is: "Today", "Tomorrow", or the date. */
export function whenText(date: string, today: string, startTime: string | null): string {
  const days = daysBetween(today, date);
  const day = days === 0 ? H.when.today : days === 1 ? H.when.tomorrow : formatDate(date, { dense: true, today });
  return startTime === null ? day : H.when.at(day, startTime);
}

/** How urgent a date is, for the row's glyph: `overdue` once it has passed, `soon` within two days, null otherwise. The words give the date, once. */
export function urgencyOf(date: string, today: string): AttentionRow['urgency'] {
  const days = daysBetween(today, date);
  return days < 0 ? 'overdue' : days <= 2 ? 'soon' : null;
}

/**
 * A check-in task from API-007 as a row, in the words and at the address the tasks page uses. A draft opens its drawer over Home, so the
 * address keeps Home's own query string (`query`, the period): the page behind the drawer does not change.
 */
export function taskRow(task: Task, today: string, query = ''): AttentionRow {
  return {
    key: `task:${task.kind}:${task.kind === 'hold_checkin' ? task.assignmentId : task.recordId}`,
    kind: 'checkin',
    href: taskHref(task, { page: 'home', query }),
    title: taskTitle(task, today),
    meta: `${H.attention.kind.checkin} · ${dueText(task.dueOn, today)}`,
    urgency: urgencyOf(task.dueOn, today),
  };
}

const rowOf = (item: WsHomeAttention, today: string): AttentionRow => {
  const meeting = item.kind === 'meeting_soon';
  // a target that is behind has no date to show
  const date = item.kind === 'target_behind' ? null : item.dueOn;
  const when = date === null ? null : meeting ? whenText(date, today, null) : dueText(date, today);
  return {
    key: `${item.kind}:${item.id ?? 'group'}`,
    kind: item.kind,
    href: attentionHref(item),
    title: H.attention.heading(item),
    meta: when === null ? H.attention.kind[item.kind] : `${H.attention.kind[item.kind]} · ${when}`,
    // a meeting is never late, so its glyph keeps the muted ink
    urgency: date === null || meeting ? null : urgencyOf(date, today),
  };
};

/** How many rows the attention list holds at most. */
export const ATTENTION_MAX = 12;

/**
 * What needs the person: the workspace's items and the check-in tasks in one list, the overdue first, in the order the
 * server gave within each group, at most {@link ATTENTION_MAX}.
 */
export function attentionRows(items: readonly WsHomeAttention[], tasks: readonly Task[], today: string, query = ''): AttentionRow[] {
  const rows: AttentionRow[] = [...items.map((item) => rowOf(item, today)), ...tasks.map((task) => taskRow(task, today, query))];
  return [...rows.filter((row) => row.urgency === 'overdue'), ...rows.filter((row) => row.urgency !== 'overdue')].slice(0, ATTENTION_MAX);
}

/** Whether a list is finished: every step done. */
export const isComplete = (list: WsHomeChecklist): boolean => list.steps.every((step) => step.done);

/** The lists the person still sees: not hidden and not finished, in the order everyone, manager, admin. */
export const visibleLists = (checklists: readonly WsHomeChecklist[]): WsHomeChecklist[] => checklists.filter((list) => !list.dismissed && !isComplete(list));

/** Lists the person hid before they were done: what "Show it again" brings back. */
export const hiddenLists = (checklists: readonly WsHomeChecklist[]): WsHomeChecklist[] => checklists.filter((list) => list.dismissed && !isComplete(list));

/**
 * The lists to draw now: those still to do and not hidden, and those hidden before they were done (what "Show it again"
 * brings back). `justHidden` holds the audiences the person hid this visit, whose write may not have been read back yet.
 */
export function checklistView(
  checklists: readonly WsHomeChecklist[],
  justHidden: ReadonlySet<WsHomeChecklistAudience>,
): { shown: WsHomeChecklist[]; hidden: WsHomeChecklist[] } {
  const open = visibleLists(checklists);
  return { shown: open.filter((list) => !justHidden.has(list.audience)), hidden: [...hiddenLists(checklists), ...open.filter((list) => justHidden.has(list.audience))] };
}

/**
 * The header's one primary action: the next most useful thing. An admin of a workspace with nobody in it adds people,
 * someone with no goal sets their first, and everyone else goes to their goals to update them.
 */
export type PrimaryAction = 'addPeople' | 'firstGoal' | 'updateProgress';
export function primaryOf(home: WsHome): { action: PrimaryAction; href: string } {
  if (home.isAdmin && home.setup !== null && home.setup.people <= 1) return { action: 'addPeople', href: '/people?add=one' };
  const everyone = home.checklists.find((list) => list.audience === 'everyone');
  if (everyone?.steps.find((step) => step.id === 'first_goal')?.done === false) return { action: 'firstGoal', href: '/goals?new=individual' };
  return { action: 'updateProgress', href: '/goals?view=mine' };
}

/**
 * The next one-on-ones that are not already a row of "Needs your attention" (ui-standards 5.3: no fact twice): a meeting that row names
 * (one 1:1 by its record, or every 1:1 of the next days when they are grouped into one row) is left out, so "Up next" holds only what
 * is scheduled further on.
 */
export function upNextMeetings(upcoming: WsHome['oneOnOnes']['upcoming'], rows: readonly AttentionRow[]): WsHome['oneOnOnes']['upcoming'] {
  const grouped = rows.some((row) => row.key === 'meeting_soon:group');
  const named = new Set(rows.filter((row) => row.kind === 'meeting_soon').map((row) => row.key.split(':')[1]));
  return grouped ? [] : upcoming.filter((meeting) => !named.has(meeting.id));
}

/** The mean of a series' values over the weeks (or months) the chart shows, rounded; null when it has none. It is the legend's total: a different fact from the tile's figure, which is where the series stands now (ui-standards 5.3). */
export function seriesAverage(values: readonly (number | null)[]): number | null {
  const present = values.filter((value): value is number => value !== null && Number.isFinite(value));
  return present.length === 0 ? null : Math.round(present.reduce((sum, value) => sum + value, 0) / present.length);
}
