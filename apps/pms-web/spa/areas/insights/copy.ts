// The insights area's words. Plain words, sentence case. Counts, dates and statuses only are ever shown here: never a
// goal's title, a note, an answer or a review's text. A person is never named in this file.
import type { WsInsightsReviewStage } from '@pms/contracts/api';

const plural = (n: number, one: string, many: string): string => `${n === 1 ? one : many}`;

export type InsightsTab = 'overview' | 'people';
export type InsightsFigure =
  | 'goals_on_track'
  | 'goals_at_risk'
  | 'goals_off_track'
  | 'goals_stale'
  | 'goals_unaligned'
  | 'goals_awaiting_approval'
  | 'targets_behind'
  | 'meetings_held'
  | 'meetings_none'
  | 'feedback_pending'
  | 'review_awaiting_self'
  | 'review_awaiting_manager'
  | 'review_in_calibration'
  | 'review_published'
  | 'review_acknowledged';
export type InsightsSort =
  | 'name'
  | 'goals'
  | 'updated'
  | 'offTrack'
  | 'atRisk'
  | 'aligned'
  | 'target'
  | 'lastOneOnOne'
  | 'given'
  | 'received'
  | 'review';

export const INSIGHTS = {
  title: 'Insights',
  /** The read failed and there is nothing from an earlier read. */
  failed: "Insights couldn't be loaded.",
  download: 'Download CSV',
  /** The page's line under its title: who the figures cover. */
  scope: (people: number, department: string | null): string =>
    `${department === null ? 'Everyone you can see' : department}: ${people.toLocaleString('en-IN')} ${plural(people, 'person', 'people')}`,
  truncated: (shown: number, total: number): string =>
    `These figures cover the first ${shown.toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')} people, by name. Choose a department to see the rest.`,
  tabs: { label: 'Insight views', overview: 'Overview', people: 'People' },
  filters: {
    label: 'Insight filters',
    department: 'Department',
    allDepartments: 'All departments',
    sortBy: 'Sort by',
    order: 'Order',
    ascending: 'Ascending',
    descending: 'Descending',
  },
  /** A figure that has no value, and a share written out. */
  figures: { dash: '–', percent: (n: number): string => `${n}%` },
  attention: {
    title: 'Needs attention',
    note: 'What most needs a conversation, and the people behind it.',
    none: 'None',
    see: 'See people',
    /** The link's name for a screen reader: its words, then which line it is on, as six lines share the words. */
    seeLabel: (line: string): string => `See people: ${line}`,
    rows: {
      goals_stale: 'Goals not updated in 14 days',
      goals_awaiting_approval: 'Goals waiting for approval',
      goals_off_track: 'Goals off track',
      meetings_none: 'People without a one-on-one in 30 days',
      targets_behind: 'Targets behind pace',
      feedback_pending: 'Feedback answers still waiting',
    },
  },
  /** A tile's helper is one short line (it is the link to the people), so it stays one line in a half-width tile at 390 px. */
  tiles: {
    goals: 'Active goals',
    goalsUnit: (n: number): string => (n === 1 ? 'goal' : 'goals'),
    stale: (n: number): string => (n === 0 ? 'All updated' : `${n} not updated`),
    noGoals: 'No goals yet',
    aligned: 'Aligned to a company goal',
    unaligned: (n: number): string => (n === 0 ? 'All aligned' : `${n} not aligned`),
    targets: 'Target achievement',
    behind: (behind: number, count: number): string => `${behind} of ${count} behind`,
    noTargets: 'No targets yet',
    /** The unit of a share, written beside its figure. */
    percent: '%',
    meetings: 'One-on-ones held',
    meetingsUnit: 'in 30 days',
    vsBefore: 'vs prior',
    noMeetings: 'None in 30 days',
  },
  goals: {
    title: 'Goals by status',
    chart: 'Active goals by status',
    empty: 'No active goals yet.',
    trend: 'Goal updates each week',
    trendLabel: 'Goal updates each week, last 8 weeks',
    trendNone: 'No goal updates in the last 8 weeks',
    statuses: { on_track: 'On track', at_risk: 'At risk', off_track: 'Off track' },
    see: { goals_on_track: 'On track', goals_at_risk: 'At risk', goals_off_track: 'Off track' },
    seeLabel: 'See the people with goals that are',
  },
  oneOnOnes: {
    title: 'One-on-ones',
    trend: 'One-on-ones held each week',
    trendLabel: 'One-on-ones held each week, last 8 weeks',
    trendNone: 'No one-on-ones held in the last 8 weeks',
    without: (n: number): string => (n === 0 ? 'Everyone had a one-on-one in 30 days' : `${n} ${plural(n, 'person', 'people')} without one in 30 days`),
    held: 'See who held one',
  },
  feedback: {
    title: 'Feedback',
    chart: 'Feedback answered',
    caption: 'answered',
    none: 'No feedback asked in the last 90 days.',
    summary: (responded: number, asked: number): string => `${responded} of ${asked} ${plural(asked, 'answer', 'answers')} back, for requests in the last 90 days`,
    waiting: (n: number): string => (n === 0 ? 'No answers waiting' : `${n} ${plural(n, 'answer', 'answers')} still waiting`),
  },
  reviews: {
    title: 'Reviews',
    chart: 'Manager reviews submitted',
    caption: 'manager reviews in',
    noCycle: 'No review cycle is running. When one starts, its progress shows here.',
    cycle: (name: string, state: string): string => `${name}, ${state}`,
    states: {
      self_review: 'self review',
      manager_review: 'manager review',
      calibration: 'calibration',
      published: 'published',
    } as Readonly<Record<string, string>>,
    stages: {
      awaiting_self: 'Waiting for the self review',
      awaiting_manager: 'Waiting for the manager review',
      in_calibration: 'In calibration',
      published: 'Published',
      acknowledged: 'Acknowledged',
    } as const satisfies Record<WsInsightsReviewStage, string>,
    stageShort: {
      awaiting_self: 'Self review due',
      awaiting_manager: 'Manager review due',
      in_calibration: 'In calibration',
      published: 'Published',
      acknowledged: 'Acknowledged',
    } as const satisfies Record<WsInsightsReviewStage, string>,
    share: (n: number, total: number): string => `${n} of ${total}`,
  },
  empty: {
    title: 'Nothing to measure yet',
    body: 'Figures appear as the people you lead set goals, take on targets, hold one-on-ones and answer feedback.',
    action: 'Open goals',
  },
  people: {
    caption: 'Insights by person',
    none: { title: 'No one to show', body: 'No one matches this department.', action: 'Show all departments', addTitle: 'No people yet', addBody: 'Add people to see how their goals, targets and feedback are going.', add: 'Add people' },
    noValue: 'None yet',
    never: 'Never',
    columns: {
      person: 'Person',
      goals: 'Goals',
      updated: 'Updated in 14 days',
      offTrack: 'Off track',
      atRisk: 'At risk',
      aligned: 'Aligned',
      target: 'Target achievement',
      lastOneOnOne: 'Last one-on-one',
      feedback: 'Feedback given and received',
      review: 'Review',
    },
    sorts: {
      name: 'Name',
      goals: 'Goals',
      updated: 'Updated in 14 days',
      offTrack: 'Off track',
      atRisk: 'At risk',
      aligned: 'Aligned share',
      target: 'Target achievement',
      lastOneOnOne: 'Last one-on-one',
      given: 'Feedback given',
      received: 'Feedback received',
      review: 'Review stage',
    } as const satisfies Record<InsightsSort, string>,
    /** Feedback given and received, as the table writes it: "1 / 2". */
    feedbackPair: (given: string, received: string): string => `${given} / ${received}`,
    noRole: 'No designation yet',
    role: (designation: string | null, department: string | null): string => [designation, department].filter((x) => x !== null && x !== '').join(' · '),
    noReview: 'Not in the cycle',
  },
  /** The drawer of a figure: who is behind it. */
  drawer: {
    count: (n: number): string => `${n} ${plural(n, 'person', 'people')}`,
    none: { title: 'No one', body: 'No one is behind this figure right now.' },
    unit: {
      goals_on_track: (n: number): string => `${n} ${plural(n, 'goal', 'goals')}`,
      goals_at_risk: (n: number): string => `${n} ${plural(n, 'goal', 'goals')}`,
      goals_off_track: (n: number): string => `${n} ${plural(n, 'goal', 'goals')}`,
      goals_stale: (n: number): string => `${n} ${plural(n, 'goal', 'goals')}`,
      goals_unaligned: (n: number): string => `${n} ${plural(n, 'goal', 'goals')}`,
      goals_awaiting_approval: (n: number): string => `${n} ${plural(n, 'goal', 'goals')}`,
      targets_behind: (n: number): string => `${n} ${plural(n, 'target', 'targets')}`,
      meetings_held: (n: number): string => `${n} ${plural(n, 'one-on-one', 'one-on-ones')}`,
      meetings_none: (): string => '',
      feedback_pending: (n: number): string => `${n} ${plural(n, 'answer', 'answers')}`,
      review_awaiting_self: (): string => '',
      review_awaiting_manager: (): string => '',
      review_in_calibration: (): string => '',
      review_published: (): string => '',
      review_acknowledged: (): string => '',
    } as const satisfies Record<InsightsFigure, (n: number) => string>,
    lastOn: (date: string): string => `Last one-on-one ${date}`,
    noLast: 'No one-on-one on record',
    titles: {
      goals_on_track: 'People with goals on track',
      goals_at_risk: 'People with goals at risk',
      goals_off_track: 'People with goals off track',
      goals_stale: 'People with goals not updated in 14 days',
      goals_unaligned: 'People with goals not aligned to a company goal',
      goals_awaiting_approval: 'People with goals waiting for approval',
      targets_behind: 'People with targets behind pace',
      meetings_held: 'People who held a one-on-one in 30 days',
      meetings_none: 'People without a one-on-one in 30 days',
      feedback_pending: 'People waiting for feedback answers',
      review_awaiting_self: 'Reviews waiting for the self review',
      review_awaiting_manager: 'Reviews waiting for the manager review',
      review_in_calibration: 'Reviews in calibration',
      review_published: 'Reviews published',
      review_acknowledged: 'Reviews acknowledged',
    } as const satisfies Record<InsightsFigure, string>,
    close: 'Close',
  },
  /** One person's figures, in a drawer opened from the table. */
  person: {
    title: 'Figures for this person',
    missing: "This person isn't in the figures any more. Choose someone else from the list.",
    goals: 'Active goals',
    goalsValue: (goals: number, onTrack: number, atRisk: number, offTrack: number): string =>
      goals === 0 ? 'None' : `${goals}: ${onTrack} on track, ${atRisk} at risk, ${offTrack} off track`,
    stale: 'Not updated in 14 days',
    approval: 'Goals waiting for approval',
    aligned: 'Aligned to a company goal',
    targets: 'Targets',
    targetsValue: (count: number, behind: number, achievement: number | null): string =>
      count === 0 ? 'None' : `${count}: ${behind} behind pace, ${achievement ?? 0}% achieved on average`,
    oneOnOnes: 'One-on-ones in 30 days',
    last: 'Latest one-on-one',
    feedbackAbout: 'Feedback about them (last 90 days)',
    feedbackAboutValue: (responded: number, pending: number, received: number): string => `${responded} answered, ${pending} waiting, ${received} received`,
    feedbackGiven: 'Feedback they gave (last 90 days)',
    review: 'Review in the current cycle',
  },
  csv: {
    header: ['Name', 'Designation', 'Department', 'Active goals', 'Updated in 14 days', 'Off track', 'At risk', 'Aligned (%)', 'Targets', 'Targets behind pace', 'Target achievement (%)', 'One-on-ones in 30 days', 'Latest one-on-one', 'Feedback given', 'Feedback received', 'Review stage'],
    done: (people: number): string => `CSV downloaded: ${people} ${plural(people, 'person', 'people')}`,
    file: (today: string): string => `insights-${today}.csv`,
  },
} as const;
