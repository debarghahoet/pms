// The insights area's words. Plain words, sentence case. Counts, dates and statuses only are ever shown here: never a
// goal's title, a note, an answer or a review's text. A person is never named in this file.
import type { WsInsightsReviewStage } from '@pms/contracts/api';
import { formatCount } from '../../format.ts';

/** A count for a short line: in full up to 99,999, then short ("12L"). */
const short = (n: number): string => n.toLocaleString('en-IN', n >= 100_000 ? { notation: 'compact', maximumFractionDigits: 1 } : {});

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
  /** What each tab is for (ui-standards 5.8): the line under the title, the same in the page and its skeleton. */
  purpose: {
    overview: 'The organisation at a glance: goals, feedback, reviews and what needs attention.',
    people: 'The same figures for each person, so you can see who needs support.',
  },
  /** The read failed and there is nothing from an earlier read. */
  failed: "Insights couldn't be loaded.",
  download: 'Download CSV',
  /** The page's line under its title: who the figures cover. */
  scope: (people: number, department: string | null): string =>
    department === null ? `${people.toLocaleString('en-IN')} ${plural(people, 'person', 'people')} you can see` : `${people.toLocaleString('en-IN')} ${plural(people, 'person', 'people')} in ${department}`,
  truncated: (shown: number, total: number): string =>
    `These figures cover the first ${shown.toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')} people, by name. Choose a department to see the rest.`,
  tabs: { label: 'Insight views', overview: 'Overview', people: 'People' },
  filters: {
    label: 'Insight filters',
    department: 'Department',
    allDepartments: 'All',
    departmentSearch: { search: 'Find department', noMatches: 'No departments match' },
    /** The People tab's search: names and roles. */
    search: 'Search names and roles',
  },
  /** A figure that has no value, and a share written out. */
  figures: {
    dash: '—',
    percent: (n: number): string => `${n}%`,
    /** A share of nothing among some is a count out of the total ("0 of 21"), never "0%". */
    outOf: (part: number, total: number): string => `${part.toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')}`,
  },
  attention: {
    title: 'Needs attention',
    info: 'What most needs a conversation, and the people behind it.',
    more: 'More for needs attention',
    /** A row's link name: it starts with the words and the figure the row shows (the figure in the Indian format, "1,20,000"), the figure set after its label with a colon so it reads as one, then says where it goes. */
    rowName: (line: string, n: number): string => `${line}: ${formatCount(n)}. See the people.`,
    rows: {
      goals_stale: 'Goals not updated in 14 days',
      goals_awaiting_approval: 'Goals waiting for approval',
      goals_off_track: 'Goals off track',
      meetings_none: 'People without a 1:1 in 30 days',
      targets_behind: 'Targets behind pace',
      feedback_pending: 'Feedback answers still waiting',
    },
  },
  /** A tile's helper is one short line, so it stays one line in a half-width tile at 360 px. */
  tiles: {
    label: 'Insight figures',
    goals: 'Active goals',
    goalsInfo: 'Goals that are active now, for everyone in view.',
    /** The line under the active goals: how many were updated, not how many were not (the attention list says that). */
    stale: (n: number, active: number): string => (n === 0 ? 'All updated' : `${short(active - n)} updated in 14 days`),
    noGoals: 'No goals yet',
    aligned: 'Aligned to a company goal',
    alignedInfo: 'Active goals that are a company goal or sit under one, as a share of all active goals.',
    /** The unit beside a count that is none of the active goals: "0" then "of 21" (never "0%"). */
    ofActive: (n: number): string => `of ${n.toLocaleString('en-IN')}`,
    unaligned: (n: number): string => (n === 0 ? 'All aligned' : `${short(n)} unaligned`),
    showUnaligned: 'See the people with goals that are not aligned',
    targets: 'Target achievement',
    targetsInfo: 'The average achievement of active targets whose period includes today, each counted up to 100%.',
    /** The line under the average: how many targets it is over. How many are behind is the attention list's row, so it is not said here too. */
    across: (count: number): string => (count === 1 ? 'One target' : `Across ${short(count)} targets`),
    showBehind: 'See the people with targets behind pace',
    noTargets: 'No targets yet',
    /** The unit of a share, written beside its figure. */
    percent: '%',
    meetings: '1:1s in 30 days',
    meetingsInfo: '1:1s held in the last 30 days, each counted once, against the 30 days before.',
    vsBefore: 'vs prior',
    noMeetings: 'None in 30 days',
    showHeld: 'See who held a 1:1',
    showNone: 'See who had no 1:1',
  },
  /** The weekly chart: goal updates and 1:1s held, side by side over the last 8 weeks. */
  activity: {
    title: 'Activity each week',
    info: 'Updates to key results and 1:1s held, in each of the last 8 weeks. A week is the 7 days up to its date.',
    chart: 'Goal updates and 1:1s held each week, last 8 weeks',
    goals: 'Goal updates',
    meetings: '1:1s held',
    week: (end: string): string => `Week to ${end}`,
    empty: 'No goal updates or 1:1s in the last 8 weeks.',
    more: 'More for activity each week',
  },
  goals: {
    title: 'Goals by status',
    info: 'Active goals by how their owners last said they are going.',
    chart: 'Active goals by status',
    empty: 'No active goals yet.',
    more: 'More for goals by status',
    statuses: { on_track: 'On track', at_risk: 'At risk', off_track: 'Off track' },
    see: { goals_on_track: 'People with goals on track', goals_at_risk: 'People with goals at risk', goals_off_track: 'People with goals off track' },
  },
  feedback: {
    title: 'Feedback',
    info: 'The share of feedback answers that have come back, for requests made in the last 90 days.',
    chart: 'Feedback answered',
    caption: 'answered',
    none: 'No feedback asked in the last 90 days.',
    summary: (responded: number, asked: number): string => (asked === 0 ? `${responded} answers back, for requests in the last 90 days` : `${responded} of ${asked} ${plural(asked, 'answer', 'answers')} back, for requests in the last 90 days`),
    /** The line under the ring: what the share is over. The answers still waiting are the attention list's row, so they are not said here too. */
    asked: (n: number): string => `${n.toLocaleString('en-IN')} ${plural(n, 'answer', 'answers')} asked for`,
    more: 'More for feedback',
  },
  reviews: {
    title: 'Reviews',
    info: 'Where each person is in the current review cycle, from what has been submitted. Everyone in the cycle except you.',
    chart: 'People at each stage of the review',
    noCycle: 'No review cycle is running.',
    more: 'More for reviews',
    cycleName: (name: string): string => name,
    cycleStates: { draft: 'Draft', self_review: 'Self review', manager_review: 'Manager review', calibration: 'Calibration', published: 'Published', closed: 'Closed' } as const,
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
  },
  empty: {
    /** An admin sees everyone; a manager sees the people they lead. */
    message: (everyone: boolean): string => `Figures appear once ${everyone ? 'people' : 'the people you lead'} set goals, hold 1:1s and answer feedback.`,
    action: 'Open goals',
  },
  people: {
    caption: 'Insights by person',
    cardTitle: 'People',
    info: 'Each person in view, with their goals, 1:1s, feedback and review. A column heading sorts the list.',
    more: 'More for people',
    pager: { range: (from: number, to: number, total: number): string => `${from}–${to} of ${total}`, previous: 'Previous page', next: 'Next page', first: 'This is the first page', last: 'This is the last page' },
    none: { message: 'No one matches this department.', noMatch: 'No one matches that search.', clear: 'Clear search', action: 'Show all departments', addMessage: 'Add people to see how their goals, targets and feedback are going.', add: 'Add people' },
    noValue: '—',
    never: 'Never',
    columns: {
      person: 'Person',
      goals: 'Goals',
      updated: 'Updated',
      offTrack: 'Off track',
      atRisk: 'At risk',
      aligned: 'Aligned',
      target: 'Achievement',
      lastOneOnOne: 'Last 1:1',
      /** Each cell names its two counts ("1 given · 3 received"), so the heading is one word. */
      feedback: 'Feedback',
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
      lastOneOnOne: 'Last 1:1',
      given: 'Feedback given',
      received: 'Feedback received',
      review: 'Review stage',
    } as const satisfies Record<InsightsSort, string>,
    /** Feedback given and received, as the table writes it: each count with its word. */
    feedbackPair: (given: string, received: string): string => `${given} given · ${received} received`,
    /** What the pair says, in words: the cell's tooltip, since the heading is one word. */
    feedbackTitle: (given: number, received: number): string =>
      given === 0 && received === 0 ? 'No feedback given or received' : `Feedback given ${given.toLocaleString('en-IN')}, received ${received.toLocaleString('en-IN')}`,
    noRole: 'No designation yet',
    role: (designation: string | null, department: string | null): string => [designation, department].filter((x) => x !== null && x !== '').join(' · '),
    noReview: 'Not in the cycle',
  },
  /** The drawer of a figure: who is behind it. */
  drawer: {
    count: (n: number): string => `${n} ${plural(n, 'person', 'people')}`,
    none: 'No one is behind this figure right now.',
    unit: {
      goals_on_track: (n: number): string => `${n} ${plural(n, 'goal', 'goals')}`,
      goals_at_risk: (n: number): string => `${n} ${plural(n, 'goal', 'goals')}`,
      goals_off_track: (n: number): string => `${n} ${plural(n, 'goal', 'goals')}`,
      goals_stale: (n: number): string => `${n} ${plural(n, 'goal', 'goals')}`,
      goals_unaligned: (n: number): string => `${n} ${plural(n, 'goal', 'goals')}`,
      goals_awaiting_approval: (n: number): string => `${n} ${plural(n, 'goal', 'goals')}`,
      targets_behind: (n: number): string => `${n} ${plural(n, 'target', 'targets')}`,
      meetings_held: (n: number): string => `${n} ${plural(n, '1:1', '1:1s')}`,
      meetings_none: (): string => '',
      feedback_pending: (n: number): string => `${n} ${plural(n, 'answer', 'answers')}`,
      review_awaiting_self: (): string => '',
      review_awaiting_manager: (): string => '',
      review_in_calibration: (): string => '',
      review_published: (): string => '',
      review_acknowledged: (): string => '',
    } as const satisfies Record<InsightsFigure, (n: number) => string>,
    lastOn: (date: string): string => `Last 1:1 ${date}`,
    noLast: 'No 1:1 on record',
    titles: {
      goals_on_track: 'People with goals on track',
      goals_at_risk: 'People with goals at risk',
      goals_off_track: 'People with goals off track',
      goals_stale: 'People with goals not updated in 14 days',
      goals_unaligned: 'People with goals not aligned to a company goal',
      goals_awaiting_approval: 'People with goals waiting for approval',
      targets_behind: 'People with targets behind pace',
      meetings_held: 'People who held a 1:1 in 30 days',
      meetings_none: 'People without a 1:1 in 30 days',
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
    missing: "This person isn't in the figures any more.",
    goals: 'Active goals',
    goalsValue: (goals: number, onTrack: number, atRisk: number, offTrack: number): string =>
      goals === 0 ? 'None' : `${goals} ${plural(goals, 'goal', 'goals')}: ${onTrack} on track, ${atRisk} at risk, ${offTrack} off track`,
    stale: 'Not updated in 14 days',
    approval: 'Goals waiting for approval',
    aligned: 'Aligned to a company goal',
    targets: 'Targets',
    targetsValue: (count: number, behind: number, achievement: number | null): string =>
      count === 0 ? 'None' : `${count} ${plural(count, 'target', 'targets')}: ${behind} behind pace${achievement === null ? '' : `, ${achievement}% achieved on average`}`,
    oneOnOnes: '1:1s in 30 days',
    last: 'Latest 1:1',
    feedbackAbout: 'Feedback about them (last 90 days)',
    feedbackAboutValue: (responded: number, pending: number, received: number): string => `${responded} answered, ${pending} waiting, ${received} received`,
    feedbackGiven: 'Feedback they gave (last 90 days)',
    review: 'Review in the current cycle',
  },
  csv: {
    header: ['Name', 'Designation', 'Department', 'Active goals', 'Updated in 14 days', 'Off track', 'At risk', 'Aligned (%)', 'Targets', 'Targets behind pace', 'Target achievement (%)', '1:1s in 30 days', 'Latest 1:1', 'Feedback given', 'Feedback received', 'Review stage'],
    done: (people: number): string => `CSV downloaded: ${people} ${plural(people, 'person', 'people')}`,
    file: (today: string): string => `insights-${today}.csv`,
  },
} as const;
