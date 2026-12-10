// Insights (API-350 to API-359; paths under /api/v1/insights): how goals, targets, one-on-ones, 360 feedback and the
// current review cycle are going across the people a manager leads, or across the company for an admin. One read, which
// holds the headline figures and a row for each person; the screens' drawers filter those rows, so a figure opens the
// people behind it without another request. Counts, dates and statuses only: never a title, a note or an answer.
import { z } from 'zod';
import { BusinessDate, Count, Id } from './http.ts';
import { OrgUnitName } from './refs.ts';
import { WsPerson, type WsEndpoint } from './ws-org.ts';

/** A goal with no update in this many days is "not updated". */
export const WS_INSIGHTS_STALE_DAYS = 14;
/** One-on-ones are counted over this many days, today included; a person with none in them is "without one". */
export const WS_INSIGHTS_MEETING_DAYS = 30;
/** Feedback is counted for the requests made in the last this many days. */
export const WS_INSIGHTS_FEEDBACK_DAYS = 90;
/** The weeks in a trend, the newest last. */
export const WS_INSIGHTS_WEEKS = 8;
/** The most people one answer holds; a bigger scope is cut at this many by name, and says so (`truncated`). */
export const WS_INSIGHTS_PEOPLE_MAX = 1000;

/** Where a person's review is in the current cycle, from what has been submitted: the order is the order of the work. */
export const WS_INSIGHTS_REVIEW_STAGE = ['awaiting_self', 'awaiting_manager', 'in_calibration', 'published', 'acknowledged'] as const;
export const WsInsightsReviewStage = z.enum(WS_INSIGHTS_REVIEW_STAGE);
export type WsInsightsReviewStage = z.infer<typeof WsInsightsReviewStage>;

/** `?department=`: only the people of one department. A manager's answer never goes beyond the people below them. */
export const WsInsightsQuery = z.strictObject({ department: Id.optional() });
export type WsInsightsQuery = z.infer<typeof WsInsightsQuery>;

const Percent = z.int().min(0).max(100);
/** Achievement stops at 999 (as a target's own does). */
const Achievement = z.int().min(0).max(999);
const Weekly = z.array(Count).length(WS_INSIGHTS_WEEKS);

/** One person's figures: the row of the people table, and what a drawer filters. */
export const WsInsightsPerson = z.strictObject({
  person: WsPerson,
  /** Their active goals (objectives), and how those stand. */
  goals: Count,
  goalsOnTrack: Count,
  goalsAtRisk: Count,
  goalsOffTrack: Count,
  /** Active goals with no update in `WS_INSIGHTS_STALE_DAYS` days. */
  goalsStale: Count,
  /** Active goals that are a company goal or sit under one. */
  goalsAligned: Count,
  /** Goals they sent for approval that wait for a decision. */
  goalsAwaitingApproval: Count,
  /** Aligned goals as a whole percent of their active goals; null with no goals. */
  alignedPercent: Percent.nullable(),
  /** Their active targets whose period includes today, how many are behind pace, and the mean achievement. */
  targets: Count,
  targetsBehind: Count,
  targetAchievement: Achievement.nullable(),
  /** One-on-ones held in the last `WS_INSIGHTS_MEETING_DAYS` days, and the date of the latest ever; null with none. */
  oneOnOnesHeld: Count,
  lastOneOnOneOn: BusinessDate.nullable(),
  /**
   * Feedback about them: asked of others and still open, answered, and all answers received (requests of the window).
   * Feedback given unasked counts only when the caller may open it (shared with the manager chain they are in). All
   * zero on the caller's own row, and on the row of an admin viewing as the caller, as is `reviewStage` (null).
   */
  feedbackPending: Count,
  feedbackResponded: Count,
  feedbackReceived: Count,
  /** Feedback they gave, by name. Feedback given anonymously is not counted here, so no one can be traced from it. Given unasked: as above.
   *  Never an answer on a request about the caller or the admin viewing as them. */
  feedbackGiven: Count,
  reviewStage: WsInsightsReviewStage.nullable(),
});
export type WsInsightsPerson = z.infer<typeof WsInsightsPerson>;

/** API-350: the figures for the scope, and a row for each person in it. */
export const WsInsightsOverview = z.strictObject({
  /** People in scope, after the department filter (all of them, even when `truncated`). */
  people: Count,
  /** The scope had more than `WS_INSIGHTS_PEOPLE_MAX` people: the rows and the figures cover the first of them by name. */
  truncated: z.boolean(),
  /** The departments of the people the caller may see, for the filter; the filter's own choice stays in the list. */
  departments: z.array(z.strictObject({ id: Id, name: OrgUnitName })).max(100),
  /** The department the figures are narrowed to, or null. */
  departmentId: Id.nullable(),
  goals: z.strictObject({
    active: Count,
    onTrack: Count,
    atRisk: Count,
    offTrack: Count,
    stale: Count,
    aligned: Count,
    awaitingApproval: Count,
    alignedPercent: Percent.nullable(),
    /** Updates to key results per week, the latest week last. */
    weekly: Weekly,
  }),
  targets: z.strictObject({
    count: Count,
    behind: Count,
    averageAchievement: Achievement.nullable(),
    /** The mean share of the targets' periods gone: what the average achievement is judged against. */
    averageElapsed: Percent.nullable(),
  }),
  oneOnOnes: z.strictObject({
    /** Held in the last `WS_INSIGHTS_MEETING_DAYS` days, each counted once, and in the same number of days before. */
    held: Count,
    previousHeld: Count,
    /** People with none held in the window. */
    peopleWithNone: Count,
    weekly: Weekly,
  }),
  feedback: z.strictObject({
    /** Answers asked of others and how many came back, for requests made in the last `WS_INSIGHTS_FEEDBACK_DAYS` days. */
    asked: Count,
    responded: Count,
    responseRate: Percent.nullable(),
  }),
  reviews: z.strictObject({
    /** The current cycle: the latest one that has started and not closed. Null when none is running. */
    cycle: z.strictObject({ id: Id, name: z.string().min(1).max(120), state: z.string().min(1).max(40) }).nullable(),
    total: Count,
    awaitingSelf: Count,
    awaitingManager: Count,
    inCalibration: Count,
    published: Count,
    acknowledged: Count,
    /** Reviews whose manager review is in, as a whole percent of the cycle's reviews in scope; null with none. */
    managerDonePercent: Percent.nullable(),
  }),
  items: z.array(WsInsightsPerson).max(WS_INSIGHTS_PEOPLE_MAX),
});
export type WsInsightsOverview = z.infer<typeof WsInsightsOverview>;

export const WS_INSIGHTS_ENDPOINTS = {
  'API-350': { id: 'API-350', method: 'GET', path: '/api/v1/insights', query: WsInsightsQuery, response: WsInsightsOverview },
} as const satisfies Record<string, WsEndpoint>;

