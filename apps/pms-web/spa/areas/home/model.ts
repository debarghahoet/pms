// Home's pure helpers for its lazy chunk: where each thing opens, how a date reads, the attention list's rows, and which
// getting-started lists show. (The route's own facts, which are eager, are in ./route.ts.) Words come from ./copy.ts.
import type { Task, WsHome, WsHomeAttention, WsHomeChecklist, WsHomeChecklistAudience, WsHomeChecklistStep } from '@pms/contracts/api';
import { daysBetween, formatDate } from '../../format.ts';
import { dueBadge, taskHref, taskTitle } from '../../shared/tasks.ts';
import { HOME_PAGE as H } from './copy.ts';
import type { AttentionRow } from './route.ts';

/** Where an attention item opens: the record, or the list when a group of them is one item. */
export function attentionHref(item: WsHomeAttention): string {
  const id = item.id;
  switch (item.kind) {
    case 'feedback_to_give':
      return id === null ? '/feedback?tab=give' : `/feedback/respond/${id}`;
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

/** "Overdue by 2 days", "Due today", "Due Fri 11 Dec · in 2 days": the date first, the relative part beside it. */
export function dueText(dueOn: string, today: string): string {
  const days = daysBetween(today, dueOn);
  if (days < 0) return H.when.overdue(-days);
  return days === 0 ? H.when.dueToday : H.when.due(formatDate(dueOn, { dense: true, today }), days);
}

/** When a meeting is: "Today", "Tomorrow", or the date. */
export function whenText(date: string, today: string, startTime: string | null): string {
  const days = daysBetween(today, date);
  const day = days === 0 ? H.when.today : days === 1 ? H.when.tomorrow : formatDate(date, { dense: true, today });
  return startTime === null ? day : H.when.at(day, startTime);
}

/** A check-in task from API-007 as a row, in the words and at the address the tasks page uses. */
export function taskRow(task: Task, today: string): AttentionRow {
  const badge = dueBadge(task, today);
  return {
    key: `task:${task.kind}:${task.kind === 'hold_checkin' ? task.assignmentId : task.recordId}`,
    kind: 'checkin',
    href: taskHref(task),
    title: taskTitle(task, today),
    detail: null,
    due: badge.text,
    overdue: badge.overdue,
  };
}

const dueFor = (item: WsHomeAttention, today: string): string | null => {
  if (item.dueOn === null || item.kind === 'target_behind') return null;
  return item.kind === 'meeting_soon' ? whenText(item.dueOn, today, null) : dueText(item.dueOn, today);
};

/** How many rows the attention list holds at most. */
export const ATTENTION_MAX = 12;

/**
 * What needs the person: the workspace's items and the check-in tasks in one list, the overdue first, in the order the
 * server gave within each group, at most {@link ATTENTION_MAX}.
 */
export function attentionRows(items: readonly WsHomeAttention[], tasks: readonly Task[], today: string): AttentionRow[] {
  const rows: AttentionRow[] = [
    ...items.map((item) => ({
      key: `${item.kind}:${item.id ?? 'group'}`,
      kind: item.kind,
      href: attentionHref(item),
      title: H.attention.heading(item),
      detail: H.attention.detail(item),
      due: dueFor(item, today),
      overdue: item.dueOn !== null && item.dueOn < today && item.kind !== 'meeting_soon',
    })),
    ...tasks.map((task) => taskRow(task, today)),
  ];
  return [...rows.filter((row) => row.overdue), ...rows.filter((row) => !row.overdue)].slice(0, ATTENTION_MAX);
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

/** The first name, for the greeting. */
export const firstName = (displayName: string): string => displayName.trim().split(/\s+/)[0] ?? displayName;
