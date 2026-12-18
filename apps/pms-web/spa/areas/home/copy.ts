// Home's words: the dashboard (API-330). Plain words, sentence case. Counts and dates are formatted by the screens
// (en-IN, IST dates through spa/format.ts); the functions here only place them in a sentence.
import type { WsHomeAttention, WsHomeChecklistAudience, WsHomeChecklistStep } from '@pms/contracts/api';
import { plural, pointsWord } from '../../shared/counts.ts';
import { type PeriodState, periodLine } from '../../shared/period.ts';
import { GOALS_NEEDING_LOOK_LABEL } from '../../shared/status/goalAttention.ts';

export { plural };

export const HOME_PAGE = {
  title: 'Home',
  /** What the screen is for (ui-standards 5.8): the line under the title, the same in the page and its skeleton. */
  purpose: 'What needs you today, and what is coming up next.',
  /** The dashboard couldn't be read and there is nothing from an earlier read. */
  failed: "Your dashboard couldn't be loaded.",
  /** Under the title, by the hour. No name: a person's display name is not always a first name. */
  greeting: { morning: 'Good morning', afternoon: 'Good afternoon', evening: 'Good evening' },
  /** A share, whole: "62%". */
  percent: (n: number): string => `${n}%`,
  /** A figure that is a link is named with what it counts, not by the figure alone: "Goals to approve: 2". */
  linkName: (term: string, value: string): string => `${term}: ${value}`,
  /** Shown for a figure with nothing to average yet. */
  noValue: '—',
  /** The big figure of an average, rate or share over no items (ui-standards 4: a figure over nothing is not a zero). */
  noFigure: '—',
  /** The short words of a link at the end of a narrow card's heading; its full name is the card's own `all` text. */
  seeAll: 'See all',
  /** Dates and times in the attention list and the cards, around the date text the screens format. */
  when: {
    overdue: (days: number): string => `Overdue by ${plural(days, 'day', 'days')}`,
    /** After the kind, in a row's meta line: "1:1 · Was due Mon 7 Dec". The row's red glyph says it is late. */
    overdueSince: (date: string): string => `Was due ${date}`,
    dueToday: 'Due today',
    /** "Due Fri 11 Dec". */
    due: (date: string): string => `Due ${date}`,
    today: 'Today',
    tomorrow: 'Tomorrow',
  },
  /** The header's one primary action: the most useful next step for this person. */
  primary: {
    addPeople: 'Add people',
    firstGoal: 'Set your first goal',
    updateProgress: 'Update your goals',
    /** While an admin views as someone: nothing to write, so only a way in. */
    openGoals: 'Open goals',
  },
  /** The header's other action, in its overflow menu. */
  secondary: 'Schedule 1:1',
  /** Names the header's overflow menu. */
  moreActions: 'More actions',

  attention: {
    title: 'Needs your attention',
    /** The list is today's whatever quarter is chosen (it is a to-do list): its title says so when the quarter is not the running one. */
    titleToday: 'Needs your attention today',
    note: 'Most urgent first.',
    more: 'More for the attention list',
    open: { goals: 'Open goals', reviews: 'Open reviews', oneOnOnes: 'Open 1:1s' },
    viewAll: (count: number): string => `View all ${count}`,
    showFewer: 'Show fewer',
    /** One plain line, and nothing to press: there is nothing for the person to do. */
    empty: 'Nothing needs you right now.',
    /** While an admin views as someone: the check-in to-dos are left out on purpose, and the card says so, once, in a muted line. */
    checkinsHidden: 'Check-in to-dos are not shown while viewing.',
    /** The kind's chip. */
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
      checkin: 'Check-in',
    } as const satisfies Record<WsHomeAttention['kind'] | 'checkin', string>,
    /** What to do, said once: the person or the thing is named in the title and not again. */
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
          // short enough to stay whole on a phone: the kind and the date are on the line under it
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

  gettingStarted: {
    title: 'Getting started',
    note: 'First steps, ticked off as you do them.',
    tabsLabel: 'Getting started lists',
    audience: { everyone: 'For you', manager: 'As a manager', admin: 'As an admin' } as const satisfies Record<WsHomeChecklistAudience, string>,
    progress: (done: number, total: number) => `${done} of ${total} done`,
    progressLabel: 'Getting started progress',
    done: 'Done',
    tour: 'Take the tour',
    hide: 'Hide this list',
    /** Names the card's overflow menu, which holds the two actions above. */
    more: 'More for getting started',
    hidden: 'Getting started is hidden.',
    show: 'Show it again',
    hiddenToast: 'Getting started hidden',
    shownToast: 'Getting started is back',
    failed: "That couldn't be saved. Try again.",
    step: {
      first_goal: { title: 'Set your first goal', hint: 'Say what you want to achieve this quarter.' },
      key_result: { title: 'Add a key result', hint: 'Make the goal measurable, with a number to reach.' },
      progress_update: { title: 'Update your progress', hint: 'Record where a key result stands today.' },
      one_on_one: { title: 'Schedule a 1:1', hint: 'Put time in the diary with your manager or someone you manage.' },
      feedback: { title: 'Give a piece of feedback', hint: 'Tell a colleague what they did well, or what would help.' },
      approve_goal: { title: 'Approve a goal', hint: 'Goals your reports send you wait for your decision.' },
      set_target: { title: 'Set a target for a report', hint: 'A number to reach over a period, such as calls made.' },
      meet_reports: { title: 'Hold a 1:1 with each report', hint: 'One conversation with every person who reports to you.' },
      add_people: { title: 'Add people', hint: 'Everyone who will use the workspace, and who they report to.' },
      departments: { title: 'Create departments', hint: 'So goals and people can be grouped.' },
      company_goal: { title: 'Set a company goal', hint: 'Give everyone else a goal to align to.' },
      review_cycle: { title: 'Start a review cycle', hint: 'Opens self reviews and manager reviews for everyone.' },
    } as const satisfies Record<WsHomeChecklistStep, { title: string; hint: string }>,
    /** A step's hint, with how far it is when it counts people: "One conversation with each. 2 people of 5 so far". */
    stepHint: (hint: string, progress: { done: number; total: number } | null): string =>
      progress !== null && progress.total > 0 ? `${hint} ${plural(progress.done, 'person', 'people')} of ${progress.total} so far` : hint,
  },

  period: {
    label: 'Period',
    /** Names the picker: what it chooses. */
    quarter: 'Quarter',
    /** A quarter's words, from its key: "Q4 2026". */
    name: (key: string): string => `Q${key.slice(6)} ${key.slice(0, 4)}`,
    /** The quarter picker's words. */
    picker: {
      previous: 'Previous quarter',
      next: 'Next quarter',
      earliest: 'This is the earliest quarter',
      latest: 'This is the latest quarter',
      current: (label: string): string => `Current (${label})`,
      search: 'Search quarters',
      noMatches: 'No matches',
      none: 'No quarters',
    },
    /** After a change: against the quarter before. */
    vs: 'vs last quarter',
    /** What is missing, said under a figure when the quarter before had none to compare with (a change against nothing is not shown). */
    noGoalsBefore: 'No goals last quarter',
    noTargetsBefore: 'No targets last quarter',
    /** After a change in a percentage: "+4 pts", "+1 pt": the unit takes the change. */
    pts: pointsWord,
  },

  /** The four figures of Home. */
  kpis: {
    progress: 'Goal progress',
    /** How a goal's progress is worked out, as the tile's info says it. */
    progressInfo: "A goal's progress is the average of its key results and its targets. A target counts only up to its full value. A goal with neither takes the average of the goals aligned to it.",
    achievement: 'Target achievement',
    /** The average counts each target up to 100%, so one at 105% adds 100. */
    achievementInfo: 'The average achievement of your targets, each counted up to 100%.',
    held: '1:1s held',
    feedback: 'Feedback received',
    byMonth: (label: string): string => `${label}, by month`,
    viewHeld: 'View your 1:1s',
    /** The line under an average over no goals or no targets in the window. */
    noGoals: (state: PeriodState, name: string): string => (state === 'current' ? 'No goals this quarter yet.' : `No goals in ${name}.`),
    noTargets: (state: PeriodState, name: string): string => (state === 'current' ? 'No targets this quarter yet.' : `No targets in ${name}.`),
  },

  /** The progress chart: mine against my team's (or the company's). */
  progress: {
    /** Short enough to sit whole beside the view switch and the menu in a phone's card header (118 px at 15, in 129). */
    title: 'Progress over time',
    more: 'More for goal progress',
    open: 'Open goals',
    chartType: 'Chart type',
    asLine: 'Line',
    asColumns: 'Columns',
    mine: 'Mine',
    compare: { team: 'My team', company: 'Company' } as const,
    weekOf: (day: string): string => `Week ending ${day}`,
    /** A closed quarter reads in the past tense, and one that has not begun says so (shared/period.ts). */
    empty: (state: PeriodState, name: string): string => periodLine(state, name, { current: 'No progress recorded yet.', past: (q) => `No goal progress was recorded in ${q}.` }),
  },

  /** The review cycle gauge. */
  cycle: {
    title: 'Review cycle',
    more: 'More for review cycle',
    open: 'Open reviews',
    gauge: 'Review cycle completion',
    caption: 'of steps done',
    self: 'Self reviews',
    manager: 'Manager reviews',
    /** "3 of 8"; with nobody in the cycle, the count alone, never "of 0". */
    of: (done: number, total: number): string => (total > 0 ? `${done} of ${total}` : `${done}`),
    /** Under the gauge's dash when nobody is in the cycle. */
    nobody: 'No one in this cycle',
    nobodySummary: (name: string): string => `${name}: no one is in this cycle yet.`,
    summary: (name: string, percent: number, self: number, manager: number, total: number): string =>
      `${name}: ${percent}% of steps done. ${self} of ${plural(total, 'self review', 'self reviews')} and ${manager} of ${plural(total, 'manager review', 'manager reviews')} are in.`,
    /** One plain line; only an admin can start a cycle, so only an admin gets the quiet button. */
    empty: (state: PeriodState, name: string): string => periodLine(state, name, { current: 'No review cycle yet.', past: (q) => `No review cycle covered ${q}.` }),
    startCycle: 'Start a cycle',
  },

  /** The target achievement columns. */
  byMonth: {
    title: 'Achievement by month',
    /** The legend's name for the columns; its total is how far they moved over the months shown (_kit/seriesChange.ts), not the current month, which is the achievement tile's figure (ui-standards 5.3). */
    series: 'Achievement',
    more: 'More for target achievement',
    open: 'Open targets',
    reference: 'Target 100%',
    summary: (months: readonly { month: string; achievement: number | null }[]): string =>
      `${months.map((m) => `${m.month}: ${m.achievement === null ? 'no data' : `${m.achievement}%`}`).join('; ')}. The target is 100%.`,
    /** One plain line: a manager sets the targets, so the person has nothing to press. */
    empty: (state: PeriodState, name: string): string => periodLine(state, name, { current: 'No targets this quarter yet.', past: (q) => `No targets were set in ${q}.` }),
  },

  /** The next one-on-ones. */
  upNext: {
    title: 'Up next',
    /** The list is today's whatever quarter is chosen (the meetings booked from today): its title says so when the quarter is not the running one. */
    titleToday: 'Up next from today',
    more: 'More for up next',
    open: 'Open 1:1s',
    /** The action items are a row of "Needs your attention" when they are due; here they are only a way in, never a count (ui-standards 5.3). */
    openActions: 'Open action items',
    /** One plain line: what is booked in the next days is in "Needs your attention", and the header's menu offers "Schedule 1:1". */
    empty: 'Nothing else is booked.',
  },

  tiles: {
    progress: 'Average goal progress',
    atRisk: 'Goals needing a look',
    achievement: 'Average target achievement',
    behind: 'Targets behind pace',
    percent: '%',
    ofTotal: (n: number): string | undefined => (n > 0 ? `of ${n}` : undefined),
    viewGoals: 'View your goals',
    viewTargets: 'View your targets',
    viewBehind: 'View targets behind',
    sparkline: (label: string) => `${label}, last 6 weeks`,
  },

  feedback: {
    title: '360 feedback',
    all: 'All feedback',
    note: 'This period, except what is waiting for you.',
    requested: 'Requested by you',
    toGive: 'To give',
    received: 'Received',
    given: 'Given',
    waiting: 'Waiting for you',
    /** Each figure's link, named for what it opens: four links to four lists must not all read the same. */
    viewRequested: 'View feedback you requested',
    viewToGive: 'View feedback to give',
    viewReceived: 'View feedback you received',
    viewGiven: 'View feedback you gave',
    /** What `given` shows while an admin views as the person. */
    hidden: 'Hidden while viewing',
  },

  team: {
    figures: 'Team figures',
    title: 'Your team',
    more: 'More for your team',
    note: 'The people who report to you, at any level.',
    insights: 'Open Insights',
    reports: 'People',
    progress: 'Average goal progress',
    /** At risk and off track together, as the figure counts them. */
    atRisk: GOALS_NEEDING_LOOK_LABEL,
    behind: 'Targets behind pace',
    lookFirst: 'Look at these first',
    /** No one listed has anything that needs a look (the team page's rule); in a closed quarter, no goal or target did; one that has not begun says so. Worded without "your team", since a view-only reader has none of their own. */
    none: (state: PeriodState, name: string): string => periodLine(state, name, { current: 'No one needs a look right now.', past: (q) => `No goal or target needed a look in ${q}.` }),
    person: 'Person',
    progressShort: 'Goal progress',
    behindShort: 'Targets behind',
    behindChip: (n: number) => `${plural(n, 'target', 'targets')} behind`,
    noGoals: 'No goals yet',
    /** What an average over no goals says: the running quarter's own words, a closed one's past words with its name. */
    emptyAvg: (state: PeriodState, name: string): string => periodLine(state, name, { current: 'No goals this quarter yet.', past: (q) => `No goals were set in ${q}.` }),
  },

  setup: {
    title: 'Workspace set-up',
    more: 'More for workspace set-up',
    note: 'How far the workspace is set up.',
    people: 'People',
    /** Says who the figure counts: it is not the People page's "of" total. */
    peopleInfo: 'Everyone in the directory today. Deactivated people and invitees who start later are not counted.',
    departments: 'Departments',
    companyGoals: 'Company goals',
    cycle: 'Review cycle',
    invitations: 'Invitations',
    cycleActive: 'Active',
    cycleStarted: 'Started and finished',
    cycleNone: 'Not started',
    canInvite: 'Can be sent from here',
    cannotInvite: 'Share the link yourself',
    managePeople: 'Manage people',
  },
} as const;
