// Home's words: the dashboard (API-330). Plain words, sentence case. Counts and dates are formatted by the screens
// (en-IN, IST dates through spa/format.ts); the functions here only place them in a sentence.
import type { WsHomeAttention, WsHomeChecklistAudience, WsHomeChecklistStep, WsHomePeriodKey } from '@pms/contracts/api';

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
  /** The line after the greeting, which says what the page is for. */
  tagline: 'Here is what needs you, and where your work stands.',
  /** A share, whole: "62%". */
  percent: (n: number): string => `${n}%`,
  /** A figure that is a link is named with what it counts, not by the figure alone: "Goals to approve: 2". */
  linkName: (term: string, value: string): string => `${term}: ${value}`,
  /** Shown for a figure with nothing to average yet. */
  noValue: '–',
  /** The short words of a link at the end of a narrow card's heading; its full name is the card's own `all` text. */
  seeAll: 'See all',
  /** Dates and times in the attention list and the cards, around the date text the screens format. */
  when: {
    overdue: (days: number): string => `Overdue by ${plural(days, 'day', 'days')}`,
    dueToday: 'Due today',
    /** "Due Fri 11 Dec · in 2 days". */
    due: (date: string, days: number): string => `Due ${date} · in ${plural(days, 'day', 'days')}`,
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

  attention: {
    title: 'Needs your attention',
    note: 'Most urgent first.',
    showAll: (count: number): string => `Show all ${count}`,
    showFewer: 'Show fewer',
    empty: {
      title: 'Nothing needs you right now',
      body: 'Feedback you are asked for, reviews, goal updates and one-on-ones appear here as they come due.',
      action: 'Open your goals',
    },
    /** The kind's chip. */
    kind: {
      feedback_to_give: 'Feedback',
      self_review: 'Review',
      review_acknowledge: 'Review',
      assessments_waiting: 'Review',
      key_result_stale: 'Goal',
      target_behind: 'Target',
      action_items_due: 'Action item',
      meeting_soon: 'One-on-one',
      approvals_waiting: 'Approval',
      goal_returned: 'Goal',
      checkin: 'Check-in',
    } as const satisfies Record<WsHomeAttention['kind'] | 'checkin', string>,
    heading: (item: WsHomeAttention): string => {
      const group = item.id === null;
      switch (item.kind) {
        case 'feedback_to_give':
          return group ? `${plural(item.count, 'request is', 'requests are')} waiting for your feedback` : `Give your feedback: ${item.title ?? ''}`;
        case 'self_review':
          return 'Write your self review';
        case 'review_acknowledge':
          return 'Your review is ready to read';
        case 'assessments_waiting':
          return `${plural(item.count, 'manager review is', 'manager reviews are')} waiting for you`;
        case 'key_result_stale':
          return group ? `${plural(item.count, 'key result has', 'key results have')} had no update for 14 days` : `Update the key result: ${item.title ?? ''}`;
        case 'target_behind':
          return group ? `${plural(item.count, 'target is', 'targets are')} behind pace` : `${item.title ?? ''} is behind pace`;
        case 'action_items_due':
          return group
            ? `${plural(item.count, 'action item is', 'action items are')} due`
            : `${plural(item.count, 'action item', 'action items')} due from a one-on-one`;
        case 'meeting_soon':
          return group ? `${plural(item.count, 'one-on-one', 'one-on-ones')} in the next 7 days` : 'One-on-one coming up';
        case 'approvals_waiting':
          return `${plural(item.count, 'goal is', 'goals are')} waiting for your approval`;
        case 'goal_returned':
          return group ? `${plural(item.count, 'goal was', 'goals were')} sent back to you` : `Your goal was sent back: ${item.title ?? ''}`;
      }
    },
    /** The second line: a person, a goal or a cycle, when there is one. */
    detail: (item: WsHomeAttention): string | null => {
      if (item.id === null) return null;
      switch (item.kind) {
        case 'feedback_to_give':
          return item.detail === null ? 'About you' : `About ${item.detail}`;
        case 'self_review':
        case 'review_acknowledge':
        case 'assessments_waiting':
          return item.title;
        case 'key_result_stale':
          return item.detail;
        case 'target_behind':
          return item.detail;
        case 'action_items_due':
        case 'meeting_soon':
          return item.detail === null ? null : `With ${item.detail}`;
        default:
          return null;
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
    hidden: 'Getting started is hidden.',
    show: 'Show it again',
    hiddenToast: 'Getting started hidden',
    shownToast: 'Getting started is back',
    failed: "That couldn't be saved. Try again.",
    step: {
      first_goal: { title: 'Set your first goal', hint: 'Say what you want to achieve this quarter.', action: 'Set a goal' },
      key_result: { title: 'Add a key result', hint: 'Make the goal measurable, with a number to reach.', action: 'Add a key result' },
      progress_update: { title: 'Update your progress', hint: 'Record where a key result stands today.', action: 'Update progress' },
      one_on_one: { title: 'Schedule a one-on-one', hint: 'Put time in the diary with your manager or someone you manage.', action: 'Schedule one' },
      feedback: { title: 'Give a piece of feedback', hint: 'Tell a colleague what they did well, or what would help.', action: 'Give feedback' },
      approve_goal: { title: 'Approve a goal', hint: 'Goals your reports send you wait for your decision.', action: 'Open goals' },
      set_target: { title: 'Set a target for a report', hint: 'A number to reach over a period, such as calls made.', action: 'Set a target' },
      meet_reports: { title: 'Hold a one-on-one with each report', hint: 'One conversation with every person who reports to you.', action: 'Open one-on-ones' },
      add_people: { title: 'Add people', hint: 'Everyone who will use the workspace, and who they report to.', action: 'Add people' },
      departments: { title: 'Create departments', hint: 'So goals and people can be grouped.', action: 'Add a department' },
      company_goal: { title: 'Set a company objective', hint: 'The goal everyone else can align to.', action: 'Set an objective' },
      review_cycle: { title: 'Start a review cycle', hint: 'Opens self reviews and manager reviews for everyone.', action: 'Start a cycle' },
    } as const satisfies Record<WsHomeChecklistStep, { title: string; hint: string; action: string }>,
    /** A step's hint, with how far it is when it counts people: "One conversation with each. 2 people of 5 so far". */
    stepHint: (hint: string, progress: { done: number; total: number } | null): string =>
      progress !== null && progress.total > 0 ? `${hint} ${plural(progress.done, 'person', 'people')} of ${progress.total} so far` : hint,
  },

  period: {
    label: 'Period',
    month: 'This month',
    quarter: 'This quarter',
    year: 'This year',
    /** After a change: against the window before. */
    vs: { month: 'vs last month', quarter: 'vs last quarter', year: 'vs last year' } as const satisfies Record<WsHomePeriodKey, string>,
    noEarlier: 'No earlier period',
    points: 'points',
  },

  tiles: {
    progress: 'Average goal progress',
    atRisk: 'Goals needing a look',
    achievement: 'Average target achievement',
    behind: 'Targets behind pace',
    percent: '%',
    ofTotal: (n: number) => `of ${n}`,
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
      body: 'Set a goal with key results, and its progress shows up here.',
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
    title: 'One-on-ones',
    all: 'All one-on-ones',
    heldWord: (n: number) => (n === 1 ? 'one-on-one held' : 'one-on-ones held'),
    upNext: 'Up next',
    overdue: (n: number) => `${n} overdue`,
    with: (name: string) => `With ${name}`,
    actions: (n: number) => plural(n, 'action item', 'action items'),
    empty: {
      title: 'No one-on-ones booked',
      body: 'Book one with your manager or a report. It shows up here.',
      action: 'Schedule a one-on-one',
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
    title: 'Your team',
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
    cannotInvite: 'Not set up: share the sign-in link yourself',
    managePeople: 'Manage people',
  },
} as const;
