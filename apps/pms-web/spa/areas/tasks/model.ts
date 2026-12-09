// My tasks' model (09 SCR-02, §3.4; UX-07, UX-08): API-007's list, which comes earliest due first, in SCR-02's urgency
// groups, with each task's link, words and due badge worked out from today's IST date.
import type { Task } from '@pms/contracts/api';
import { daysBetween, formatDate, formatPeriod } from '../../format.ts';
import { DUE, TASKS } from './copy.ts';

/**
 * "Due this week": due today or in the 7 days after it, a rolling week. 09 doesn't define it. W-02 lists an
 * acknowledgement due the following Wednesday under it, beside a task due that Friday, which only a rolling week
 * allows *(proposal)*.
 */
export const THIS_WEEK_DAYS = 7;

export type GroupKey = keyof typeof TASKS.groups;
const GROUP_ORDER: readonly GroupKey[] = ['overdue', 'thisWeek', 'later'];

/** The page's query string: the group a figure above the list opens, so a view can be shared and Back returns to it. */
export interface TasksSearch {
  due?: GroupKey | undefined;
}

export function tasksSearch(search: Record<string, unknown>): TasksSearch {
  return { due: GROUP_ORDER.find((key) => key === search.due) };
}

/** The address of the page showing one group, or all of them. */
export const tasksHref = (due?: GroupKey): string => (due === undefined ? '/tasks' : `/tasks?due=${due}`);

export interface TaskGroup {
  key: GroupKey;
  tasks: Task[];
}

/** The urgency group a task is in: overdue after its due date, then this week, then later (UX-08). */
export function groupOf(task: Task, today: string): GroupKey {
  const days = daysBetween(today, task.dueOn);
  return days < 0 ? 'overdue' : days <= THIS_WEEK_DAYS ? 'thisWeek' : 'later';
}

/** SCR-02's groups, each in the API's order (earliest due first). A group with no task isn't shown (12 CMP-33). */
export function groupTasks(tasks: readonly Task[], today: string): TaskGroup[] {
  return GROUP_ORDER.map((key) => ({ key, tasks: tasks.filter((task) => groupOf(task, today) === key) })).filter(
    (group) => group.tasks.length > 0,
  );
}

/**
 * Where a task opens (09 §3.4). A check-in not started opens at SCR-04's address, whose loader starts it (API-012);
 * a draft, which API-012 can't start again, and a shared check-in open at their record.
 */
export function taskHref(task: Task): string {
  if (task.kind === 'acknowledge_checkin') return `/check-ins/${task.recordId}`;
  return task.recordId === null ? `/check-ins/${task.assignmentId}/edit` : `/check-ins/${task.recordId}`;
}

/** The task's verb and object, which is its link's name (09 §3.4). */
export function taskTitle(task: Task, today: string): string {
  return task.kind === 'hold_checkin'
    ? TASKS.hold(task.subject.displayName)
    : TASKS.acknowledge(formatDate(task.recordOn, { dense: true, today }));
}

/**
 * What the row says about the task before its due date: the programme; for a check-in to hold, the cycle's month too,
 * since one person can have two at once (last month's in its grace period, and this month's), and "for [manager]" on
 * a delegate's (SCR-02).
 */
export function taskContext(task: Task): string[] {
  if (task.kind === 'acknowledge_checkin') return [task.programme.title];
  const delegated = task.onBehalfOf ? [TASKS.forManager(task.onBehalfOf.displayName)] : [];
  return [task.programme.title, formatPeriod(task.cycle.periodKey), ...delegated];
}

export interface DueBadgeText {
  text: string;
  overdue: boolean;
}

/**
 * 12 CMP-35's sentence for the task's due date. A check-in past its due date says how long it can still be submitted
 * (its grace period, BR-30); an acknowledgement can still be given, so it just says it's overdue (D88).
 */
export function dueBadge(task: Task, today: string): DueBadgeText {
  const days = daysBetween(today, task.dueOn);
  const date = formatDate(task.dueOn, { dense: true, today });
  if (days >= 0) return { text: DUE.upcoming(date, days), overdue: false };
  const overdue = DUE.overdue(date, -days);
  if (task.kind === 'acknowledge_checkin') return { text: overdue, overdue: true };
  return { text: DUE.grace(overdue, formatDate(task.closesOn, { dense: true, today })), overdue: true };
}

/** Each task's key in the list. */
export function taskKey(task: Task): string {
  return task.kind === 'hold_checkin' ? `hold:${task.assignmentId}` : `acknowledge:${task.recordId}`;
}
