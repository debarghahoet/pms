// My tasks' model (09 SCR-02, §3.4; UX-07, UX-08): API-007's list, which comes earliest due first, in SCR-02's urgency
// groups, and the words around each task. Its link, name and due badge are in ../../shared/tasks.ts, which Home uses too.
import type { Task } from '@pms/contracts/api';
import { daysBetween, formatPeriod } from '../../format.ts';
import { TASKS } from './copy.ts';
import { GROUP_ORDER, type GroupKey } from './route.ts';

/**
 * "Due this week": due today or in the 7 days after it, a rolling week. 09 doesn't define it. W-02 lists an
 * acknowledgement due the following Wednesday under it, beside a task due that Friday, which only a rolling week
 * allows *(proposal)*.
 */
export const THIS_WEEK_DAYS = 7;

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
 * What the row says about the task before its due date: the programme; for a check-in to hold, the cycle's month too,
 * since one person can have two at once (last month's in its grace period, and this month's), and "for [manager]" on
 * a delegate's (SCR-02).
 */
export function taskContext(task: Task): string[] {
  if (task.kind === 'acknowledge_checkin') return [task.programme.title];
  const delegated = task.onBehalfOf ? [TASKS.forManager(task.onBehalfOf.displayName)] : [];
  return [task.programme.title, formatPeriod(task.cycle.periodKey), ...delegated];
}

/** Each task's key in the list. */
export function taskKey(task: Task): string {
  return task.kind === 'hold_checkin' ? `hold:${task.assignmentId}` : `acknowledge:${task.recordId}`;
}
