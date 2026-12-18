// My team's words: the team dashboard (API-360) and one person's page (API-361). Plain words, sentence case. Counts and dates are
// formatted by the screens (en-IN, IST dates through spa/format.ts); the functions here only place them in a sentence. A unit agrees
// with its number: copy gives it as a function of the count, never a fixed plural.
import type { WsInsightsReviewStage, WsTeamAttentionKind } from '@pms/contracts/api';
import { type PeriodState, periodLine } from '../../shared/period.ts';
import { plural, pointsWord } from '../../shared/counts.ts';
import { goalsNeedingLook } from '../../shared/status/goalAttention.ts';

export { plural };

/** The quarter in a sentence: "this quarter" for the running one, "in Q3 2026" for any other, so no tooltip says "the quarter" without saying which. */
const inQuarter = (state: PeriodState, name: string): string => (state === 'current' ? 'this quarter' : `in ${name}`);

const PERIOD = {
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
} as const;

/** The review stages, in the words of a chip. */
const STAGES = {
  awaiting_self: 'Self review',
  awaiting_manager: 'Manager review',
  in_calibration: 'Calibration',
  published: 'Published',
  acknowledged: 'Acknowledged',
} as const satisfies Record<WsInsightsReviewStage, string>;

/** A grade's place in its scale, said for a chip's accessible name where the label alone would not say. */
const TIERS = { top: 'top grade', upper: 'upper grade', middle: 'middle grade', lower: 'lower grade', bottom: 'lowest grade' } as const;

const KPI = {
  progress: 'Goal progress',
  achievement: 'Target achievement',
  held: '1:1s held',
  reviews: 'Reviews done',
  feedbackGiven: 'Feedback given',
  feedbackReceived: 'Feedback received',
  noGoals: (state: PeriodState, name: string): string => (state === 'current' ? 'No goals this quarter yet.' : `No goals in ${name}.`),
  noTargets: (state: PeriodState, name: string): string => (state === 'current' ? 'No targets this quarter yet.' : `No targets in ${name}.`),
  /** The definitions, in the info tooltips. */
  info: {
    progress: (state: PeriodState, name: string): string => `The average progress of your team's goals ${inQuarter(state, name)}, and its change against the goals of the quarter before when it ended. A goal's progress is the average of its key results and its targets. A target counts only up to its full value. A goal with neither takes the average of the goals aligned to it.`,
    achievement: "The average achievement of your team's targets, each counted up to 100%.",
    held: (state: PeriodState, name: string): string => `1:1s completed ${inQuarter(state, name)} with someone from your team taking part, each counted once.`,
    reviews: (state: PeriodState, name: string): string =>
      state === 'current' ? "How many of your team's reviews in the running review cycle have a manager review submitted." : `How many of your team's reviews in the review cycle for ${name} have a manager review submitted.`,
    feedbackGiven: (state: PeriodState, name: string): string => `Feedback your team gave unasked ${inQuarter(state, name)}, that you can see.`,
  },
  viewGoals: 'View the team’s goals',
  viewTargets: 'View the team’s targets',
  viewHeld: 'View 1:1s',
  viewReviews: 'View the team’s reviews',
  viewFeedback: 'View feedback',
  /** "of 12" after the figure. */
  of: (total: number): string => `of ${total}`,
  /** The line under the review figure: which cycle. */
  cycle: (name: string): string => name,
  /** The line under the feedback figure: the quarter it counts. */
  gaveIn: (state: PeriodState, name: string): string => (state === 'current' ? 'This quarter' : name),
} as const;

const ATTENTION = {
  title: 'Needs your attention',
  /** The list is today's whatever quarter is chosen (it is a to-do list), and its title says so when the quarter is not the running one. */
  titleToday: 'Needs your attention today',
  more: 'More for the attention list',
  empty: 'Nothing needs you right now.',
  viewAll: (count: number): string => `View all ${count}`,
  showFewer: 'Show fewer',
  kind: {
    checkins_overdue: (n: number): string => `${plural(n, 'check-in', 'check-ins')} overdue`,
    goals_not_updated: (n: number): string => `${plural(n, 'goal', 'goals')} not updated`,
    reviews_waiting: (): string => 'Manager review waiting',
    actions_overdue: (n: number): string => `${plural(n, 'action item', 'action items')} overdue`,
    goals_at_risk: goalsNeedingLook,
    targets_behind: (n: number): string => `${plural(n, 'target', 'targets')} behind pace`,
  } satisfies Record<WsTeamAttentionKind, (n: number) => string>,
} as const;

export const TEAM = {
  title: 'My team',
  /** What the screen is for (ui-standards 5.8): the line under the title, the same in the page and its skeleton. */
  purpose: 'Who on your team needs a look, and how the team is doing.',
  failed: "Your team couldn't be loaded.",
  /** The header's one line: how many people. */
  meta: (count: number): string => plural(count, 'person', 'people'),
  /** One plain line: the person can't fix it, so there is no button. */
  empty: 'No one reports to you yet.',
  toolbar: 'Team filters',
  filter: {
    label: 'Show',
    everyone: 'Everyone',
    direct: 'Direct reports',
    attention: 'Needs attention',
    search: 'Search options',
    noMatches: 'No matches',
  },
  period: PERIOD,
  kpi: KPI,
  people: {
    title: 'People',
    caption: 'People on your team',
    more: 'More for people',
    openInsights: 'Open Insights',
    columns: { person: 'Person', lastOneOnOne: 'Last 1:1', review: 'Review', progress: 'Goal progress', targets: 'Targets' },
    noMatch: { direct: 'No one reports to you directly.', attention: 'No one needs attention right now.' },
    stage: STAGES,
    none: '—',
    paging: { range: (from: number, to: number, total: number): string => `${from}–${to} of ${total}`, previous: 'Previous page', next: 'Next page', first: 'This is the first page', last: 'This is the last page' },
  },
  attention: ATTENTION,
  progress: {
    title: 'Team progress over time',
    series: 'Team',
    empty: (state: PeriodState, name: string): string => periodLine(state, name, { current: 'No goal progress recorded this quarter yet.', past: (q) => `No goal progress was recorded in ${q}.` }),
    weekOf: (day: string): string => `Week to ${day}`,
    chartType: 'Chart type',
    asLine: 'Line',
    asColumns: 'Columns',
    more: 'More for team progress over time',
    openGoals: 'Open the team’s goals',
    summary: (from: string, first: number, to: string, last: number): string => `The team went from ${first}% on ${from} to ${last}% on ${to}.`,
  },
  standing: {
    title: 'Goals by status',
    info: (state: PeriodState, name: string): string => `Goals of the team ${inQuarter(state, name)}, by how their owners say they are going, or were going when they were closed.`,
    on_track: 'On track',
    at_risk: 'At risk',
    off_track: 'Off track',
    empty: (state: PeriodState, name: string): string => periodLine(state, name, { current: 'No goals this quarter yet.', past: (q) => `No goals were set in ${q}.` }),
    goals: (n: number): string => plural(n, 'goal', 'goals'),
    more: 'More for goals by status',
    open: 'Open the team’s goals',
  },
  drawer: {
    open: 'Open performance',
    designation: (title: string | null, department: string | null): string => [title, department].filter((part) => part !== null && part !== '').join(' · '),
    noRole: 'No role or department on record',
    next: 'Next 1:1 with you',
    lastCheckin: 'Last check-in',
    review: 'Review',
    attention: 'Needs attention',
    /** The same line when the quarter is not the running one: what needs a look is today's whatever quarter is chosen. */
    attentionToday: 'Needs attention today',
    nothing: '—',
    none: '—',
    attentionNone: 'Nothing needs attention',
  },
  dates: { today: 'Today', tomorrow: 'Tomorrow' },
} as const;

/** The person page's words. */
export const PERSON = {
  title: 'Person',
  purpose: 'How this person is doing: their goals, targets and conversations.',
  failed: "This person's page couldn't be loaded.",
  back: { label: 'My team', href: '/team' },
  schedule: 'Schedule 1:1',
  /** The header's one line: designation, department and how long they have been here. */
  meta: (parts: readonly (string | null)[]): string => parts.filter((part): part is string => part !== null && part !== '').join(' · '),
  tenure: (years: number, months: number): string => {
    if (years === 0 && months === 0) return 'Joined this month';
    const y = years === 0 ? '' : plural(years, 'year', 'years');
    const m = months === 0 ? '' : plural(months, 'month', 'months');
    return `${[y, m].filter((part) => part !== '').join(' ')} here`;
  },
  toolbar: 'Person filters',
  /** The progress and achievement figures are this person's; the links under them open the team's lists, which are not filtered to one person, and say so. */
  kpi: { ...KPI, achievementInfo: "The average achievement of this person's targets, each counted up to 100%.", held: '1:1s held', feedback: 'Feedback received', viewGoals: 'View all of the team’s goals', viewTargets: 'View all of the team’s targets' },
  cards: {
    goals: {
      title: 'Goals',
      caption: (state: PeriodState, name: string): string => `This person's goals ${inQuarter(state, name)}`,
      empty: (state: PeriodState, name: string): string => periodLine(state, name, { current: 'No goals this quarter yet.', past: (q) => `No goals in ${q}.` }),
      columns: { goal: 'Goal', status: 'Status', progress: 'Progress' },
      more: 'More for goals',
      open: 'Open the team’s goals',
    },
    targets: {
      title: 'Targets',
      caption: (state: PeriodState, name: string): string => `This person's targets ${inQuarter(state, name)}`,
      empty: (state: PeriodState, name: string): string => periodLine(state, name, { current: 'No targets this quarter yet.', past: (q) => `No targets in ${q}.` }),
      columns: { target: 'Target', pace: 'Pace', achievement: 'Achievement' },
      more: 'More for targets',
      open: 'Open the team’s targets',
      pace: { ahead: 'Ahead', on_pace: 'On pace', behind: 'Behind pace' },
      notStarted: 'Not started',
      achievementName: (metric: string, text: string): string => `${metric}: ${text} of target`,
    },
    oneOnOnes: {
      title: '1:1s',
      caption: (state: PeriodState, name: string): string => `Your 1:1s with this person ${inQuarter(state, name)}`,
      empty: (state: PeriodState, name: string): string => periodLine(state, name, { current: 'You have no 1:1s with this person yet.', past: (q) => `You had no 1:1s with this person in ${q}.` }),
      scheduled: 'Scheduled',
      completed: 'Completed',
      lastHeld: 'Last held',
      openActions: 'Open action items',
      overdueActions: 'Overdue action items',
      more: 'More for 1:1s',
      open: 'Open 1:1s',
    },
    checkins: {
      title: 'Check-ins',
      last: 'Last check-in',
      next: 'Next due',
      overdue: 'Overdue',
      none: '—',
      noneDue: '—',
      empty: (state: PeriodState, name: string): string => periodLine(state, name, { current: 'No check-ins on record.', past: (q) => `No check-ins were held in ${q}.` }),
      more: 'More for check-ins',
      open: 'Open check-ins',
    },
    reviews: {
      title: 'Reviews',
      grades: 'Grades',
      noCycle: (state: PeriodState, name: string): string => periodLine(state, name, { current: 'No review in the running cycle.', past: (q) => `No review covered ${q}.` }),
      noGrades: (state: PeriodState, name: string): string => periodLine(state, name, { current: 'No published grades yet.', past: (q) => `No grades were published for ${q}.` }),
      empty: (state: PeriodState, name: string): string => periodLine(state, name, { current: 'No review or published grade yet.', past: (q) => `No review or grade covered ${q}.` }),
      more: 'More for reviews',
      open: 'Open the team’s reviews',
    },
    feedback: {
      title: 'Feedback',
      requested: 'Requested',
      given: 'Given',
      more: 'More for feedback',
      open: 'Open feedback',
      note: 'Counts only. What was said stays with the people it was said to.',
    },
  },
  stage: STAGES,
  tier: TIERS,
  overdueOn: (date: string): string => `Overdue since ${date}`,
  dueOn: (date: string): string => `Due ${date}`,
} as const;
