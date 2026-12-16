// The home dashboard (API-330 to API-339; paths under /api/v1/home): one read that answers "where do I stand?" for the
// signed-in person, from the workspace's own tables, and one write that remembers which getting-started lists they have
// hidden. Titles, names, counts, dates and statuses only: never the text of a note, an action item or a feedback answer,
// and never a reviewer. A manager's block is the people below them; an admin's block is the workspace's set-up.
import { z } from 'zod';
import { BusinessDate, Count, Id } from './http.ts';
import { DisplayName } from './refs.ts';
import { WsTeamAttentionCounts } from './ws-attention.ts';
import { WS_PROGRESS_STATUS, WS_REVIEW_CYCLE_STATE } from './ws-enums.ts';
import { WS_SERIES_WEEKS_MAX } from './ws-figures.ts';
import type { WsEndpoint } from './ws-org.ts';

/**
 * A calendar quarter, `YYYY-Qn` (`2026-Q4`): the window every figure is read for. The default is the quarter that holds
 * today's IST date; one after it is refused (VALIDATION_FAILED, field `period`), as is anything that is not a quarter key.
 */
export const WsHomeQuarter = z.string().regex(/^\d{4}-Q[1-4]$/);
export type WsHomeQuarter = z.infer<typeof WsHomeQuarter>;

/** The most quarters the picker is offered: ten years, the same scale the kit's picker is tested at. */
export const WS_HOME_QUARTERS_MAX = 40;

/** A goal with no update in this many days is "not updated" (the same figure Insights uses). */
export const WS_HOME_STALE_DAYS = 14;
/** One-on-ones and action items count as "soon" within this many days, today included. */
export const WS_HOME_SOON_DAYS = 7;
/** How many weekly points a trend holds, the newest last. */
export const WS_HOME_TREND_WEEKS = 6;
/** How many weekly points the progress chart holds (a quarter's week-ends, `quarterWeeks`), the newest last, and how many months the monthly counts hold. */
export const WS_HOME_SERIES_WEEKS = WS_SERIES_WEEKS_MAX;
export const WS_HOME_SERIES_MONTHS = 6;
/** The most items the attention list holds. */
export const WS_HOME_ATTENTION_MAX = 12;

export const WsHomeQuery = z.strictObject({ period: WsHomeQuarter.optional() });
export type WsHomeQuery = z.infer<typeof WsHomeQuery>;

const Percent = z.int().min(0).max(100);
const Achievement = z.int().min(0).max(999);
/** A trend: weekly values, oldest first. Empty when there is no history to draw. */
const Trend = z.array(Percent).max(WS_HOME_TREND_WEEKS);

/** A weekly series for a chart: the value at each week's end, or null where nothing existed yet. */
const Weekly = z.array(Percent.nullable()).max(WS_HOME_SERIES_WEEKS);
/** A calendar month, `YYYY-MM`. */
const Month = z.string().regex(/^\d{4}-\d{2}$/);
const ByMonth = z.array(z.strictObject({ month: Month, count: Count })).max(WS_HOME_SERIES_MONTHS);

/** A person as the dashboard names them. */
export const WsHomePerson = z.strictObject({ id: Id, displayName: DisplayName });
export type WsHomePerson = z.infer<typeof WsHomePerson>;

export const WsHomePeriod = z.strictObject({
  key: WsHomeQuarter,
  /** The quarter, both ends included. */
  from: BusinessDate,
  to: BusinessDate,
  /** The quarter just before it (Q1's is the prior year's Q4). */
  previousFrom: BusinessDate,
  previousTo: BusinessDate,
});
export type WsHomePeriod = z.infer<typeof WsHomePeriod>;

/**
 * What the period picker offers: every quarter from the first to the current one, oldest first, never more than
 * `WS_HOME_QUARTERS_MAX`. The first is the quarter of the earliest day anyone joined the workspace (the earliest
 * `person.joined_on`, or the day the person's record was made where none is given; exited people included), or the
 * oldest of the last 40 quarters when that is further back; with no one on record, or only days still to come, it is
 * the current quarter alone. `current` is the quarter that holds today, so the list always ends with it.
 */
export const WsHomePeriods = z.strictObject({
  current: WsHomeQuarter,
  quarters: z.array(WsHomeQuarter).min(1).max(WS_HOME_QUARTERS_MAX),
});
export type WsHomePeriods = z.infer<typeof WsHomePeriods>;

/** What an attention item is about. The screen words each kind and knows where it opens. */
export const WS_HOME_ATTENTION_KINDS = [
  'feedback_to_give',
  'self_review',
  'review_acknowledge',
  'assessments_waiting',
  'key_result_stale',
  'target_behind',
  'action_items_due',
  'meeting_soon',
  'approvals_waiting',
  'goal_returned',
] as const;
export const WsHomeAttentionKind = z.enum(WS_HOME_ATTENTION_KINDS);
export type WsHomeAttentionKind = z.infer<typeof WsHomeAttentionKind>;

/**
 * One thing that needs the person. `id` names the record to open (a feedback request, a review, a goal, a target, a
 * meeting, a review cycle); it is null when `count` things of this kind are grouped into one item, which opens their
 * list. `title` is the record's own title, or null for a group. `detail` is a person's name or a parent goal's title.
 */
export const WsHomeAttention = z.strictObject({
  kind: WsHomeAttentionKind,
  id: Id.nullable(),
  title: z.string().max(200).nullable(),
  detail: z.string().max(200).nullable(),
  /** When it is due, or when it happens; null when it has no date. */
  dueOn: BusinessDate.nullable(),
  count: z.int().min(1).max(10_000),
});
export type WsHomeAttention = z.infer<typeof WsHomeAttention>;

export const WsHomeGoal = z.strictObject({
  id: Id,
  title: z.string().max(200),
  progress: Percent,
  status: z.enum(WS_PROGRESS_STATUS),
  closed: z.boolean(),
  keyResults: Count,
});
export type WsHomeGoal = z.infer<typeof WsHomeGoal>;

export const WS_HOME_DRAFT_STATES = ['draft', 'returned'] as const;

export const WsHomeGoals = z.strictObject({
  /** Active and closed goals the person owns whose period overlaps the window. */
  total: Count,
  onTrack: Count,
  atRisk: Count,
  offTrack: Count,
  closed: Count,
  /** The mean progress of those goals; null with none. */
  averageProgress: Percent.nullable(),
  /** How many such goals the previous window had, for the change in the count. */
  previousTotal: Count,
  /** This window's mean progress less the previous window's goals' mean progress when it ended; null when either had none. */
  progressChange: z.int().min(-100).max(100).nullable(),
  /** The mean progress at the end of each of the last weeks; empty unless there are at least two. */
  trend: Trend,
  /**
   * The progress chart: the mean progress of the person's goals at the end of each week of the quarter (`quarterWeeks`), beside a comparison
   * series (the mean of their team's goals for a manager, else of the company's goals); null with no comparison to draw.
   */
  series: z.strictObject({
    weeks: z.array(BusinessDate).max(WS_HOME_SERIES_WEEKS),
    mine: Weekly,
    compare: z.strictObject({ kind: z.enum(['team', 'company']), values: Weekly }).nullable(),
  }),
  /** Up to three: those that need a look first, then by weight. */
  top: z.array(WsHomeGoal).max(3),
  /** The person's own goals not yet agreed: drafts, and those sent back. */
  drafts: z.strictObject({
    total: Count,
    returned: Count,
    items: z.array(z.strictObject({ id: Id, title: z.string().max(200), state: z.enum(WS_HOME_DRAFT_STATES) })).max(3),
  }),
});
export type WsHomeGoals = z.infer<typeof WsHomeGoals>;

export const WS_HOME_PACES = ['ahead', 'on_pace', 'behind'] as const;

export const WsHomeTarget = z.strictObject({
  id: Id,
  metricName: z.string().max(120),
  periodLabel: z.string().max(40),
  achievement: Achievement,
  pace: z.enum(WS_HOME_PACES).nullable(),
});
export type WsHomeTarget = z.infer<typeof WsHomeTarget>;

export const WsHomeTargets = z.strictObject({
  /** Active targets set for the person whose period overlaps the window. */
  total: Count,
  behind: Count,
  /** The mean achievement, each target counted up to 100; null with none. */
  averageAchievement: Percent.nullable(),
  /** The previous window's targets: how many, how many were behind at its end, and the change in the mean. */
  previousTotal: Count,
  previousBehind: Count.nullable(),
  achievementChange: z.int().min(-100).max(100).nullable(),
  trend: Trend,
  /** The mean achievement at the end of each of the last 6 months (the current one as of today); null before any target existed. */
  byMonth: z.array(z.strictObject({ month: Month, achievement: Percent.nullable() })).max(WS_HOME_SERIES_MONTHS),
  /** Up to three: behind pace first, then the lowest achievement. */
  top: z.array(WsHomeTarget).max(3),
});
export type WsHomeTargets = z.infer<typeof WsHomeTargets>;

export const WsHomeMeeting = z.strictObject({
  id: Id,
  with: WsHomePerson,
  scheduledOn: BusinessDate,
  startTime: z.string().max(5).nullable(),
});
export type WsHomeMeeting = z.infer<typeof WsHomeMeeting>;

export const WsHomeOneOnOnes = z.strictObject({
  /** The next three scheduled, today first. */
  upcoming: z.array(WsHomeMeeting).max(3),
  /** Completed in the window, and in the one before it. */
  held: Count,
  previousHeld: Count,
  /** Action items the person owns that are not done, and those past their date. */
  openActions: Count,
  overdueActions: Count,
  /** Completed one-on-ones in each of the last 6 months. */
  heldByMonth: ByMonth,
});
export type WsHomeOneOnOnes = z.infer<typeof WsHomeOneOnOnes>;

/**
 * The person's 360 counters, each for the window and the one before it (except `toGive`, which is what is open now).
 * `given` and `previousGiven` are null while an admin views as the person: what someone wrote about others is not shown.
 */
export const WsHomeFeedback = z.strictObject({
  /** Requests the person made in the window. */
  requested: Count,
  previousRequested: Count,
  /** Open requests that ask the person for their view. */
  toGive: Count,
  /** Requests about the person, and feedback given to them, released to them in the window. */
  received: Count,
  previousReceived: Count,
  /** Feedback the person gave unasked in the window (the feedback page's Given tab). */
  given: Count.nullable(),
  previousGiven: Count.nullable(),
  /** Feedback about the person released to them, in each of the last 6 months. */
  receivedByMonth: ByMonth,
});
export type WsHomeFeedback = z.infer<typeof WsHomeFeedback>;

export const WS_HOME_REVIEW_NEXT = ['write_self', 'wait', 'acknowledge', 'done'] as const;

/** The person's place in the latest review cycle that has started. Never a rating before it is published. */
export const WsHomeReview = z.strictObject({
  cycleId: Id,
  reviewId: Id,
  cycleName: z.string().max(120),
  cycleState: z.enum(WS_REVIEW_CYCLE_STATE),
  selfDueOn: BusinessDate.nullable(),
  selfSubmitted: z.boolean(),
  next: z.enum(WS_HOME_REVIEW_NEXT),
  /** The grade's label, once published to the person; null before. */
  grade: z.string().max(60).nullable(),
});
export type WsHomeReview = z.infer<typeof WsHomeReview>;

/**
 * How far the latest review cycle has got, over the reviews the person may see: all of them for an admin, their reports' and
 * their own for a manager, their own for anyone else. Counts only: never a name, a grade or a word of a review.
 */
export const WsHomeCycle = z.strictObject({
  cycleId: Id,
  name: z.string().max(120),
  scope: z.enum(['company', 'team', 'self']),
  total: Count,
  selfDone: Count,
  managerDone: Count,
  published: Count,
});
export type WsHomeCycle = z.infer<typeof WsHomeCycle>;

/** A manager's block: everyone below them, at any depth. */
export const WsHomeTeam = z.strictObject({
  reports: Count,
  averageProgress: Percent.nullable(),
  /** The goals at risk or off track in the quarter chosen, by the status each has (or was closed with), as the Goals page counts them. */
  goalsAtRisk: Count,
  targetsBehind: Count,
  /** Goals sent for approval by the people below them. */
  approvalsWaiting: Count,
  /** Manager reviews the person still owes, in a cycle that is at that step. */
  assessmentsWaiting: Count,
  /**
   * Up to six people who need a look, those with the most first, with the figures of the quarter chosen. In the running quarter who needs one, and in what order,
   * is My team's rule (`attentionKinds`), the same for the drawer and the page; in another quarter it is the people with a goal at risk or off track or a
   * target behind pace in that quarter. Empty when there is no one.
   */
  people: z
    .array(z.strictObject({ person: WsHomePerson, goals: Count, averageProgress: Percent.nullable(), targetsBehind: Count, attention: WsTeamAttentionCounts }))
    .max(6),
});
export type WsHomeTeam = z.infer<typeof WsHomeTeam>;

/** An admin's block: how far the workspace is set up. */
export const WsHomeSetup = z.strictObject({
  people: Count,
  departments: Count,
  companyGoals: Count,
  reviewCycleStarted: z.boolean(),
  reviewCycleActive: z.boolean(),
  /** A mail sender is configured, so adding a person can send them an invitation. */
  canInvite: z.boolean(),
});
export type WsHomeSetup = z.infer<typeof WsHomeSetup>;

export const WS_HOME_CHECKLIST_AUDIENCES = ['everyone', 'manager', 'admin'] as const;
export const WsHomeChecklistAudience = z.enum(WS_HOME_CHECKLIST_AUDIENCES);
export type WsHomeChecklistAudience = z.infer<typeof WsHomeChecklistAudience>;

/** The steps of each list, in order. A step is done from real activity, never ticked by hand. */
export const WS_HOME_CHECKLIST_STEPS = {
  everyone: ['first_goal', 'key_result', 'progress_update', 'one_on_one', 'feedback'],
  manager: ['approve_goal', 'set_target', 'meet_reports'],
  admin: ['add_people', 'departments', 'company_goal', 'review_cycle'],
} as const satisfies Record<WsHomeChecklistAudience, readonly string[]>;
export type WsHomeChecklistStep = (typeof WS_HOME_CHECKLIST_STEPS)[WsHomeChecklistAudience][number];

export const WsHomeChecklist = z.strictObject({
  audience: WsHomeChecklistAudience,
  steps: z
    .array(
      z.strictObject({
        id: z.enum([...WS_HOME_CHECKLIST_STEPS.everyone, ...WS_HOME_CHECKLIST_STEPS.manager, ...WS_HOME_CHECKLIST_STEPS.admin]),
        done: z.boolean(),
        /** "2 of 5 reports": for a step that is many small ones; null otherwise. */
        progress: z.strictObject({ done: Count, total: Count }).nullable(),
      }),
    )
    .min(1)
    .max(8),
  /** The person hid this list. */
  dismissed: z.boolean(),
});
export type WsHomeChecklist = z.infer<typeof WsHomeChecklist>;

/** API-330: the dashboard. */
export const WsHome = z.strictObject({
  today: BusinessDate,
  greeting: z.enum(['morning', 'afternoon', 'evening']),
  me: WsHomePerson,
  period: WsHomePeriod,
  periods: WsHomePeriods,
  isManager: z.boolean(),
  isAdmin: z.boolean(),
  attention: z.array(WsHomeAttention).max(WS_HOME_ATTENTION_MAX),
  goals: WsHomeGoals,
  targets: WsHomeTargets,
  oneOnOnes: WsHomeOneOnOnes,
  feedback: WsHomeFeedback,
  review: WsHomeReview.nullable(),
  cycle: WsHomeCycle.nullable(),
  team: WsHomeTeam.nullable(),
  setup: WsHomeSetup.nullable(),
  /** One list for each audience the person belongs to; none while an admin views as them. */
  checklists: z.array(WsHomeChecklist).max(3),
});
export type WsHome = z.infer<typeof WsHome>;

/** API-331's body: hide a getting-started list, or show it again. */
export const WsHomeChecklistSet = z.strictObject({ audience: WsHomeChecklistAudience, dismissed: z.boolean() });
export type WsHomeChecklistSet = z.infer<typeof WsHomeChecklistSet>;

export const WS_HOME_ENDPOINTS = {
  'API-330': { id: 'API-330', method: 'GET', path: '/api/v1/home', query: WsHomeQuery, response: WsHome },
  'API-331': { id: 'API-331', method: 'POST', path: '/api/v1/home/checklist', body: WsHomeChecklistSet, response: WsHomeChecklistSet },
} as const satisfies Record<string, WsEndpoint>;
