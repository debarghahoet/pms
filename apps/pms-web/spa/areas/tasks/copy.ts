// My tasks' words (09 SCR-02, §3.4, §3.5, §9.4; 12 CMP-35, CMP-47), built on proposal: AG-00 lifted the AG-01 gate
// for the proof of concept (14 §5), so AG-01 reconciles them with 09 later. Words 09 doesn't give are marked.
import type { WsHomeAttention } from '@pms/contracts/api';
import { TASK_WORDS } from '../../shared/copy.ts';
import { plural } from '../../shared/counts.ts';


export const TASKS = {
  title: 'My tasks',
  /** What the screen is for (ui-standards 5.8): the line under the title, the same in the page and its skeleton. */
  purpose: 'What is waiting for you, and when it is due.',
  /** SCR-02's group headings; "Waiting for your decision" waits for a task with no due date. */
  groups: { overdue: 'Overdue', thisWeek: 'Due this week', later: 'Later' },
  /**
   * SCR-02's empty state, its first sentence. The second ("Your next check-in opens on Mon 1 Feb.") needs the next
   * opening date, which API-007 doesn't send yet.
   */
  empty: 'Nothing to do right now.',
  /** The card the tasks sit in, the filter over it, and how a row says when. */
  card: { heading: 'Open tasks', info: 'What needs you: check-ins to hold and acknowledge, reviews, feedback, goals, 1:1s and targets, the most urgent first.', more: 'More for open tasks', filterLabel: 'Task filters', sharedFoot: (context: string) => `Each task is from ${context}` },
  /** The due filter: its label sits inside the control ("Due: All"), its first choice filters nothing. */
  filters: { label: 'Due', all: 'All', overdue: 'Overdue', thisWeek: 'This week', later: 'Later' } as const,
  row: {
    dueOn: (date: string): string => `Due ${date}`,
    wasDueOn: (date: string): string => `Was due ${date}`,
    glyph: { pending: 'Not started', in_progress: 'Draft', acknowledge: 'To acknowledge', todo: 'To do' },
    dueToday: 'Due today',
    today: 'Today',
    tomorrow: 'Tomorrow',
  },
  /** The workspace's items beside the check-ins: the same words as Home's "Needs your attention" (a test holds them to it). */
  attention: {
    kind: {
      feedback_to_give: 'Feedback',
      self_review: 'Review',
      review_acknowledge: 'Review',
      assessments_waiting: 'Review',
      key_result_stale: 'Goal',
      target_behind: 'Target',
      action_items_due: '1:1',
      meeting_soon: '1:1',
      approvals_waiting: 'Approval',
      goal_returned: 'Goal',
    } as const satisfies Record<WsHomeAttention['kind'], string>,
    heading: (item: WsHomeAttention): string => {
      const group = item.id === null;
      const about = item.detail ?? '';
      switch (item.kind) {
        case 'feedback_to_give':
          return group ? `Answer ${plural(item.count, 'feedback request', 'feedback requests')}` : (item.title ?? 'Give feedback');
        case 'self_review':
          return 'Write your self review';
        case 'review_acknowledge':
          return 'Read and acknowledge your review';
        case 'assessments_waiting':
          return `Write ${plural(item.count, 'manager review', 'manager reviews')}`;
        case 'key_result_stale':
          return group ? `${plural(item.count, 'key result needs', 'key results need')} an update` : (item.title === null ? 'A key result needs an update' : `“${item.title}” needs an update`);
        case 'target_behind':
          return group ? `${plural(item.count, 'target is', 'targets are')} behind pace` : (item.title === null ? 'A target is behind pace' : `“${item.title}” is behind pace`);
        case 'action_items_due':
          if (about === '') return `${plural(item.count, 'action item', 'action items')} to follow up`;
          return item.count === 1 ? `Follow up with ${about}` : `${plural(item.count, 'action item', 'action items')} with ${about}`;
        case 'meeting_soon':
          return group ? `${plural(item.count, '1:1', '1:1s')} in the next 7 days` : `1:1 with ${about}`;
        case 'approvals_waiting':
          return `${plural(item.count, 'goal is', 'goals are')} waiting for your approval`;
        case 'goal_returned':
          return group ? `${plural(item.count, 'goal was', 'goals were')} sent back to you` : (item.title === null ? 'Revise your goal' : `Revise the goal “${item.title}”`);
      }
    },
  },
  tiles: {
    overdue: 'Overdue',
    overdueSome: 'Past their due date',
    overdueNone: 'Nothing overdue',
    thisWeek: 'Due this week',
    thisWeekHelp: 'In the next 7 days',
    later: 'Later',
    laterHelp: 'More than a week away',
    label: 'Task figures',
    nothingHere: 'Nothing in this group',
    ofOpen: (total: number): string => `of ${total}`,
  },
  /** No list could be read on this visit *(proposal)*. */
  failed: "Your tasks couldn't be loaded.",
  /** SCR-02's error state: the last list stays, with this note *(proposal: the words around "may be out of date")*. */
  outOfDate: "Showing the last list we loaded. It couldn't be refreshed.",
  /**
   * Reads the list again. Not "Try again": the notice bar's, which may show at the same time, only asks whether the
   * PMS answers *(proposal)*.
   */
  reload: 'Load the list again',
  reloading: 'Loading the list…',
  /** 09 §3.4's verbs and objects, shared with Home's attention list. */
  hold: TASK_WORDS.hold,
  acknowledge: TASK_WORDS.acknowledge,
  /** A delegate's task: the manager they run it for (SCR-02, "for [manager]"). */
  forManager: (person: string) => `for ${person}`,
} as const;

