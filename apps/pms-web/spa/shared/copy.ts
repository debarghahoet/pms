// The words the shared page states use when a page gives none of its own.

export const PAGE_STATES = {
  /** A read that failed, with nothing to show in its place: what happened, then what to do (the button). */
  failed: "This page couldn't be loaded.",
  /** A read that failed where an earlier one is still on the page. */
  outOfDate: "This may be out of date: it couldn't be refreshed.",
  /** Reads the page again. Not "Try again": the notice bar's button, which may show too, only asks if the service answers. */
  reload: 'Load again',
  reloading: 'Loading…',
  /** A write the API refused without a sentence of its own. */
  notSaved: "That couldn't be saved. Check it and try again.",
} as const;

/** PersonPicker's words (shared/PersonPicker.tsx). A caller gives the label: who the person is for ("Owner"). */
export const PERSON_PICKER = {
  placeholder: 'Search by name',
  /** In the open list, while a search runs and there is nothing to show yet. */
  searching: 'Searching people…',
  /** In the open list, when the search found nobody. */
  none: 'No people match. Check the spelling, or search by first name.',
  /** In the open list, when the search couldn't be read. The shell's notice bar says why, when it knows. */
  failed: "People couldn't be loaded. Type again to search again.",
} as const;

/** A check-in task's words (shared/tasks.ts), used by My tasks and Home's attention list alike. */
export const TASK_WORDS = {
  /** 09 §3.4's verbs and objects. */
  hold: (person: string) => `Hold the check-in with ${person}`,
  acknowledge: (date: string) => `Acknowledge your check-in of ${date}`,
  /** 12 CMP-35 DueBadge's patterns: the date first, the relative part beside it, never alone (UX-07, 09 §9.4). */
  due: {
    /** "Due Fri 26 Feb · in 2 days"; "Due Wed 24 Feb · today" *(proposal: 09 §3.5's "Due today", with its date)*. */
    upcoming: (date: string, days: number) => `Due ${date} · ${days === 0 ? 'today' : days === 1 ? 'in 1 day' : `in ${days} days`}`,
    /** "Overdue by 2 days (was due Wed 9 Dec)" (UX-07). */
    overdue: (date: string, days: number) => `Overdue by ${days} ${days === 1 ? 'day' : 'days'} (was due ${date})`,
    /** A check-in in its grace period (BR-30; SCR-04's "it can still be submitted until Sat 5 Dec"). */
    grace: (overdue: string, closes: string) => `${overdue}: it can still be submitted until ${closes}`,
  },
} as const;
