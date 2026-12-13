// My tasks' model (09 SCR-02, §3.4; UX-07, UX-08): API-007's list, which comes earliest due first, in SCR-02's urgency
// groups, and the words around each task. Its link, name and due badge are in ../../shared/tasks.ts, which Home uses too.
import type { Task, WsHomeAttention } from '@pms/contracts/api';
import { daysBetween, formatDate, formatPeriod } from '../../format.ts';
import { dueBadge, taskHref, taskTitle } from '../../shared/tasks.ts';
import { attentionDue, attentionGroup, attentionRow } from './attention.ts';
import { TASKS } from './copy.ts';
import { GROUP_ORDER, type GroupKey } from './route.ts';

/**
 * "Due this week": due today or in the 7 days after it, a rolling week. 09 doesn't define it. W-02 lists an
 * acknowledgement due the following Wednesday under it, beside a task due that Friday, which only a rolling week
 * allows *(proposal)*.
 */
export const THIS_WEEK_DAYS = 7;

/** A task due within this many days is amber; one past its date is red (as on Home's list). */
export const SOON_DAYS = 2;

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

/** What every task of a list of more than one has in common (the programme, the month): said once, in the card's foot, and left off each row. */
export function sharedContext(tasks: readonly Task[]): string[] {
  if (tasks.length < 2) return [];
  const [first, ...rest] = tasks.map(taskContext);
  return (first ?? []).filter((part) => rest.every((parts) => parts.includes(part)));
}

/** Each task's key in the list. */
export function taskKey(task: Task): string {
  return task.kind === 'hold_checkin' ? `hold:${task.assignmentId}` : `acknowledge:${task.recordId}`;
}

export type Urgency = 'soon' | 'overdue';

/** One row of the list, worked out from the task: its words, how urgent it is, and the whole sentence a screen reader gets with the link. */
export interface TaskRowData {
  key: string;
  href: string;
  title: string;
  /** Under the title: what differs from row to row, then the due date, said once. */
  meta: string;
  /** Past its date, or due within two days: it colours the row's glyph red or amber (as Home's), and no word at the row's end repeats the date. */
  urgency: Urgency | undefined;
  /** The row's glyph: a draft is half drawn, a check-in to acknowledge is ticked. */
  glyph: 'circle' | 'half-circle' | 'check-circle';
  /** Its name for a screen reader: "Not started", "Draft", "To acknowledge". */
  glyphLabel: string;
  /** The link's description: its state, its context and its due sentence, in full. */
  description: string;
  /** A check-in not started: a write the PMS may refuse (read-only, view-only). */
  starts: boolean;
}

const SEPARATOR = ' · ';

export function rowOf(task: Task, today: string, shared: readonly string[], query = ''): TaskRowData {
  const days = daysBetween(today, task.dueOn);
  const date = formatDate(task.dueOn, { dense: true, today });
  const own = taskContext(task).filter((part) => !shared.includes(part));
  const state = task.kind === 'hold_checkin' ? task.state : 'acknowledge';
  const glyph = state === 'pending' ? 'circle' : state === 'in_progress' ? 'half-circle' : 'check-circle';
  const glyphLabel = TASKS.row.glyph[state];
  const urgency: Urgency | undefined = days < 0 ? 'overdue' : days <= SOON_DAYS ? 'soon' : undefined;
  return {
    key: taskKey(task),
    href: taskHref(task, { page: 'tasks', query }),
    title: taskTitle(task, today),
    meta: [...(state === 'in_progress' ? [glyphLabel] : []), ...own, days < 0 ? TASKS.row.wasDueOn(date) : TASKS.row.dueOn(date)].join(SEPARATOR),
    urgency,
    glyph,
    glyphLabel,
    description: [...(state === 'acknowledge' ? [] : [glyphLabel]), ...taskContext(task), dueBadge(task, today).text].join(SEPARATOR),
    starts: task.kind === 'hold_checkin' && task.recordId === null,
  };
}

/** One row of the list, with the group it is in and the day it is sorted by. */
export interface ListEntry {
  row: TaskRowData;
  group: GroupKey;
  /** The day it is due, or null when it has none (it sorts last in its group). */
  due: string | null;
}

export interface TaskList {
  /** The rows to show, for the group asked (all of them when none is), the most urgent group first and the earliest due first within it. */
  entries: ListEntry[];
  /** The group of every open item, whatever the filter: the figures count these. */
  groups: GroupKey[];
  /** What every check-in row shares, said once in the card's foot; empty when the list holds anything but check-ins, whose rows then keep their own words. */
  shared: string[];
}

/**
 * What needs the person, in one list: the check-ins to hold and acknowledge (API-007) and the workspace's own items (API-330's attention list), which
 * Home shows too, so the two never disagree. Every open item is counted by the figures; the filter chooses the rows.
 */
export function listOf(tasks: readonly Task[], attention: readonly WsHomeAttention[], today: string, due: GroupKey | undefined, query = ''): TaskList {
  const inGroup = (group: GroupKey): boolean => due === undefined || due === group;
  const shownTasks = tasks.filter((task) => inGroup(groupOf(task, today)));
  const shownAttention = attention.filter((item) => inGroup(attentionGroup(item, today)));
  const shared = shownAttention.length === 0 ? sharedContext(shownTasks) : [];
  const entries: ListEntry[] = [
    ...shownAttention.map((item) => ({ row: attentionRow(item, today), group: attentionGroup(item, today), due: attentionDue(item) })),
    ...shownTasks.map((task) => ({ row: rowOf(task, today, shared, query), group: groupOf(task, today), due: task.dueOn as string | null })),
  ];
  const rank = (entry: ListEntry): number => GROUP_ORDER.indexOf(entry.group);
  entries.sort((a, b) => rank(a) - rank(b) || (a.due ?? '9999-12-31').localeCompare(b.due ?? '9999-12-31'));
  return { entries, groups: [...tasks.map((task) => groupOf(task, today)), ...attention.map((item) => attentionGroup(item, today))], shared };
}
