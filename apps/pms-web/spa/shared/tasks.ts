// A check-in task's link, name and due badge (09 §3.4; 12 CMP-35; UX-07), worked out from today's IST date. Shared
// because two areas show tasks: My tasks lists them, and Home puts the most pressing in its attention list.
import type { Task } from '@pms/contracts/api';
import { daysBetween, formatDate } from '../format.ts';
import { TASK_WORDS } from './copy.ts';

/** The page a task is listed on, and so the page its check-in drawer opens over; `query` is that page's own query string, kept. */
export interface TaskPage {
  page: 'tasks' | 'home';
  query?: string;
}

/**
 * Where a task opens (09 §3.4). A check-in not started opens at SCR-04's address, whose loader starts it (API-012) and opens the draft's
 * drawer over the page the task was on; a draft, which API-012 can't start again, opens its drawer over that page at once (`?write=`),
 * keeping the page's own query string, so nothing behind the drawer changes. A shared check-in to acknowledge opens at its record.
 */
export function taskHref(task: Task, from: TaskPage): string {
  if (task.kind === 'acknowledge_checkin') return `/check-ins/${task.recordId}`;
  const page = `/${from.page}${from.query ? `?${from.query}` : ''}`;
  // the start address goes back to this page as it is now (its filter, its period), and opens the draft over it
  if (task.recordId === null) return `/check-ins/${task.assignmentId}/edit${page === '/tasks' ? '' : `?over=${encodeURIComponent(page)}`}`;
  return `/${from.page}?${[from.query ?? '', `write=${task.recordId}`].filter((part) => part !== '').join('&')}`;
}

/** The task's verb and object, which is its link's name (09 §3.4). */
export function taskTitle(task: Task, today: string): string {
  return task.kind === 'hold_checkin'
    ? TASK_WORDS.hold(task.subject.displayName)
    : TASK_WORDS.acknowledge(formatDate(task.recordOn, { dense: true, today }));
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
  if (days >= 0) return { text: TASK_WORDS.due.upcoming(date, days), overdue: false };
  const overdue = TASK_WORDS.due.overdue(date, -days);
  if (task.kind === 'acknowledge_checkin') return { text: overdue, overdue: true };
  return { text: TASK_WORDS.due.grace(overdue, formatDate(task.closesOn, { dense: true, today })), overdue: true };
}
