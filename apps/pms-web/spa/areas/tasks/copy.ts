// My tasks' words (09 SCR-02, §3.4, §3.5, §9.4; 12 CMP-35, CMP-47), built on proposal: AG-00 lifted the AG-01 gate
// for the proof of concept (14 §5), so AG-01 reconciles them with 09 later. Words 09 doesn't give are marked.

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
  /** 09 §3.4's verbs and objects. */
  hold: (person: string) => `Hold the check-in with ${person}`,
  acknowledge: (date: string) => `Acknowledge your check-in of ${date}`,
  /** A delegate's task: the manager they run it for (SCR-02, "for [manager]"). */
  forManager: (person: string) => `for ${person}`,
  /** 09 §3.5's chips for a check-in still to hold. */
  status: { pending: 'Not started', in_progress: 'Draft' },
} as const;

/** 12 CMP-35 DueBadge's patterns: the date first, the relative part beside it, never alone (UX-07, 09 §9.4). */
export const DUE = {
  /** "Due Fri 26 Feb · in 2 days"; "Due Wed 24 Feb · today" *(proposal: 09 §3.5's "Due today", with its date)*. */
  upcoming: (date: string, days: number) => `Due ${date} · ${days === 0 ? 'today' : days === 1 ? 'in 1 day' : `in ${days} days`}`,
  /** "Overdue by 2 days (was due Wed 9 Dec)" (UX-07). */
  overdue: (date: string, days: number) => `Overdue by ${days} ${days === 1 ? 'day' : 'days'} (was due ${date})`,
  /** A check-in in its grace period (BR-30; SCR-04's "it can still be submitted until Sat 5 Dec"). */
  grace: (overdue: string, closes: string) => `${overdue}: it can still be submitted until ${closes}`,
} as const;
