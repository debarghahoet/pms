// Home's words: the dashboard (API-330). Plain words, sentence case. Counts and dates are formatted by the screens
// (en-IN, IST dates through spa/format.ts); the functions here only place them in a sentence.
import type { WsHomeAttention, WsHomeChecklistAudience, WsHomeChecklistStep } from '@pms/contracts/api';

/** "1 goal", "3 goals": a count and its noun, for the sentences here and the helpers that build them. */
export const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export const HOME_PAGE = {
  title: 'Home',
  /** The dashboard couldn't be read and there is nothing from an earlier read. */
  failed: "Your dashboard couldn't be loaded.",
  greeting: {
    morning: (name: string) => `Good morning, ${name}.`,
    afternoon: (name: string) => `Good afternoon, ${name}.`,
    evening: (name: string) => `Good evening, ${name}.`,
  },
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
    /** "Tomorrow at 15:30 IST". */
    at: (day: string, time: string): string => `${day} at ${time} IST`,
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
    note: 'Most urgent first.',
    more: 'More for needs your attention',
    open: { goals: 'Open goals', reviews: 'Open reviews', oneOnOnes: 'Open 1:1s' },
    viewAll: (count: number): string => `View all ${count}`,
    showFewer: 'Show fewer',
    /** One plain line, and nothing to press: there is nothing for the person to do. */
    empty: 'Nothing needs you right now.',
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
          return group ? `${plural(item.count, 'key result needs', 'key results need')} an update` : `${item.title ?? 'A key result'} needs an update`;
        case 'target_behind':
          return group ? `${plural(item.count, 'target is', 'targets are')} behind pace` : `${item.title ?? 'A target'} is behind pace`;
        case 'action_items_due':
          return about === '' ? `${plural(item.count, 'action item', 'action items')} from your 1:1s` : `${plural(item.count, 'action item', 'action items')} from your 1:1 with ${about}`;
        case 'meeting_soon':
          return group ? `${plural(item.count, '1:1', '1:1s')} in the next 7 days` : `1:1 with ${about}`;
        case 'approvals_waiting':
          return `${plural(item.count, 'goal is', 'goals are')} waiting for your approval`;
        case 'goal_returned':
          return group ? `${plural(item.count, 'goal was', 'goals were')} sent back to you` : `Revise ${item.title ?? 'your goal'}`;
      }
    },
  },

  gettingStarted: {
    title: 'Getting started',
    note: 'First steps, ticked off as you do them.',
    fold: 'Hide steps',
    unfold: 'Show steps',
    tabsLabel: 'Getting started lists',
    audience: { everyone: 'For you', manager: 'As a manager', admin: 'As an admin' } as const satisfies Record<WsHomeChecklistAudience, string>,
    progress: (done: number, total: number) => `${done} of ${total} done`,
    progressLabel: 'Getting started progress',
    done: 'Done',
    tour: 'Take the tour',
    hide: 'Hide this list',
    /** Names the card's overflow menu, which holds the three actions above. */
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
      company_goal: { title: 'Set a company objective', hint: 'The goal everyone else can align to.' },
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
    /** Where nothing of the person's was in the quarter before: a change against it would be against nothing. */
    noEarlier: 'No earlier quarter',
    points: 'points',
    /** After a change in a percentage: "+4 pts". */
    pts: 'pts',
  },

  /** The four figures of Home. */
  kpis: {
    progress: 'Goal progress',
    achievement: 'Target achievement',
    held: '1:1s held',
    feedback: 'Feedback received',
    byMonth: (label: string): string => `${label}, by month`,
    viewHeld: 'View your 1:1s',
    /** The line under an average over no goals or no targets in the window. */
    noGoals: 'No goals in this quarter',
    noTargets: 'No targets in this quarter',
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
    empty: 'No progress recorded yet.',
    /** The legend's figure for a line: how far it moved in the latest week, so the figure is not the progress tile's (ui-standards 5.3). */
    change: (points: number): string => (points === 0 ? 'No change vs last week' : `${points > 0 ? '+' : '−'}${Math.abs(points)} pts vs last week`),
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
      `${name}: ${percent}% of steps done. ${self} of ${total} self reviews and ${manager} of ${total} manager reviews are in.`,
    /** One plain line; only an admin can start a cycle, so only an admin gets the quiet button. */
    empty: 'No review cycle yet.',
    startCycle: 'Start a cycle',
  },

  /** The target achievement columns. */
  byMonth: {
    title: 'Achievement by month',
    /** The legend's name for the columns; its figure is how far the latest month moved, so it is not the achievement tile's (ui-standards 5.3). */
    series: 'Achievement',
    change: (points: number): string => (points === 0 ? 'No change vs last month' : `${points > 0 ? '+' : '−'}${Math.abs(points)} pts vs last month`),
    more: 'More for target achievement',
    open: 'Open targets',
    reference: 'Target 100%',
    summary: (months: readonly { month: string; achievement: number | null }[]): string =>
      `${months.map((m) => `${m.month}: ${m.achievement === null ? 'no data' : `${m.achievement}%`}`).join('; ')}. The target is 100%.`,
    /** One plain line: a manager sets the targets, so the person has nothing to press. */
    empty: 'No targets yet.',
  },

  /** The next one-on-ones. */
  upNext: {
    title: 'Up next',
    more: 'More for up next',
    open: 'Open 1:1s',
    actions: (n: number): string => plural(n, 'action item', 'action items'),
    overdue: (n: number): string => `${n} overdue`,
    /** One plain line: the header's menu already offers "Schedule 1:1". */
    empty: 'No 1:1s booked.',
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

  goals: {
    title: 'Your goals',
    all: 'All goals',
    ringLabel: 'Overall goal progress',
    ringCaption: (n: number) => `of ${plural(n, 'goal', 'goals')}`,
    chartLabel: 'Goals by status',
    status: { on_track: 'On track', at_risk: 'At risk', off_track: 'Off track', closed: 'Closed' },
    topTitle: 'Look at these first',
    keyResults: (n: number) => plural(n, 'key result', 'key results'),
    count: (n: number) => plural(n, 'goal', 'goals'),
    /** After a change in the count: "up 2 goals". */
    unit: 'goals',
    /** The stacked bar in words, for a screen reader. */
    chartSummary: (g: { onTrack: number; atRisk: number; offTrack: number; closed: number; total: number }) =>
      `${g.onTrack} on track, ${g.atRisk} at risk, ${g.offTrack} off track and ${g.closed} closed, of ${plural(g.total, 'goal', 'goals')}.`,
    drafts: (total: number, returned: number) =>
      returned > 0 ? `${plural(total, 'draft', 'drafts')}, ${returned} sent back` : plural(total, 'draft', 'drafts'),
    empty: {
      title: 'No goals in this period',
      body: 'Set a goal with key results. Its progress shows up here.',
      action: 'Set a goal',
    },
  },

  targets: {
    title: 'Your targets',
    all: 'All targets',
    pace: { ahead: 'Ahead', on_pace: 'On pace', behind: 'Behind', notStarted: 'Not started' },
    achieved: (n: number) => `${n}% of target`,
    count: (n: number) => plural(n, 'target', 'targets'),
    empty: {
      title: 'No targets in this period',
      body: 'A manager sets a target for a number you work towards. It shows up here.',
      action: 'Open targets',
    },
  },

  oneOnOnes: {
    title: '1:1s',
    all: 'All 1:1s',
    heldWord: (n: number) => (n === 1 ? '1:1 held' : '1:1s held'),
    upNext: 'Up next',
    overdue: (n: number) => `${n} overdue`,
    with: (name: string) => `With ${name}`,
    actions: (n: number) => plural(n, 'action item', 'action items'),
    empty: {
      title: 'No 1:1s booked',
      body: 'Book one with your manager or a report. It shows up here.',
      action: 'Schedule a 1:1',
    },
  },

  review: {
    title: 'Your review',
    open: 'Open reviews',
    stage: {
      draft: 'Not started',
      self_review: 'Self review',
      manager_review: 'With your manager',
      calibration: 'Being calibrated',
      published: 'Published',
      closed: 'Closed',
    },
    next: {
      write_self: 'Write your self review',
      wait: 'Nothing to do yet. Your manager and the review team are working on it.',
      acknowledge: 'Read your review and acknowledge it',
      done: 'You have acknowledged this review',
    },
    due: (date: string) => `Self review due ${date}`,
    grade: 'Your grade',
    empty: {
      title: 'No review cycle yet',
      body: 'When a review cycle starts, your self review and your result appear here.',
      adminBody: 'Start a cycle to open self reviews and manager reviews for everyone.',
      action: 'Open reviews',
      adminAction: 'Start a review cycle',
    },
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
    atRisk: 'Goals at risk or off track',
    behind: 'Targets behind pace',
    approvals: 'Goals to approve',
    assessments: 'Manager reviews to write',
    lookFirst: 'Look at these first',
    person: 'Person',
    progressShort: 'Goal progress',
    behindShort: 'Targets behind',
    behindChip: (n: number) => `${plural(n, 'target', 'targets')} behind`,
    noGoals: 'No goals yet',
    emptyAvg: 'No goals yet',
  },

  setup: {
    title: 'Workspace set-up',
    more: 'More for workspace set-up',
    note: 'How far the workspace is set up.',
    people: 'People',
    departments: 'Departments',
    companyGoals: 'Company objectives',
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
