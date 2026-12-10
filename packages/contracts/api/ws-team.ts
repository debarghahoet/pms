// My team (API-360 to API-369; paths under /api/v1/team): the people below a manager, as one dashboard read and one read
// for each person. The scope is the one Home's team block and Insights use: every active person below the signed-in
// person, at any depth; an admin may also open any one person. Titles, names, counts, dates and statuses only: never the
// text of a check-in, a note, an action item, a review or a feedback answer, and never who gave feedback. Every figure
// is worked out by Home's rules (goal progress, target achievement, the stale-goal days, the quarter), so a number here
// is the number Home shows for the same person and quarter.
import { z } from 'zod';
import { BusinessDate, Count, Id } from './http.ts';
import { DisplayName } from './refs.ts';
import { WS_PROGRESS_STATUS } from './ws-enums.ts';
import { WS_HOME_PACES, WS_HOME_SERIES_WEEKS, WsHomePeriod, WsHomePeriods, WsHomeQuarter } from './ws-home.ts';
import { WsInsightsReviewStage } from './ws-insights.ts';
import { type WsEndpoint, WsPerson } from './ws-org.ts';
import { WsReviewGradeRef } from './ws-reviews.ts';

/** The most people one answer holds (Home's own cap on a team). */
export const WS_TEAM_PEOPLE_MAX = 500;
/** The most items the team's attention list holds. */
export const WS_TEAM_ATTENTION_MAX = 12;
/** The most goals, targets and meetings the person page lists, and the most past grades it names. */
export const WS_TEAM_GOALS_MAX = 50;
export const WS_TEAM_TARGETS_MAX = 20;
export const WS_TEAM_MEETINGS_MAX = 6;
export const WS_TEAM_GRADES_MAX = 5;

/** `?period=`: a calendar quarter, as Home reads it; a later one than today's is refused. */
export const WsTeamQuery = z.strictObject({ period: WsHomeQuarter.optional() });
export type WsTeamQuery = z.infer<typeof WsTeamQuery>;

export const WsTeamPersonParams = z.strictObject({ id: Id });
export type WsTeamPersonParams = z.infer<typeof WsTeamPersonParams>;

const Percent = z.int().min(0).max(100);
const Achievement = z.int().min(0).max(999);
const Change = z.int().min(-100).max(100);

/** What needs a manager's look on one person: each is a count of things, never their words. */
export const WsTeamAttentionCounts = z.strictObject({
  /** Check-ins past their due date and not yet held. */
  checkinsOverdue: Count,
  /** Goals with a key result the person owns that has had no update for `WS_HOME_STALE_DAYS` days. */
  goalsNotUpdated: Count,
  /** Manager reviews the signed-in person still owes for them, in a cycle that is at that step. */
  reviewsWaiting: Count,
  /** Action items they own that are past their date. */
  actionsOverdue: Count,
});
export type WsTeamAttentionCounts = z.infer<typeof WsTeamAttentionCounts>;

/** One person of the team: a row of the table, and everything the drawer shows, so the drawer needs no second read. */
export const WsTeamMember = z.strictObject({
  person: WsPerson,
  /** Their primary manager is the signed-in person (the "Direct reports" filter). */
  direct: z.boolean(),
  goals: Count,
  /** The mean progress of their goals in the quarter (Home's figure for them); null with none. */
  goalProgress: Percent.nullable(),
  targets: Count,
  /** The mean achievement of their targets, each counted up to 100; null with none. */
  targetAchievement: Percent.nullable(),
  /** One-on-ones they held in the quarter, whoever with. */
  oneOnOnesHeld: Count,
  /** The date of the latest one they held, whoever with; null with none. */
  lastOneOnOneOn: BusinessDate.nullable(),
  /** The next one scheduled between them and the signed-in person; null with none. */
  nextOneOnOneOn: BusinessDate.nullable(),
  /** The latest check-in held for them; null with none. */
  lastCheckinOn: BusinessDate.nullable(),
  /** Feedback released to them in the quarter. Zero on the signed-in person's own row. */
  feedbackReceived: Count,
  /** Where their review is in the running cycle; null with none, and on the signed-in person's own row. */
  reviewStage: WsInsightsReviewStage.nullable(),
  attention: WsTeamAttentionCounts,
});
export type WsTeamMember = z.infer<typeof WsTeamMember>;

export const WS_TEAM_ATTENTION_KINDS = ['checkins_overdue', 'goals_not_updated', 'reviews_waiting', 'actions_overdue'] as const;
export const WsTeamAttentionKind = z.enum(WS_TEAM_ATTENTION_KINDS);
export type WsTeamAttentionKind = z.infer<typeof WsTeamAttentionKind>;

/** One thing that needs the manager: one kind of thing on one person, with how many. It opens the person. */
export const WsTeamAttentionItem = z.strictObject({
  kind: WsTeamAttentionKind,
  person: z.strictObject({ id: Id, displayName: DisplayName }),
  count: z.int().min(1).max(10_000),
});
export type WsTeamAttentionItem = z.infer<typeof WsTeamAttentionItem>;

/** API-360: the team's dashboard for a quarter. */
export const WsTeam = z.strictObject({
  today: BusinessDate,
  period: WsHomePeriod,
  periods: WsHomePeriods,
  /** Everyone below the signed-in person, at any depth, by name; empty for someone with no reports. */
  people: z.array(WsTeamMember).max(WS_TEAM_PEOPLE_MAX),
  goals: z.strictObject({
    total: Count,
    onTrack: Count,
    atRisk: Count,
    offTrack: Count,
    closed: Count,
    /** The mean progress of the team's goals (Home's `team.averageProgress`); null with none. */
    averageProgress: Percent.nullable(),
    previousTotal: Count,
    /** This quarter's mean less the last quarter's goals' mean when it ended; null when either had none. */
    progressChange: Change.nullable(),
  }),
  targets: z.strictObject({
    total: Count,
    averageAchievement: Percent.nullable(),
    previousTotal: Count,
    achievementChange: Change.nullable(),
  }),
  oneOnOnes: z.strictObject({
    /** Held in the quarter and in the one before, by anyone on the team, each meeting counted once. */
    held: Count,
    previousHeld: Count,
  }),
  /** The running review cycle's reviews of the team: how many managers have written theirs. Null with no running cycle. */
  reviews: z.strictObject({ cycleName: z.string().max(120), total: Count, done: Count }).nullable(),
  /** Feedback the team gave unasked in the quarter and may be seen by the signed-in person. */
  feedbackGiven: Count,
  /** The mean goal progress of the team at the end of each of 12 weeks, the newest last. */
  series: z.strictObject({
    weeks: z.array(BusinessDate).max(WS_HOME_SERIES_WEEKS),
    values: z.array(Percent.nullable()).max(WS_HOME_SERIES_WEEKS),
  }),
  attention: z.array(WsTeamAttentionItem).max(WS_TEAM_ATTENTION_MAX),
});
export type WsTeam = z.infer<typeof WsTeam>;

/** API-361: one person of the team, for a quarter. */
export const WsTeamPerson = z.strictObject({
  today: BusinessDate,
  period: WsHomePeriod,
  periods: WsHomePeriods,
  person: WsPerson,
  joinedOn: BusinessDate.nullable(),
  /** Their primary manager is the signed-in person. */
  direct: z.boolean(),
  goals: z.strictObject({
    total: Count,
    onTrack: Count,
    atRisk: Count,
    offTrack: Count,
    closed: Count,
    averageProgress: Percent.nullable(),
    previousTotal: Count,
    progressChange: Change.nullable(),
    items: z.array(z.strictObject({ id: Id, title: z.string().max(200), progress: Percent, status: z.enum(WS_PROGRESS_STATUS), closed: z.boolean() })).max(WS_TEAM_GOALS_MAX),
  }),
  targets: z.strictObject({
    total: Count,
    averageAchievement: Percent.nullable(),
    previousTotal: Count,
    achievementChange: Change.nullable(),
    /** `elapsedPercent` is the share of the target's period gone today: where the pace says the bar should be. */
    items: z.array(z.strictObject({ id: Id, metricName: z.string().max(120), periodLabel: z.string().max(40), achievement: Achievement, elapsedPercent: Percent, pace: z.enum(WS_HOME_PACES).nullable() })).max(WS_TEAM_TARGETS_MAX),
  }),
  oneOnOnes: z.strictObject({
    held: Count,
    previousHeld: Count,
    lastOn: BusinessDate.nullable(),
    openActions: Count,
    overdueActions: Count,
    /** The signed-in person's own meetings with them: the next scheduled, then the latest held. Others' are not listed. */
    meetings: z.array(z.strictObject({ id: Id, scheduledOn: BusinessDate, startTime: z.string().max(5).nullable(), state: z.enum(['scheduled', 'completed']) })).max(WS_TEAM_MEETINGS_MAX),
  }),
  checkins: z.strictObject({
    lastOn: BusinessDate.nullable(),
    /** The earliest due date of a check-in still to hold; null with none. It is overdue when it is before `today`. */
    nextDueOn: BusinessDate.nullable(),
    overdue: Count,
  }),
  /** The running cycle's review of them; null with none, and when the person is the signed-in one. */
  review: z.strictObject({ cycleName: z.string().max(120), stage: WsInsightsReviewStage }).nullable(),
  /** Their published grades, newest first. A grade is shown only once it is published. */
  grades: z.array(z.strictObject({ cycleName: z.string().max(120), grade: WsReviewGradeRef })).max(WS_TEAM_GRADES_MAX),
  feedback: z.strictObject({
    requested: Count,
    received: Count,
    previousReceived: Count,
    given: Count,
  }),
  attention: WsTeamAttentionCounts,
});
export type WsTeamPerson = z.infer<typeof WsTeamPerson>;

export const WS_TEAM_ENDPOINTS = {
  'API-360': { id: 'API-360', method: 'GET', path: '/api/v1/team', query: WsTeamQuery, response: WsTeam },
  'API-361': { id: 'API-361', method: 'GET', path: '/api/v1/team/people/:id', params: WsTeamPersonParams, query: WsTeamQuery, response: WsTeamPerson },
} as const satisfies Record<string, WsEndpoint>;
