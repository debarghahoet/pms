// My tasks' words (09 SCR-02, §3.4, §3.5, §9.4; 12 CMP-35, CMP-47), built on proposal: AG-00 lifted the AG-01 gate
// for the proof of concept (14 §5), so AG-01 reconciles them with 09 later. Words 09 doesn't give are marked.
import { TASK_WORDS } from '../../shared/copy.ts';

export const TASKS = {
  title: 'My tasks',
  /** SCR-02's group headings; "Waiting for your decision" waits for a task with no due date. */
  groups: { overdue: 'Overdue', thisWeek: 'Due this week', later: 'Later' },
  /**
   * SCR-02's empty state, its first sentence. The second ("Your next check-in opens on Mon 1 Feb.") needs the next
   * opening date, which API-007 doesn't send yet.
   */
  empty: 'Nothing to do right now.',
  emptyBody: 'When a check-in opens for you, it shows here with its due date.',
  tiles: {
    overdue: 'Overdue',
    overdueSome: 'Past their due date',
    overdueNone: 'Nothing overdue',
    thisWeek: 'Due this week',
    thisWeekHelp: 'In the next 7 days',
    later: 'Later',
    laterHelp: 'More than a week away',
    showOverdue: 'Show overdue tasks',
    showThisWeek: 'Show tasks due this week',
    showLater: 'Show later tasks',
    showAll: 'Show all tasks',
    nothingHere: 'Nothing in this group',
    ofOpen: (total: number): string => `of ${total}`,
  },
  /** No list could be read on this visit *(proposal)*. */
  failed: "Your tasks couldn't be loaded.",
  /** SCR-02's error state: the last list stays, with this note *(proposal: the words around "may be out of date")*. */
  outOfDate: "This list may be out of date: it couldn't be refreshed.",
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
  /** 09 §3.5's chips for a check-in still to hold. */
  status: { pending: 'Not started', in_progress: 'Draft' },
} as const;

