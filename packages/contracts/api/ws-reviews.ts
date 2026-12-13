// Performance reviews and grades (API-280 to API-299; paths under /api/v1/reviews). An admin makes a review cycle for a set
// of people and moves it through its states; each person writes a self review, their manager writes an assessment with a
// proposed grade and potential, admins calibrate the final grades, and publishing shows each person their final grade and
// the manager's comments, which they acknowledge. Free text (answers, comments, notes) is sealed on the server and arrives
// here as plain text only for those who may read it. Every name here starts with `WsReview`, as the index re-exports every
// contract file with `export *` (docs/dev/workspace.md).
//
// Who may read what (the server decides; the screens never guess):
// - the person: their own self review always; the manager's part and the final grade only once published;
// - the manager recorded on the review and anyone above them in the chain, and admins: everything except the person's
//   unsubmitted self review; a promotion recommendation is never the person's to see;
// - a person who is both (an admin reading their own review) is only ever the person;
// - an admin viewing as someone else (API-347) never reads their own review through that person's eyes: it is not found.
import { z } from 'zod';
import { BusinessDate, Id, Instant } from './http.ts';
import { DisplayName, OrgUnitName } from './refs.ts';
import { WS_PERFORMANCE_BAND, WS_POTENTIAL, WS_PROGRESS_STATUS, WS_REVIEW_CYCLE_STATE, WS_TARGET_UNIT } from './ws-enums.ts';
import { type WsEndpoint, WsAnswer, WsGrade, WsGradeScale, WsPerson, WsQuestionSet } from './ws-org.ts';

/** Limits the server enforces, shared by the forms. */
export const WS_REVIEW_LIMITS = { name: 120, comments: 4000, note: 1000, people: 500, cycles: 50, departments: 50, answers: 20, extend: 100 } as const;

export const WsReviewState = z.enum(WS_REVIEW_CYCLE_STATE);
export const WsReviewPotential = z.enum(WS_POTENTIAL);
export const WsReviewBand = z.enum(WS_PERFORMANCE_BAND);
export type WsReviewState = z.infer<typeof WsReviewState>;
export type WsReviewPotential = z.infer<typeof WsReviewPotential>;
export type WsReviewBand = z.infer<typeof WsReviewBand>;

/** A grade key of the cycle's scale, such as `meets`. */
export const WsReviewGradeKey = WsGrade.shape.key;
/** A grade as a list shows it: its key and its label in the cycle's own scale. */
/** A grade's place in its scale, which picks its colour: the top two, the middle, the one above the last, and the last. */
export const WS_REVIEW_GRADE_TIERS = ['top', 'upper', 'middle', 'lower', 'bottom'] as const;
export const WsReviewGradeTier = z.enum(WS_REVIEW_GRADE_TIERS);
export type WsReviewGradeTier = z.infer<typeof WsReviewGradeTier>;
/** The tier of `key` in `scale` (best first), or null when the scale does not hold it. One rule for the server and every screen. */
export function wsReviewGradeTier(scale: readonly { readonly key: string }[], key: string | null): WsReviewGradeTier | null {
  const index = scale.findIndex((grade) => grade.key === key);
  if (index < 0) return null;
  if (scale.length < 2) return 'upper';
  const place = index / (scale.length - 1);
  return index === scale.length - 1 ? 'bottom' : place <= 0.25 ? (index === 0 ? 'top' : 'upper') : place < 0.7 ? 'middle' : 'lower';
}
/** A grade as a list shows it: its key, its label in the cycle's scale and its tier there (null if the scale lost it). */
export const WsReviewGradeRef = z.strictObject({ key: WsReviewGradeKey, label: z.string().min(1).max(60), tier: WsReviewGradeTier.nullable() });
export type WsReviewGradeRef = z.infer<typeof WsReviewGradeRef>;

const Person = z.strictObject({ id: Id, displayName: DisplayName });

/** A cycle as lists name it. */
export const WsReviewCycleBrief = z.strictObject({
  id: Id,
  name: z.string().min(1).max(WS_REVIEW_LIMITS.name),
  state: WsReviewState,
  periodFrom: BusinessDate,
  periodTo: BusinessDate,
  selfDueOn: BusinessDate.nullable(),
  managerDueOn: BusinessDate.nullable(),
});
export type WsReviewCycleBrief = z.infer<typeof WsReviewCycleBrief>;

/** A cycle with the grade scale and the questions it was made with. */
export const WsReviewCycle = WsReviewCycleBrief.extend({ questions: WsQuestionSet, gradeScale: WsGradeScale });
export type WsReviewCycle = z.infer<typeof WsReviewCycle>;

/** How far a cycle has got, in people. */
export const WsReviewCounts = z.strictObject({
  total: z.int().min(0),
  selfSubmitted: z.int().min(0),
  managerSubmitted: z.int().min(0),
  /** With a final grade. */
  graded: z.int().min(0),
  published: z.int().min(0),
  acknowledged: z.int().min(0),
});
export type WsReviewCounts = z.infer<typeof WsReviewCounts>;

export const WsReviewCycleSummary = WsReviewCycleBrief.extend({ counts: WsReviewCounts, createdAt: Instant });
export type WsReviewCycleSummary = z.infer<typeof WsReviewCycleSummary>;

export const WsReviewParams = z.strictObject({ id: Id });
/** The answer of every write: the thing written, and when (the server's instant, for a draft's "Saved 10:42 IST"). */
export const WsReviewWritten = z.strictObject({ id: Id, at: Instant });
export type WsReviewWritten = z.infer<typeof WsReviewWritten>;

// --- the signed-in person's own reviews ---------------------------------------------------------------------------------

/** What the person has to do next on a review: write the self review, acknowledge the published grade, wait, or nothing. */
export const WS_REVIEW_NEXT = ['write_self', 'acknowledge', 'wait', 'done'] as const;
export const WsReviewNext = z.enum(WS_REVIEW_NEXT);
export type WsReviewNext = z.infer<typeof WsReviewNext>;

export const WsReviewMineItem = z.strictObject({
  id: Id,
  cycle: WsReviewCycleBrief,
  /** The person's own due date for the self review: the cycle's, or a later one an admin gave them. */
  selfDueOn: BusinessDate.nullable(),
  selfSubmittedAt: Instant.nullable(),
  publishedAt: Instant.nullable(),
  acknowledgedAt: Instant.nullable(),
  /** The final grade: only once published. */
  finalGrade: WsReviewGradeRef.nullable(),
  next: WsReviewNext,
});
export type WsReviewMineItem = z.infer<typeof WsReviewMineItem>;

/** API-280: the signed-in person's reviews in every cycle that has started, newest first, at most 50. */
export const WsReviewMine = z.strictObject({ items: z.array(WsReviewMineItem).max(WS_REVIEW_LIMITS.cycles) });
export type WsReviewMine = z.infer<typeof WsReviewMine>;

// --- the manager's reviews ------------------------------------------------------------------------------------------------

/** API-281's query: the cycle to show; the newest cycle that has started when left out. */
export const WsReviewTeamQuery = z.strictObject({ cycleId: Id.optional() });

export const WsReviewTeamItem = z.strictObject({
  id: Id,
  subject: WsPerson,
  /** The signed-in person is the manager recorded on this review (and may write the assessment); otherwise they are above them. */
  direct: z.boolean(),
  selfDueOn: BusinessDate.nullable(),
  managerDueOn: BusinessDate.nullable(),
  selfSubmitted: z.boolean(),
  managerSubmitted: z.boolean(),
  proposedGrade: WsReviewGradeRef.nullable(),
  finalGrade: WsReviewGradeRef.nullable(),
  /** The assessment is open for them now: manager review, recorded manager, not yet submitted. */
  canWrite: z.boolean(),
});
export type WsReviewTeamItem = z.infer<typeof WsReviewTeamItem>;

/** API-281: the reviews of the people the caller manages, directly or lower down, in one cycle, at most 500. */
export const WsReviewTeam = z.strictObject({
  /** Cycles the caller has reviews in, newest first, at most 20. */
  cycles: z.array(WsReviewCycleBrief).max(20),
  cycle: WsReviewCycleBrief.nullable(),
  items: z.array(WsReviewTeamItem).max(WS_REVIEW_LIMITS.people),
});
export type WsReviewTeam = z.infer<typeof WsReviewTeam>;

// --- one review ---------------------------------------------------------------------------------------------------------

export const WsReviewSelf = z.strictObject({
  answers: z.array(WsAnswer).max(WS_REVIEW_LIMITS.answers),
  suggestedGrade: WsReviewGradeKey.nullable(),
  submittedAt: Instant.nullable(),
});
export type WsReviewSelf = z.infer<typeof WsReviewSelf>;

export const WsReviewManager = z.strictObject({
  comments: z.string().max(WS_REVIEW_LIMITS.comments),
  submittedAt: Instant.nullable(),
});
export type WsReviewManager = z.infer<typeof WsReviewManager>;

export const WsReviewPromotion = z.strictObject({ recommended: z.boolean(), note: z.string().max(WS_REVIEW_LIMITS.note) });

/** The person's goals in the period, read from the goals tables: each with its progress as a whole percent. */
export const WsReviewGoalsContext = z.strictObject({
  objectives: z
    .array(
      z.strictObject({
        id: Id,
        title: z.string(),
        status: z.enum(WS_PROGRESS_STATUS),
        progress: z.int().min(0).max(100),
        /** The objective's share of the goals listed, a whole percent: its weight in its quarter, or, when the period holds several quarters' goals, its share of them all. */
        weight: z.int().min(0).max(100),
        keyResultCount: z.int().min(0),
      }),
    )
    .max(20),
  /** The weighted mean of the listed objectives' progress, or null with none. */
  averageProgress: z.int().min(0).max(100).nullable(),
});
export type WsReviewGoalsContext = z.infer<typeof WsReviewGoalsContext>;

/** The person's targets in the period, with what the entries add up to. Numbers are in thousandths. */
export const WsReviewTargetsContext = z.array(
  z.strictObject({
    id: Id,
    metricName: z.string(),
    periodLabel: z.string(),
    unit: z.enum(WS_TARGET_UNIT),
    targetValue: z.int(),
    actualValue: z.int().nullable(),
    /** Actual against target as a whole percent (inverted when lower is better), at most 999. */
    achievementPercent: z.int().min(0).max(999),
  }),
).max(20);

/** What reviewers said in the person's released 360 feedback, as averages only: never anyone's words or name. */
export const WsReviewFeedbackContext = z.strictObject({
  requests: z.int().min(0),
  responses: z.int().min(0),
  /** The mean of every rating answer, in thousandths of a point out of 5, or null with none. */
  averageRating: z.int().min(0).max(5000).nullable(),
  byQuestion: z.array(z.strictObject({ text: z.string(), average: z.int().min(0).max(5000) })).max(20),
});
export type WsReviewFeedbackContext = z.infer<typeof WsReviewFeedbackContext>;

export const WsReviewContext = z.strictObject({
  goals: WsReviewGoalsContext,
  targets: WsReviewTargetsContext,
  /** Null until a request about the person has been released. */
  feedback: WsReviewFeedbackContext.nullable(),
});
export type WsReviewContext = z.infer<typeof WsReviewContext>;

/** The person's published grades in their other cycles, newest first, at most 20. */
export const WsReviewHistoryItem = z.strictObject({ id: Id, cycle: WsReviewCycleBrief, finalGrade: WsReviewGradeRef });
export type WsReviewHistoryItem = z.infer<typeof WsReviewHistoryItem>;

/** API-282: one review, as the caller may read it. A field the caller has no right to is null, never an error. */
export const WsReviewDetail = z.strictObject({
  id: Id,
  cycle: WsReviewCycle,
  subject: WsPerson,
  /** The manager recorded when the cycle started; null at the top of the organisation. */
  manager: WsPerson.nullable(),
  viewer: z.strictObject({
    /** The caller is the person reviewed. */
    self: z.boolean(),
    /** The caller is the recorded manager or above them in the chain (never true for the person). */
    manager: z.boolean(),
    /** The caller is the recorded manager. */
    recordedManager: z.boolean(),
    admin: z.boolean(),
  }),
  can: z.strictObject({
    writeSelf: z.boolean(),
    writeManager: z.boolean(),
    calibrate: z.boolean(),
    acknowledge: z.boolean(),
  }),
  selfDueOn: BusinessDate.nullable(),
  managerDueOn: BusinessDate.nullable(),
  /** The self review: the person's always (drafts too), others' once submitted. */
  self: WsReviewSelf.nullable(),
  /** The manager's comments: the manager chain and admins always, the person once published. */
  assessment: WsReviewManager.nullable(),
  proposedGrade: WsReviewGradeKey.nullable(),
  proposedPotential: WsReviewPotential.nullable(),
  /** The final grade: the manager chain and admins always, the person once published. */
  finalGrade: WsReviewGradeKey.nullable(),
  finalPotential: WsReviewPotential.nullable(),
  /** Manager chain and admins only. */
  promotion: WsReviewPromotion.nullable(),
  /** Admins only. */
  calibrationNote: z.string().max(WS_REVIEW_LIMITS.note).nullable(),
  publishedAt: Instant.nullable(),
  acknowledgedAt: Instant.nullable(),
  acknowledgementNote: z.string().max(WS_REVIEW_LIMITS.note).nullable(),
  context: WsReviewContext,
  history: z.array(WsReviewHistoryItem).max(WS_REVIEW_LIMITS.cycles),
});
export type WsReviewDetail = z.infer<typeof WsReviewDetail>;

/**
 * API-283: save or submit the person's self review while the cycle is in self review. A draft keeps what is typed; a
 * submit needs every required question answered and cannot be undone. The answers are the cycle's questions.
 */
export const WsReviewSelfBody = z.strictObject({
  answers: z.array(WsAnswer).max(WS_REVIEW_LIMITS.answers),
  suggestedGrade: WsReviewGradeKey.nullable(),
  submit: z.boolean(),
});
export type WsReviewSelfBody = z.infer<typeof WsReviewSelfBody>;

/** API-284: save or submit the manager's assessment while the cycle is in manager review. A submit needs a comment, a grade and a potential. */
export const WsReviewManagerBody = z.strictObject({
  comments: z.string().max(WS_REVIEW_LIMITS.comments),
  proposedGrade: WsReviewGradeKey.nullable(),
  proposedPotential: WsReviewPotential.nullable(),
  promotionRecommended: z.boolean(),
  promotionNote: z.string().max(WS_REVIEW_LIMITS.note),
  submit: z.boolean(),
});
export type WsReviewManagerBody = z.infer<typeof WsReviewManagerBody>;

/** API-285: an admin's final grade and potential for one review, with a note, while the cycle is in calibration. */
export const WsReviewCalibrateBody = z.strictObject({
  finalGrade: WsReviewGradeKey,
  finalPotential: WsReviewPotential,
  note: z.string().max(WS_REVIEW_LIMITS.note),
});
export type WsReviewCalibrateBody = z.infer<typeof WsReviewCalibrateBody>;

/** API-286: the person acknowledges their published review, once, with an optional comment. */
export const WsReviewAcknowledgeBody = z.strictObject({ comment: z.string().max(WS_REVIEW_LIMITS.note) });
export type WsReviewAcknowledgeBody = z.infer<typeof WsReviewAcknowledgeBody>;

// --- admin: cycles --------------------------------------------------------------------------------------------------------

/** API-287: every cycle, newest period first, at most 50, with how far each has got. Admins only. */
export const WsReviewCycles = z.strictObject({ items: z.array(WsReviewCycleSummary).max(WS_REVIEW_LIMITS.cycles) });
export type WsReviewCycles = z.infer<typeof WsReviewCycles>;

export const WS_REVIEW_SCOPE = ['everyone', 'departments'] as const;

/** API-288: a new cycle, in draft, with a review for each person in it. */
export const WsReviewCycleBody = z.strictObject({
  name: z.string().trim().min(1).max(WS_REVIEW_LIMITS.name),
  periodFrom: BusinessDate,
  periodTo: BusinessDate,
  selfDueOn: BusinessDate,
  managerDueOn: BusinessDate,
  /** `everyone`: every active person. `departments`: the people of the chosen departments. */
  scope: z.enum(WS_REVIEW_SCOPE),
  departmentIds: z.array(Id).max(WS_REVIEW_LIMITS.departments),
});
export type WsReviewCycleBody = z.infer<typeof WsReviewCycleBody>;

/** API-289: move a cycle to its next state. `from` is the state the admin saw, so a double press cannot move it twice. */
export const WsReviewAdvanceBody = z.strictObject({ from: WsReviewState });
export type WsReviewAdvanceBody = z.infer<typeof WsReviewAdvanceBody>;
export const WsReviewAdvanced = z.strictObject({ id: Id, state: WsReviewState, published: z.int().min(0) });
export type WsReviewAdvanced = z.infer<typeof WsReviewAdvanced>;

/** One person's place in a cycle, for the admin's progress table. */
export const WsReviewCyclePerson = z.strictObject({
  id: Id,
  subject: WsPerson,
  manager: Person.nullable(),
  selfSubmitted: z.boolean(),
  managerSubmitted: z.boolean(),
  selfDueOn: BusinessDate.nullable(),
  managerDueOn: BusinessDate.nullable(),
  /** The due date is later than the cycle's: an admin extended it. */
  selfExtended: z.boolean(),
  managerExtended: z.boolean(),
});
export type WsReviewCyclePerson = z.infer<typeof WsReviewCyclePerson>;

/** API-294: one cycle with its progress, and every person in it (at most 500). Admins only. */
export const WsReviewCycleDetail = z.strictObject({
  cycle: WsReviewCycle,
  counts: WsReviewCounts,
  people: z.array(WsReviewCyclePerson).max(WS_REVIEW_LIMITS.people),
});
export type WsReviewCycleDetail = z.infer<typeof WsReviewCycleDetail>;

export const WS_REVIEW_DUE_KIND = ['self', 'manager'] as const;

/** API-291: give chosen people in a cycle a later due date for one stage. */
export const WsReviewExtendBody = z.strictObject({
  kind: z.enum(WS_REVIEW_DUE_KIND),
  /** Review ids (from API-294) of the people to extend. */
  reviewIds: z.array(Id).min(1).max(WS_REVIEW_LIMITS.extend),
  dueOn: BusinessDate,
});
export type WsReviewExtendBody = z.infer<typeof WsReviewExtendBody>;
export const WsReviewExtended = z.strictObject({ updated: z.int().min(0) });
export type WsReviewExtended = z.infer<typeof WsReviewExtended>;

/** API-295: what the new-cycle form offers: the departments, each with how many active people it holds. Admins only. */
export const WsReviewOptions = z.strictObject({
  departments: z.array(z.strictObject({ id: Id, name: OrgUnitName, people: z.int().min(0) })).max(200),
  /** Every active person: the size of an "everyone" cycle. */
  everyone: z.int().min(0),
});
export type WsReviewOptions = z.infer<typeof WsReviewOptions>;

// --- admin: calibration ---------------------------------------------------------------------------------------------------

export const WsReviewCalibrationRow = z.strictObject({
  id: Id,
  subject: WsPerson,
  manager: Person.nullable(),
  selfSubmitted: z.boolean(),
  managerSubmitted: z.boolean(),
  proposedGrade: WsReviewGradeKey.nullable(),
  finalGrade: WsReviewGradeKey.nullable(),
  proposedPotential: WsReviewPotential.nullable(),
  finalPotential: WsReviewPotential.nullable(),
  promotionRecommended: z.boolean(),
  hasNote: z.boolean(),
  /** The caller's own review (or, during a view-as, the viewing admin's): its grades are held back, and they cannot set its final grade. */
  own: z.boolean(),
});
export type WsReviewCalibrationRow = z.infer<typeof WsReviewCalibrationRow>;

/** A grade of the scale with its counts: what managers proposed, what is final, and the one a person is placed by. */
export const WsReviewDistributionRow = z.strictObject({
  key: WsReviewGradeKey,
  label: z.string(),
  band: WsReviewBand,
  expectedShare: z.int().min(0).max(100).nullable(),
  proposed: z.int().min(0),
  final: z.int().min(0),
  /** The final grade where there is one, otherwise the proposed. */
  current: z.int().min(0),
  /** The people the expected share stands for: its share of the people who have a grade now; null without a share. */
  expected: z.int().min(0).nullable(),
});
export type WsReviewDistributionRow = z.infer<typeof WsReviewDistributionRow>;

export const WsReviewGridCell = z.strictObject({
  band: WsReviewBand,
  potential: WsReviewPotential,
  /** The people placed here; `id` is their review's, which opens it. */
  people: z.array(z.strictObject({ id: Id, displayName: DisplayName })).max(WS_REVIEW_LIMITS.people),
});
export type WsReviewGridCell = z.infer<typeof WsReviewGridCell>;

/** API-290: the calibration of one cycle. Admins only. */
export const WsReviewCalibration = z.strictObject({
  cycle: WsReviewCycle,
  /** Final grades may be set: the cycle is in calibration. */
  canCalibrate: z.boolean(),
  rows: z.array(WsReviewCalibrationRow).max(WS_REVIEW_LIMITS.people),
  distribution: z.array(WsReviewDistributionRow).max(10),
  /** People with a grade now (final, else proposed). */
  rated: z.int().min(0),
  /** The nine cells, performance band by potential, in order: high, medium, low band; high, medium, low potential. */
  grid: z.array(WsReviewGridCell).length(9),
  /** People who cannot be placed: no grade or no potential yet. */
  unplaced: z.int().min(0),
  /** People still without a final grade, whose subject is active: they are not published. The caller's own review is not counted. */
  withoutFinal: z.int().min(0),
});
export type WsReviewCalibration = z.infer<typeof WsReviewCalibration>;

// --- admin: grade scale ---------------------------------------------------------------------------------------------------

/** API-292 and API-293: the default grade scale new cycles copy. Admins only. */
export const WsReviewSettings = z.strictObject({ gradeScale: WsGradeScale });
export type WsReviewSettings = z.infer<typeof WsReviewSettings>;

export const WS_REVIEWS_ENDPOINTS = {
  'API-280': { id: 'API-280', method: 'GET', path: '/api/v1/reviews/mine', response: WsReviewMine },
  'API-281': { id: 'API-281', method: 'GET', path: '/api/v1/reviews/team', query: WsReviewTeamQuery, response: WsReviewTeam },
  'API-282': { id: 'API-282', method: 'GET', path: '/api/v1/reviews/review/:id', params: WsReviewParams, response: WsReviewDetail },
  'API-283': { id: 'API-283', method: 'POST', path: '/api/v1/reviews/review/:id/self', params: WsReviewParams, body: WsReviewSelfBody, response: WsReviewWritten },
  'API-284': { id: 'API-284', method: 'POST', path: '/api/v1/reviews/review/:id/manager', params: WsReviewParams, body: WsReviewManagerBody, response: WsReviewWritten },
  'API-285': { id: 'API-285', method: 'POST', path: '/api/v1/reviews/review/:id/calibrate', params: WsReviewParams, body: WsReviewCalibrateBody, response: WsReviewWritten },
  'API-286': { id: 'API-286', method: 'POST', path: '/api/v1/reviews/review/:id/acknowledge', params: WsReviewParams, body: WsReviewAcknowledgeBody, response: WsReviewWritten },
  'API-287': { id: 'API-287', method: 'GET', path: '/api/v1/reviews/cycles', response: WsReviewCycles },
  'API-288': { id: 'API-288', method: 'POST', path: '/api/v1/reviews/cycles', body: WsReviewCycleBody, response: WsReviewWritten },
  'API-289': { id: 'API-289', method: 'POST', path: '/api/v1/reviews/cycles/:id/advance', params: WsReviewParams, body: WsReviewAdvanceBody, response: WsReviewAdvanced },
  'API-290': { id: 'API-290', method: 'GET', path: '/api/v1/reviews/cycles/:id/calibration', params: WsReviewParams, response: WsReviewCalibration },
  'API-291': { id: 'API-291', method: 'POST', path: '/api/v1/reviews/cycles/:id/extend', params: WsReviewParams, body: WsReviewExtendBody, response: WsReviewExtended },
  'API-292': { id: 'API-292', method: 'GET', path: '/api/v1/reviews/settings', response: WsReviewSettings },
  'API-293': { id: 'API-293', method: 'POST', path: '/api/v1/reviews/settings', body: WsReviewSettings, response: WsReviewSettings },
  'API-294': { id: 'API-294', method: 'GET', path: '/api/v1/reviews/cycles/:id', params: WsReviewParams, response: WsReviewCycleDetail },
  'API-295': { id: 'API-295', method: 'GET', path: '/api/v1/reviews/options', response: WsReviewOptions },
} as const satisfies Record<string, WsEndpoint>;
