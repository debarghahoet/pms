// Goals: objectives and key results (API-200 to API-219; paths under /api/v1/goals). Objectives at three levels
// (company, department, individual) in a calendar quarter, aligned in a hierarchy; key results with progress updates;
// approval of individual objectives; a comment thread and a change log. Numbers a person enters (key result values and
// weights) are integers in thousandths (`Thousandths` in ws-org.ts); an objective's weight is a whole percent.
import { z } from 'zod';
import { BusinessDate, Id, Instant } from './http.ts';
import { OrgUnitRef, PersonRef } from './refs.ts';
import {
  WS_KEY_RESULT_METRIC,
  WS_OBJECTIVE_APPROVAL_STATE,
  WS_OBJECTIVE_LEVEL,
  WS_OBJECTIVE_STATE,
  WS_PROGRESS_STATUS,
} from './ws-enums.ts';
import { WS_SERIES_WEEKS_MAX } from './ws-figures.ts';
import { WS_TARGET_ACHIEVEMENT_CAP, WsTargetPace } from './ws-targets.ts';
import { Thousandths, type WsEndpoint } from './ws-org.ts';

/**
 * A calendar quarter, such as `2026-Q4`: Q1 is January to March. The server derives the dates from the key. Years 2000 to
 * 2099 only: a goal's quarter is near today, and an early year (0050) is a date the screens' formatters can't show.
 */
export const WsOkrPeriodKey = z.string().regex(/^20\d{2}-Q[1-4]$/);
export const WsOkrLevel = z.enum(WS_OBJECTIVE_LEVEL);
export const WsOkrState = z.enum(WS_OBJECTIVE_STATE);
export const WsOkrStatus = z.enum(WS_PROGRESS_STATUS);
export const WsOkrMetric = z.enum(WS_KEY_RESULT_METRIC);
export const WsOkrApprovalState = z.enum(WS_OBJECTIVE_APPROVAL_STATE);
export type WsOkrLevel = z.infer<typeof WsOkrLevel>;
export type WsOkrState = z.infer<typeof WsOkrState>;
export type WsOkrStatus = z.infer<typeof WsOkrStatus>;
export type WsOkrMetric = z.infer<typeof WsOkrMetric>;
export type WsOkrApprovalState = z.infer<typeof WsOkrApprovalState>;

/** Limits the tables enforce, shared by the forms. */
export const WS_OKR_LIMITS = { title: 200, description: 4000, note: 2000, decisionNote: 500, comment: 2000, unit: 20, keyResults: 20, list: 500, depth: 8 } as const;

const Title = z.string().trim().min(1).max(WS_OKR_LIMITS.title);
const Description = z.string().max(WS_OKR_LIMITS.description);
const Percent = z.int().min(0).max(100);

/** A key result's weight in thousandths: 1000 is a weight of 1. Always above 0. */
const KrWeight = Thousandths.min(1).max(1_000_000_000);

// --- objectives -------------------------------------------------------------------------------------------------------

/** An objective as a list, a tree and a card show it. `progress` is a whole percent, 0 to 100. */
export const WsOkrObjectiveSummary = z.strictObject({
  id: Id,
  level: WsOkrLevel,
  orgUnit: OrgUnitRef.nullable(),
  /** The team it belongs to: a department goal's department, an individual goal's owner's department; null for a company goal. */
  team: OrgUnitRef.nullable(),
  owner: PersonRef,
  /** The goal this one is aligned to (its parent), at any level and in any team, in the same quarter. */
  parentId: Id.nullable(),
  title: z.string(),
  periodKey: WsOkrPeriodKey,
  periodFrom: BusinessDate,
  periodTo: BusinessDate,
  state: WsOkrState,
  status: WsOkrStatus,
  /** A whole percent of the owner's period; 0 above individual level. */
  weight: Percent,
  approvalState: WsOkrApprovalState,
  /** What the approver wrote when returning it. */
  decisionNote: z.string().nullable(),
  progress: Percent,
  keyResultCount: z.int().min(0),
  childCount: z.int().min(0),
  updatedAt: Instant,
});
export type WsOkrObjectiveSummary = z.infer<typeof WsOkrObjectiveSummary>;

/** What the caller may do with a goal, as far as its drawer's footer goes: the screens offer exactly these (the detail adds the key results' and the alignment's). */
export const WsOkrRowCan = z.strictObject({
  edit: z.boolean(),
  submit: z.boolean(),
  decide: z.boolean(),
  changeState: z.boolean(),
});
export type WsOkrRowCan = z.infer<typeof WsOkrRowCan>;

/**
 * A goal as a row of a list (and of a goal's aligned goals): the summary and what the caller may do with it, so a drawer opened on the row draws
 * the footer it will end with (Close, More, Edit, Return, Approve, Submit) from its first frame, before the goal itself is read.
 */
export const WsOkrObjectiveRow = WsOkrObjectiveSummary.extend({ can: WsOkrRowCan });
export type WsOkrObjectiveRow = z.infer<typeof WsOkrObjectiveRow>;

export const WsOkrView = z.enum(['mine', 'drafts', 'team', 'approvals', 'department', 'company', 'all']);
export type WsOkrView = z.infer<typeof WsOkrView>;

/**
 * API-200's query. `mine`: my objectives that are not drafts; `drafts`: mine and those I made, still draft; `team`:
 * my reports' (at any depth); `approvals`: submitted ones waiting for me to decide (an admin sees everyone's);
 * `department`, `company`: by level; `all`: every objective the caller may read, for the alignment tree and the parent
 * picker. Cancelled objectives are never listed. `status` narrows the items only, never the summary.
 */
export const WsOkrListQuery = z.strictObject({
  view: WsOkrView.default('mine'),
  periodKey: WsOkrPeriodKey.optional(),
  status: WsOkrStatus.optional(),
  level: WsOkrLevel.optional(),
  orgUnitId: Id.optional(),
});

export const WsOkrListSummary = z.strictObject({
  total: z.int().min(0),
  onTrack: z.int().min(0),
  atRisk: z.int().min(0),
  offTrack: z.int().min(0),
  /** The mean progress of the listed objectives, a whole percent; 0 with none. */
  averageProgress: Percent,
  /** `mine` only: the weights of the person's objectives that count (not cancelled, drafts included). */
  weightTotal: z.int().min(0).nullable(),
});
/** How many weekly points the quarter chart holds at most (a quarter has 13 weeks, and a part of one). */
export const WS_OKR_WEEKLY_MAX = WS_SERIES_WEEKS_MAX;
const WeeklyPercents = z.array(Percent.nullable()).max(WS_OKR_WEEKLY_MAX);
/**
 * The quarter by week, for the chart under the figures: at the end of each week, the mean progress of all the listed goals and
 * of those that are on track, at risk and off track today (null where none existed yet), and how many goals were waiting for
 * the caller's approval. Empty for the views that are not a quarter's progress (drafts, approvals, the tree).
 */
export const WsOkrWeekly = z.strictObject({
  weeks: z.array(BusinessDate).max(WS_OKR_WEEKLY_MAX),
  all: WeeklyPercents,
  onTrack: WeeklyPercents,
  atRisk: WeeklyPercents,
  offTrack: WeeklyPercents,
  waiting: z.array(z.int().min(0)).max(WS_OKR_WEEKLY_MAX),
});
export type WsOkrWeekly = z.infer<typeof WsOkrWeekly>;

export const WsOkrList = z.strictObject({
  periodKey: WsOkrPeriodKey,
  items: z.array(WsOkrObjectiveRow).max(WS_OKR_LIMITS.list),
  /** More matched than the list holds. */
  truncated: z.boolean(),
  summary: WsOkrListSummary,
  /** The same view in the quarter before, for the comparison under each figure; null for views with none. */
  previous: z.strictObject({ total: z.int().min(0), averageProgress: Percent }).nullable(),
  weekly: WsOkrWeekly,
});
export type WsOkrList = z.infer<typeof WsOkrList>;

export const WsOkrKeyResult = z.strictObject({
  id: Id,
  objectiveId: Id,
  title: z.string(),
  metric: WsOkrMetric,
  unit: z.string().nullable(),
  startValue: Thousandths,
  targetValue: Thousandths,
  currentValue: Thousandths,
  /** Thousandths: 1000 is a weight of 1. */
  weight: Thousandths,
  owner: PersonRef,
  dueOn: BusinessDate.nullable(),
  /** A whole percent, 0 to 100. */
  progress: Percent,
  /** The status of its latest update; null before the first. */
  status: WsOkrStatus.nullable(),
  lastUpdatedAt: Instant.nullable(),
  /** The caller may record a progress update on it. */
  canUpdate: z.boolean(),
});
export type WsOkrKeyResult = z.infer<typeof WsOkrKeyResult>;

/** A goal the detail names (its parent, and what it is aligned to): with `can`, so a drawer's hop to it holds the footer it will end with. */
export const WsOkrGoalRef = z.strictObject({ id: Id, title: z.string(), level: WsOkrLevel, can: WsOkrRowCan });
export type WsOkrGoalRef = z.infer<typeof WsOkrGoalRef>;

/** A target that counts toward a goal, as the goal's drawer lists it: its bar and its pace. Only targets the caller may read are listed. */
export const WsOkrGoalTarget = z.strictObject({
  id: Id,
  metricName: z.string(),
  subject: PersonRef,
  periodLabel: z.string(),
  /** The actual against the target, up to 999; the goal counts it up to 100. */
  achievementPercent: z.int().min(0).max(WS_TARGET_ACHIEVEMENT_CAP),
  /** The share of the target's period gone, a whole percent: where the bar's pace tick stands. */
  elapsedPercent: Percent,
  pace: WsTargetPace.nullable(),
});
export type WsOkrGoalTarget = z.infer<typeof WsOkrGoalTarget>;

export const WsOkrObjectiveDetail = z.strictObject({
  objective: WsOkrObjectiveSummary.extend({
    description: z.string(),
    createdBy: PersonRef,
    createdAt: Instant,
    submittedAt: Instant.nullable(),
    decidedAt: Instant.nullable(),
    decidedBy: PersonRef.nullable(),
  }),
  keyResults: z.array(WsOkrKeyResult).max(WS_OKR_LIMITS.keyResults),
  /** The targets that count toward the goal that the caller may read, and how many active ones count in all (the goal's progress counts every one). */
  targets: z.array(WsOkrGoalTarget).max(WS_OKR_LIMITS.list),
  targetCount: z.int().min(0),
  parent: WsOkrGoalRef.nullable(),
  /** What it is aligned to, from the top: the goal at the top of the chain first, its parent last; empty when it is not aligned. At most `WS_OKR_LIMITS.depth - 1` goals. */
  ancestors: z.array(WsOkrGoalRef).max(WS_OKR_LIMITS.depth),
  children: z.array(WsOkrObjectiveRow).max(WS_OKR_LIMITS.list),
  /** The owner's weights in this period; null above individual level, or without a basis to know them. */
  weight: z.strictObject({ assigned: z.int().min(0), remaining: Percent }).nullable(),
  /** What the caller may do with it: the screens offer exactly these. */
  can: WsOkrRowCan.extend({
    addKeyResult: z.boolean(),
    /** Add a goal aligned to this one: any active goal, of any level and team, with room under it in the chain of 8. */
    alignChild: z.boolean(),
  }),
});
export type WsOkrObjectiveDetail = z.infer<typeof WsOkrObjectiveDetail>;

export const WsOkrObjectiveParams = z.strictObject({ id: Id });
export const WsOkrKeyResultParams = z.strictObject({ id: Id });
export const WsOkrCommentParams = z.strictObject({ id: Id });

/** An answer to a write: the id of what it made or changed. The screens read the rest afresh. */
export const WsOkrWritten = z.strictObject({ id: Id });
export type WsOkrWritten = z.infer<typeof WsOkrWritten>;

export const WsOkrCreateBody = z.strictObject({
  level: WsOkrLevel,
  periodKey: WsOkrPeriodKey,
  title: Title,
  description: Description.optional(),
  /** Individual level: who owns it; the caller when left out. Other levels: the caller owns it. */
  ownerPersonId: Id.optional(),
  /** Department level: which department. */
  orgUnitId: Id.optional(),
  /**
   * The goal this one is aligned to: readable by the caller, active, in the same quarter, at any level and in any team. It may
   * not be this goal or one of its aligned goals, and the chain from the top may not be deeper than `WS_OKR_LIMITS.depth`.
   */
  parentObjectiveId: Id.nullable().optional(),
  /** Individual level: a whole percent of the owner's period. */
  weight: Percent.optional(),
});
export type WsOkrCreateBody = z.infer<typeof WsOkrCreateBody>;

export const WsOkrUpdateBody = z
  .strictObject({
    title: Title.optional(),
    description: Description.optional(),
    parentObjectiveId: Id.nullable().optional(),
    weight: Percent.optional(),
    status: WsOkrStatus.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: 'nothing to change' });
export type WsOkrUpdateBody = z.infer<typeof WsOkrUpdateBody>;

export const WsOkrDecideBody = z.strictObject({
  decision: z.enum(['approve', 'return']),
  /** Required when returning: what to change. */
  note: z.string().trim().max(WS_OKR_LIMITS.decisionNote).optional(),
});
export type WsOkrDecideBody = z.infer<typeof WsOkrDecideBody>;

export const WsOkrStateBody = z.strictObject({ state: z.enum(['active', 'closed', 'cancelled']) });
export type WsOkrStateBody = z.infer<typeof WsOkrStateBody>;

// --- key results ------------------------------------------------------------------------------------------------------

const KeyResultFields = {
  title: Title,
  /** The unit shown after a number: "leads", "INR". Null for none. */
  unit: z.string().trim().max(WS_OKR_LIMITS.unit).nullable(),
  startValue: Thousandths,
  targetValue: Thousandths,
  weight: KrWeight,
  ownerPersonId: Id,
  dueOn: BusinessDate.nullable(),
};

export const WsOkrKeyResultCreateBody = z.strictObject({
  title: KeyResultFields.title,
  metric: WsOkrMetric,
  unit: KeyResultFields.unit.optional(),
  /** Left out for a yes/no milestone, which runs from 0 to 1. */
  startValue: KeyResultFields.startValue.optional(),
  targetValue: KeyResultFields.targetValue.optional(),
  weight: KeyResultFields.weight.optional(),
  ownerPersonId: KeyResultFields.ownerPersonId.optional(),
  dueOn: KeyResultFields.dueOn.optional(),
});
export type WsOkrKeyResultCreateBody = z.infer<typeof WsOkrKeyResultCreateBody>;

export const WsOkrKeyResultUpdateBody = z
  .strictObject({
    title: KeyResultFields.title.optional(),
    unit: KeyResultFields.unit.optional(),
    startValue: KeyResultFields.startValue.optional(),
    targetValue: KeyResultFields.targetValue.optional(),
    weight: KeyResultFields.weight.optional(),
    ownerPersonId: KeyResultFields.ownerPersonId.optional(),
    dueOn: KeyResultFields.dueOn.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: 'nothing to change' });
export type WsOkrKeyResultUpdateBody = z.infer<typeof WsOkrKeyResultUpdateBody>;

export const WsOkrProgressBody = z.strictObject({
  /** The new current value; 0 or 1000 for a yes/no milestone. */
  value: Thousandths,
  status: WsOkrStatus,
  note: z.string().trim().max(WS_OKR_LIMITS.note).optional(),
});
export type WsOkrProgressBody = z.infer<typeof WsOkrProgressBody>;

export const WsOkrUpdates = z.strictObject({
  items: z
    .array(
      z.strictObject({
        id: Id,
        keyResultId: Id,
        keyResultTitle: z.string(),
        metric: WsOkrMetric,
        unit: z.string().nullable(),
        value: Thousandths,
        status: WsOkrStatus,
        note: z.string(),
        author: PersonRef,
        createdAt: Instant,
      }),
    )
    .max(50),
});
export type WsOkrUpdates = z.infer<typeof WsOkrUpdates>;

// --- comments and the change log ------------------------------------------------------------------------------------

export const WsOkrComments = z.strictObject({
  items: z
    .array(z.strictObject({ id: Id, author: PersonRef, body: z.string(), createdAt: Instant, canDelete: z.boolean() }))
    .max(200),
});
export type WsOkrComments = z.infer<typeof WsOkrComments>;
export const WsOkrCommentBody = z.strictObject({ body: z.string().trim().min(1).max(WS_OKR_LIMITS.comment) });
export type WsOkrCommentBody = z.infer<typeof WsOkrCommentBody>;

export const WsOkrActivity = z.strictObject({
  items: z.array(z.strictObject({ id: Id, actor: PersonRef, action: z.string(), summary: z.string(), createdAt: Instant })).max(100),
});
export type WsOkrActivity = z.infer<typeof WsOkrActivity>;

// --- weights and the form's context ---------------------------------------------------------------------------------

/** API-216: `exceptId` leaves one objective out, so an edit sees what is left without its own weight. */
export const WsOkrWeightQuery = z.strictObject({ personId: Id, periodKey: WsOkrPeriodKey, exceptId: Id.optional() });
export const WsOkrWeight = z.strictObject({ assigned: z.int().min(0), remaining: Percent });
export type WsOkrWeight = z.infer<typeof WsOkrWeight>;

export const WsOkrContext = z.strictObject({
  today: BusinessDate,
  currentPeriodKey: WsOkrPeriodKey,
  /** The quarters a filter offers: the last three, this one and the next. */
  periods: z.array(z.strictObject({ key: WsOkrPeriodKey, from: BusinessDate, to: BusinessDate })).max(8),
  /** The departments the caller may set objectives for: all for an admin, else the ones they head (and those under them) or manage people in. */
  departments: z.array(OrgUnitRef).max(200),
  /** Where the caller sits, for the parent picker's groups: their own department, and the people above them, nearest first. */
  me: z.strictObject({ departmentId: Id.nullable(), managerIds: z.array(Id).max(25) }),
  can: z.strictObject({
    /** Company objectives: admins. */
    company: z.boolean(),
    /** Department objectives: at least one department in `departments`. */
    department: z.boolean(),
    /** Individual objectives for someone else: a manager or an admin. */
    assign: z.boolean(),
  }),
});
export type WsOkrContext = z.infer<typeof WsOkrContext>;

export const WS_OKR_ENDPOINTS = {
  'API-200': { id: 'API-200', method: 'GET', path: '/api/v1/goals/objectives', query: WsOkrListQuery, response: WsOkrList },
  'API-201': { id: 'API-201', method: 'POST', path: '/api/v1/goals/objectives', body: WsOkrCreateBody, response: WsOkrWritten },
  'API-202': { id: 'API-202', method: 'GET', path: '/api/v1/goals/objectives/:id', params: WsOkrObjectiveParams, response: WsOkrObjectiveDetail },
  'API-203': { id: 'API-203', method: 'POST', path: '/api/v1/goals/objectives/:id/update', params: WsOkrObjectiveParams, body: WsOkrUpdateBody, response: WsOkrWritten },
  'API-204': { id: 'API-204', method: 'POST', path: '/api/v1/goals/objectives/:id/submit', params: WsOkrObjectiveParams, response: WsOkrWritten },
  'API-205': { id: 'API-205', method: 'POST', path: '/api/v1/goals/objectives/:id/decide', params: WsOkrObjectiveParams, body: WsOkrDecideBody, response: WsOkrWritten },
  'API-206': { id: 'API-206', method: 'POST', path: '/api/v1/goals/objectives/:id/state', params: WsOkrObjectiveParams, body: WsOkrStateBody, response: WsOkrWritten },
  'API-207': {
    id: 'API-207',
    method: 'POST',
    path: '/api/v1/goals/objectives/:id/key-results',
    params: WsOkrObjectiveParams,
    body: WsOkrKeyResultCreateBody,
    response: WsOkrWritten,
  },
  'API-208': { id: 'API-208', method: 'POST', path: '/api/v1/goals/key-results/:id/update', params: WsOkrKeyResultParams, body: WsOkrKeyResultUpdateBody, response: WsOkrWritten },
  'API-209': { id: 'API-209', method: 'POST', path: '/api/v1/goals/key-results/:id/remove', params: WsOkrKeyResultParams, response: WsOkrWritten },
  'API-210': { id: 'API-210', method: 'POST', path: '/api/v1/goals/key-results/:id/progress', params: WsOkrKeyResultParams, body: WsOkrProgressBody, response: WsOkrWritten },
  'API-211': { id: 'API-211', method: 'GET', path: '/api/v1/goals/objectives/:id/updates', params: WsOkrObjectiveParams, response: WsOkrUpdates },
  'API-212': { id: 'API-212', method: 'GET', path: '/api/v1/goals/objectives/:id/comments', params: WsOkrObjectiveParams, response: WsOkrComments },
  'API-213': { id: 'API-213', method: 'POST', path: '/api/v1/goals/objectives/:id/comments', params: WsOkrObjectiveParams, body: WsOkrCommentBody, response: WsOkrWritten },
  'API-214': { id: 'API-214', method: 'POST', path: '/api/v1/goals/comments/:id/delete', params: WsOkrCommentParams, response: WsOkrWritten },
  'API-215': { id: 'API-215', method: 'GET', path: '/api/v1/goals/objectives/:id/activity', params: WsOkrObjectiveParams, response: WsOkrActivity },
  'API-216': { id: 'API-216', method: 'GET', path: '/api/v1/goals/weight', query: WsOkrWeightQuery, response: WsOkrWeight },
  'API-217': { id: 'API-217', method: 'GET', path: '/api/v1/goals/context', response: WsOkrContext },
} as const satisfies Record<string, WsEndpoint>;
