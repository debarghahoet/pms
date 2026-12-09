// Home's pure helpers: its URL, where each thing opens, how a date reads, and which getting-started lists show.
// Eager with the route, so it stays small and imports only types and the date helpers.
import type { Task, WsHome, WsHomeAttention, WsHomeChecklist, WsHomeChecklistStep, WsHomePeriodKey } from '@pms/contracts/api';
import { daysBetween, formatDate } from '../../format.ts';
import { dueBadge, taskHref, taskTitle } from '../tasks/model.ts';

export const PERIODS: readonly WsHomePeriodKey[] = ['month', 'quarter', 'year'];
export const DEFAULT_PERIOD: WsHomePeriodKey = 'quarter';

/** The page's query string. Every key is returned, set or undefined (exactOptionalPropertyTypes). The default is left out. */
export interface HomeSearch {
  period?: WsHomePeriodKey | undefined;
}

export function homeSearch(search: Record<string, unknown>): HomeSearch {
  const period = PERIODS.find((p) => p === search.period);
  return { period: period === DEFAULT_PERIOD ? undefined : period };
}

export const periodOf = (search: HomeSearch): WsHomePeriodKey => search.period ?? DEFAULT_PERIOD;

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

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** "Overdue by 2 days", "Due today", "Due Fri 11 Dec · in 2 days": the date first, the relative part beside it. */
export function dueText(dueOn: string, today: string): string {
  const days = daysBetween(today, dueOn);
  if (days < 0) return `Overdue by ${plural(-days, 'day', 'days')}`;
  const date = formatDate(dueOn, { dense: true, today });
  return days === 0 ? `Due today` : `Due ${date} · in ${plural(days, 'day', 'days')}`;
}

/** When a meeting is: "Today", "Tomorrow", or the date. */
export function whenText(date: string, today: string, startTime: string | null): string {
  const days = daysBetween(today, date);
  const day = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : formatDate(date, { dense: true, today });
  return startTime === null ? day : `${day} at ${startTime} IST`;
}

/** One row of the attention list: a dashboard item or a check-in task, in the one shape the list draws. */
export interface AttentionRow {
  readonly key: string;
  readonly kind: WsHomeAttention['kind'] | 'checkin';
  readonly href: string;
  readonly title: string;
  readonly detail: string | null;
  /** When it is due, in words; null for an item with no date. */
  readonly due: string | null;
  readonly overdue: boolean;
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

/** Whether a list is finished: every step done. */
export const isComplete = (list: WsHomeChecklist): boolean => list.steps.every((step) => step.done);

/** The lists the person still sees: not hidden and not finished, in the order everyone, manager, admin. */
export const visibleLists = (checklists: readonly WsHomeChecklist[]): WsHomeChecklist[] => checklists.filter((list) => !list.dismissed && !isComplete(list));

/** Lists the person hid before they were done: what "Show it again" brings back. */
export const hiddenLists = (checklists: readonly WsHomeChecklist[]): WsHomeChecklist[] => checklists.filter((list) => list.dismissed && !isComplete(list));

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
