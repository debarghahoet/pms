// The KPI-and-feedback pilot's contracts (docs/dev/pilot.md; pilot branch only, never merged into main): API-370 to
// API-379 for KPIs, their notes and ratings, and departments' periods, API-380 to API-389 for self feedback. Paths are under /api/v1/pilot.
//
// Read before you use this file:
// - Only GET and POST, as every workspace endpoint: a change is a POST to a sub-path (`/update`, `/delete`, `/note`,
//   `/rating`, `/withdraw`, `/reply`), never PATCH, PUT or DELETE. The route registry serves nothing else.
// - The optimistic version is a `version` in the body of an update, not If-Match (the If-Match list is pinned by a test).
//   An update whose `version` is not the row's answers CONFLICT_STALE. Every table of db/schema/pilot.ts has a `version`
//   column and so a trigger: each UPDATE must set `version = version + 1`.
// - Every exported name starts with `Pilot` or `PILOT_`, so `export *` in the contracts index never clashes.
// - Levels are stored 1 to 4; the labels live in PILOT_LEVELS only (decision P2). No number is ever shown.
//   Only the manager gives a level (a KPI's rating). Since 21 Dec the person gives none: a note is a comment, and self feedback is a set of answers to the questions an admin sets (decision P10).
//   A body from an older tab may still carry a `level`: it is accepted and ignored.
// - Self feedback (API-380 to API-385) and its admin-set questions (API-386 to API-389, decision P10); its shapes are final here.
//   Its answers are an array of { questionId, question, answer } that keeps the question's text (see PilotSelfFeedbackAnswers).
// - Periods (decision P9): a KPI has a period, the person writes a note every month, and the manager rates once for each period
//   (pilot-periods.ts holds the arithmetic and the rating window). A department has a default period an admin sets (API-378, API-379).
// - Check-in cadence (P12): a KPI also has a `checkin` cadence, how often the person writes a check-in (monthly, every 2 months or
//   quarterly; pilot-periods.ts says which months are due). A department has a default cadence beside its default period, and a new KPI
//   starts with its department's unless its creator chose one. Any cadence goes with any period. A cadence applies from the month it is
//   set (`PilotKpi.checkinFrom`): a block that began before it is never asked for.
import { z } from 'zod';
import { BusinessDate, Count, Id, Instant } from './http.ts';
import { PILOT_CHECKIN, PILOT_PERIOD, PILOT_PERIOD_ID_PATTERN } from './pilot-periods.ts';
import { PersonRef } from './refs.ts';
import { type WsEndpoint, WsPerson } from './ws-org.ts';

// ---------------------------------------------------------------------------------------------------------------
// The scale and the enumerations

/** Decision P2 (labels changed 21 Dec): the labels of the manager's four levels, in one place. The database stores 1 to 4 and no more. */
export const PILOT_LEVELS = [
  { level: 1, label: 'Not started' },
  { level: 2, label: 'Off track' },
  { level: 3, label: 'On track' },
  { level: 4, label: 'Beyond expectations' },
] as const;
export const PilotLevel = z.int().min(1).max(4);
export type PilotLevel = z.infer<typeof PilotLevel>;
export const PilotLevelEntry = z.strictObject({ level: PilotLevel, label: z.string().min(1).max(40) });
export type PilotLevelEntry = z.infer<typeof PilotLevelEntry>;

/** The label of a level, for the screens. */
export function pilotLevelLabel(level: number): string {
  return PILOT_LEVELS.find((l) => l.level === level)?.label ?? '';
}

export const PilotPeriod = z.enum(PILOT_PERIOD);
export type PilotPeriod = z.infer<typeof PilotPeriod>;
/** A period's id: `YYYY-MM`, `YYYY-Qn`, `YYYY-Hn` or `YYYY` (whether it is a real period is for `periodOf`). */
export const PilotPeriodId = z.string().regex(PILOT_PERIOD_ID_PATTERN);
export type PilotPeriodId = z.infer<typeof PilotPeriodId>;
/** How often the person writes a check-in on a KPI (P12): monthly, every 2 months or quarterly. */
export const PilotCheckin = z.enum(PILOT_CHECKIN);
export type PilotCheckin = z.infer<typeof PilotCheckin>;

export const PILOT_KPI_ORIGIN = ['assigned', 'own'] as const;
export const PilotKpiOrigin = z.enum(PILOT_KPI_ORIGIN);
export type PilotKpiOrigin = z.infer<typeof PilotKpiOrigin>;
export const PILOT_KPI_STATE = ['active', 'closed'] as const;
export const PilotKpiState = z.enum(PILOT_KPI_STATE);
export type PilotKpiState = z.infer<typeof PilotKpiState>;
export const PILOT_SELF_FEEDBACK_STATE = ['requested', 'submitted', 'cancelled'] as const;
export const PilotSelfFeedbackState = z.enum(PILOT_SELF_FEEDBACK_STATE);
export type PilotSelfFeedbackState = z.infer<typeof PilotSelfFeedbackState>;

/** The limits the database checks too. */
export const PILOT_TITLE_MAX = 120;
export const PILOT_TEXT_MAX = 2000;
export const PILOT_REQUEST_NOTE_MAX = 500;
/** A self feedback question's text, and how many active questions one set holds (decision P10). */
export const PILOT_SF_QUESTION_MAX = 200;
export const PILOT_SF_QUESTIONS_MAX = 10;
/** How many months of entries a KPI's answer holds, newest first. */
export const PILOT_HISTORY_MONTHS = 12;
/** How many ratings a KPI's answer holds, newest first. */
export const PILOT_HISTORY_RATINGS = 24;
/** The most KPIs one person holds in an answer, and the most reports in the team table. */
export const PILOT_KPIS_MAX = 100;
export const PILOT_TEAM_MAX = 200;

/** A month, `YYYY-MM`. */
export const PilotMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export type PilotMonth = z.infer<typeof PilotMonth>;

const Title = z.string().trim().min(1).max(PILOT_TITLE_MAX);
const Text = z.string().trim().min(1).max(PILOT_TEXT_MAX);
/** A comment that may be left empty. */
const OptionalText = z.string().trim().max(PILOT_TEXT_MAX);

/**
 * Self feedback's answers (decision P10): one entry for each question, in the order they were asked. `question` is the question's text at
 * the moment of submitting, so editing or deleting a question later never changes past feedback. Answers sealed before P10 (three fixed
 * questions) read as this array too (modules/pilot/self-feedback/model.ts).
 */
export const PilotSelfFeedbackAnswer = z.strictObject({ questionId: Id, question: z.string().min(1).max(PILOT_SF_QUESTION_MAX), answer: Text });
export type PilotSelfFeedbackAnswer = z.infer<typeof PilotSelfFeedbackAnswer>;
export const PilotSelfFeedbackAnswers = z.array(PilotSelfFeedbackAnswer).min(1).max(PILOT_SF_QUESTIONS_MAX);
/**
 * Answers sealed before P10 were an object keyed by these three keys. They read as the array above with the company set's fixed ids
 * (migration 0014 inserts the same ids and texts), so old feedback keeps showing what was asked.
 */
export const PILOT_SF_LEGACY_QUESTIONS = [
  { key: 'wentWell', id: '5f0c0001-0000-4000-8000-000000000001', text: 'What went well?' },
  { key: 'hard', id: '5f0c0001-0000-4000-8000-000000000002', text: 'What was hard?' },
  { key: 'grow', id: '5f0c0001-0000-4000-8000-000000000003', text: 'What do you want to get better at?' },
] as const;
export type PilotSelfFeedbackAnswers = z.infer<typeof PilotSelfFeedbackAnswers>;

// ---------------------------------------------------------------------------------------------------------------
// KPIs (API-370 to API-377)

/** The person's note for one month, with the month. It is a comment only. */
export const PilotKpiMonthNote = z.strictObject({ month: PilotMonth, comment: Text, at: Instant });
export type PilotKpiMonthNote = z.infer<typeof PilotKpiMonthNote>;

/** The manager's rating of a KPI for one period (its id says which). The comment is empty when they wrote none. */
export const PilotKpiRating = z.strictObject({ periodId: PilotPeriodId, level: PilotLevel, comment: OptionalText, by: PersonRef, at: Instant });
export type PilotKpiRating = z.infer<typeof PilotKpiRating>;

export const PilotKpi = z.strictObject({
  id: Id,
  title: Title,
  description: z.string().max(PILOT_TEXT_MAX),
  origin: PilotKpiOrigin,
  state: PilotKpiState,
  /** How often the manager rates it. */
  period: PilotPeriod,
  /** How often the person writes a check-in on it (P12). */
  checkin: PilotCheckin,
  /**
   * The month that cadence applies from (review R3): the month the KPI was made, or the month its cadence was last changed if later
   * (`checkinSince`). Pass it as `since` to `checkinsOwed`: a block that began before it is never asked for. The server always sends it;
   * it may be missing only from an older payload, which reads as the month the KPI was made.
   */
  checkinFrom: PilotMonth.nullable().optional(),
  /** Who made it: the manager for an assigned KPI, the person for an own one. */
  createdBy: PersonRef,
  createdAt: Instant,
  closedAt: Instant.nullable(),
  /** The row's version, sent back with an update. */
  version: z.int().min(1),
  /** The viewer may edit, close or reopen it: the creator side only. */
  canEdit: z.boolean(),
  /** The viewer may delete it: the creator side, and only while no month has an entry. */
  canDelete: z.boolean(),
  /** The person's notes for the last PILOT_HISTORY_MONTHS months, newest first; months with no note are left out. */
  notes: z.array(PilotKpiMonthNote).max(PILOT_HISTORY_MONTHS),
  /** The manager's ratings, one for each period rated, newest first (the last PILOT_HISTORY_RATINGS). */
  ratings: z.array(PilotKpiRating).max(PILOT_HISTORY_RATINGS),
  /** The periods whose rating window is open today, oldest first: empty for a closed KPI. The viewer who rates may rate these. */
  ratingOpen: z.array(PilotPeriodId).max(2),
});
export type PilotKpi = z.infer<typeof PilotKpi>;

/** API-370 and API-371: a person's KPIs as the viewer may see them. */
export const PilotKpiView = z.strictObject({
  person: WsPerson,
  /** The month before this one: the two whose entries may still be written (decision P5), by IST date. */
  window: z.strictObject({ current: PilotMonth, previous: PilotMonth }),
  levels: z.array(PilotLevelEntry).length(4),
  /** Today, IST: the rating windows are read against it. */
  today: BusinessDate,
  /** The period of the person's department, which a new KPI of theirs starts with ('monthly' when none is set). */
  defaultPeriod: PilotPeriod,
  /** The check-in cadence of the person's department, which a new KPI of theirs starts with ('monthly' when none is set). */
  defaultCheckin: PilotCheckin,
  /** The viewer is the person. They write the notes. */
  isSelf: z.boolean(),
  /** The viewer is the person's direct manager: they assign KPIs and rate. */
  canAssign: z.boolean(),
  canRate: z.boolean(),
  /** From their manager. */
  assigned: z.array(PilotKpi).max(PILOT_KPIS_MAX),
  /** The person's own: they count for them but are not what they are judged on. */
  own: z.array(PilotKpi).max(PILOT_KPIS_MAX),
});
export type PilotKpiView = z.infer<typeof PilotKpiView>;

export const PilotKpiParams = z.strictObject({ id: Id });
export type PilotKpiParams = z.infer<typeof PilotKpiParams>;
export const PilotKpiMonthParams = z.strictObject({ id: Id, month: PilotMonth });
export type PilotKpiMonthParams = z.infer<typeof PilotKpiMonthParams>;
export const PilotKpiPeriodParams = z.strictObject({ id: Id, periodId: PilotPeriodId });
export type PilotKpiPeriodParams = z.infer<typeof PilotKpiPeriodParams>;
export const PilotDepartmentParams = z.strictObject({ id: Id });
export type PilotDepartmentParams = z.infer<typeof PilotDepartmentParams>;
export const PilotPersonParams = z.strictObject({ personId: Id });
export type PilotPersonParams = z.infer<typeof PilotPersonParams>;

/** API-372: for oneself (an own KPI) or for a direct report (an assigned one). The period and the check-in cadence are the person's department's unless given. */
export const PilotKpiCreateBody = z.strictObject({ personId: Id, title: Title, description: OptionalText.optional(), period: PilotPeriod.optional(), checkin: PilotCheckin.optional() });
export type PilotKpiCreateBody = z.infer<typeof PilotKpiCreateBody>;

/** API-373: what changes, with the version it was based on. `state` closes or reopens. */
export const PilotKpiUpdateBody = z
  .strictObject({
    version: z.int().min(1),
    title: Title.optional(),
    description: OptionalText.optional(),
    state: PilotKpiState.optional(),
    period: PilotPeriod.optional(),
    checkin: PilotCheckin.optional(),
  })
  .refine((b) => b.title !== undefined || b.description !== undefined || b.state !== undefined || b.period !== undefined || b.checkin !== undefined, 'nothing to change');
export type PilotKpiUpdateBody = z.infer<typeof PilotKpiUpdateBody>;

/** API-375: the person's note for a month: a comment. `level` is from older tabs and ignored. */
export const PilotKpiNoteBody = z.strictObject({ comment: Text, level: PilotLevel.optional() });
export type PilotKpiNoteBody = z.infer<typeof PilotKpiNoteBody>;

/** API-376: the manager's rating for a period; the comment may be empty. */
export const PilotKpiRatingBody = z.strictObject({ level: PilotLevel, comment: OptionalText.default('') });
export type PilotKpiRatingBody = z.infer<typeof PilotKpiRatingBody>;

/** The answer to a write: what it made or changed, and the version to send with the next update. */
export const PilotWritten = z.strictObject({ id: Id, version: z.int().min(1) });
export type PilotWritten = z.infer<typeof PilotWritten>;
/** The answer to a delete. */
export const PilotDeleted = z.strictObject({ id: Id });
export type PilotDeleted = z.infer<typeof PilotDeleted>;

/** One direct report in the team table: this month's counts over their active KPIs. */
export const PilotTeamRow = z.strictObject({
  person: WsPerson,
  activeKpis: Count,
  /** Active KPIs whose check-in is due now: a block whose write window is open (`checkinsOwed`, P12). Between due months a KPI is not in it. */
  checkinsDue: Count,
  /** Of those, the KPIs whose due check-in is written: the rest are the person's to write. */
  checkinsWritten: Count,
  /** Active KPIs with a rating window open today (the ones the manager may rate now). */
  rateable: Count,
  /** Of those, the KPIs rated for every period open. */
  rated: Count,
  /** Of those, the KPIs with an open period not yet rated: the manager's to do. */
  toRate: Count,
  /** Self feedback asked of them and not yet answered (0 or 1). */
  selfFeedbackOpen: Count,
});
export type PilotTeamRow = z.infer<typeof PilotTeamRow>;

/** API-377: the viewer's direct reports. */
export const PilotTeam = z.strictObject({
  today: BusinessDate,
  month: PilotMonth,
  people: z.array(PilotTeamRow).max(PILOT_TEAM_MAX),
});
export type PilotTeam = z.infer<typeof PilotTeam>;

/**
 * API-414: the direct reports of a person the viewer may see (decision P1: the person, a manager above them, or an admin), so a manager
 * above can go down the line one level at a time; and whom that person reports to, for the way back up. Nobody else learns of either.
 */
export const PilotPersonTeam = PilotTeam.extend({ reportsTo: WsPerson.nullable() });
export type PilotPersonTeam = z.infer<typeof PilotPersonTeam>;

// ---------------------------------------------------------------------------------------------------------------
// Departments' default periods and check-in cadences (API-378, API-379): admins only

export const PilotDepartmentPeriod = z.strictObject({ department: z.strictObject({ id: Id, name: z.string().min(1).max(120) }), period: PilotPeriod, checkin: PilotCheckin });
export type PilotDepartmentPeriod = z.infer<typeof PilotDepartmentPeriod>;
/** API-378: every department with its default period and check-in cadence ('monthly' where none is set), by name. */
export const PilotDepartmentPeriods = z.strictObject({ items: z.array(PilotDepartmentPeriod).max(500) });
export type PilotDepartmentPeriods = z.infer<typeof PilotDepartmentPeriods>;
/** API-379's body: the default period, the default check-in cadence, or both; what is left out keeps its value. */
export const PilotDepartmentPeriodBody = z
  .strictObject({ period: PilotPeriod.optional(), checkin: PilotCheckin.optional() })
  .refine((b) => b.period !== undefined || b.checkin !== undefined, 'nothing to change');
export type PilotDepartmentPeriodBody = z.infer<typeof PilotDepartmentPeriodBody>;

// ---------------------------------------------------------------------------------------------------------------
// Self feedback (API-380 to API-385; built by the second builder)

/** A question as the person sees it. */
export const PilotSfQuestionRef = z.strictObject({ id: Id, text: z.string().min(1).max(PILOT_SF_QUESTION_MAX) });
export type PilotSfQuestionRef = z.infer<typeof PilotSfQuestionRef>;

/** One self feedback: an open request (`requested`), or a submission (`submitted`), with the manager's reply if any. */
export const PilotSelfFeedback = z.strictObject({
  id: Id,
  person: PersonRef,
  state: PilotSelfFeedbackState,
  /** Who asked, and their note; null for self feedback given unasked. */
  requestedBy: PersonRef.nullable(),
  requestNote: z.string().max(PILOT_REQUEST_NOTE_MAX).nullable(),
  requestedAt: Instant.nullable(),
  /** Null until it is submitted. */
  answers: PilotSelfFeedbackAnswers.nullable(),
  submittedAt: Instant.nullable(),
  reply: z.strictObject({ comment: Text, by: PersonRef, at: Instant }).nullable(),
  version: z.int().min(1),
});
export type PilotSelfFeedback = z.infer<typeof PilotSelfFeedback>;

/** API-380: the viewer's own: the request open for them, and what they have given, newest first. */
export const PilotSelfFeedbackMine = z.strictObject({
  open: PilotSelfFeedback.nullable(),
  items: z.array(PilotSelfFeedback).max(100),
  /** The questions the viewer answers now (decision P10): their department's own set, else the company's; in order. */
  questions: z.array(PilotSfQuestionRef).min(1).max(PILOT_SF_QUESTIONS_MAX),
});
export type PilotSelfFeedbackMine = z.infer<typeof PilotSelfFeedbackMine>;

/** API-382: the same for a person the viewer may see, and what the viewer may do about it. */
export const PilotSelfFeedbackPerson = z.strictObject({
  person: WsPerson,
  open: PilotSelfFeedback.nullable(),
  items: z.array(PilotSelfFeedback).max(100),
  canAsk: z.boolean(),
  canReply: z.boolean(),
});
export type PilotSelfFeedbackPerson = z.infer<typeof PilotSelfFeedbackPerson>;

/**
 * API-381: answers an open request (`requestId`) or gives self feedback unasked. `answers` has one entry for each of the viewer's current
 * questions (API-380's `questions`), each once; otherwise the answer is 409 CONFLICT_STATE with `details.reason` `questions_changed`.
 * `level` is from older tabs and ignored.
 */
export const PilotSelfFeedbackAnswerInput = z.strictObject({ questionId: Id, answer: Text });
export type PilotSelfFeedbackAnswerInput = z.infer<typeof PilotSelfFeedbackAnswerInput>;
export const PilotSelfFeedbackSubmitBody = z.strictObject({
  requestId: Id.optional(),
  answers: z.array(PilotSelfFeedbackAnswerInput).min(1).max(PILOT_SF_QUESTIONS_MAX),
  level: PilotLevel.optional(),
});
export type PilotSelfFeedbackSubmitBody = z.infer<typeof PilotSelfFeedbackSubmitBody>;
/** API-383: the direct manager asks, with an optional note. */
export const PilotSelfFeedbackRequestBody = z.strictObject({ personId: Id, note: z.string().trim().max(PILOT_REQUEST_NOTE_MAX).optional() });
export type PilotSelfFeedbackRequestBody = z.infer<typeof PilotSelfFeedbackRequestBody>;
/** API-385: the manager's reply, written once and editable. */
export const PilotSelfFeedbackReplyBody = z.strictObject({ comment: Text });
export type PilotSelfFeedbackReplyBody = z.infer<typeof PilotSelfFeedbackReplyBody>;

export const PilotSelfFeedbackWritten = z.strictObject({ id: Id, version: z.int().min(1) });
export type PilotSelfFeedbackWritten = z.infer<typeof PilotSelfFeedbackWritten>;

// ---------------------------------------------------------------------------------------------------------------
// Self feedback questions (decision P10; API-386 to API-389): admins only

/** One active question of a set, with the version an update is based on. `position` is from 1, in order. */
export const PilotSfQuestion = z.strictObject({ id: Id, text: z.string().min(1).max(PILOT_SF_QUESTION_MAX), position: z.int().min(1), version: z.int().min(1) });
export type PilotSfQuestion = z.infer<typeof PilotSfQuestion>;
/** A department with the questions of its own set: `own` is false (and `questions` empty) while it uses the company's. */
export const PilotSfDepartmentSet = z.strictObject({
  department: z.strictObject({ id: Id, name: z.string().min(1).max(120) }),
  own: z.boolean(),
  questions: z.array(PilotSfQuestion).max(PILOT_SF_QUESTIONS_MAX),
});
export type PilotSfDepartmentSet = z.infer<typeof PilotSfDepartmentSet>;
/** API-386: the company set, and every department (as API-378 lists them) with its own set if it has one. Active questions only. */
export const PilotSfQuestionSets = z.strictObject({
  company: z.array(PilotSfQuestion).max(PILOT_SF_QUESTIONS_MAX),
  departments: z.array(PilotSfDepartmentSet).max(500),
});
export type PilotSfQuestionSets = z.infer<typeof PilotSfQuestionSets>;
/** API-387: adds a question at the end of a set (`departmentId` null is the company set). 409 `uses_company_questions`, 409 `too_many_questions`. */
export const PilotSfQuestionCreateBody = z.strictObject({ departmentId: Id.nullable(), text: z.string().trim().min(1).max(PILOT_SF_QUESTION_MAX) });
export type PilotSfQuestionCreateBody = z.infer<typeof PilotSfQuestionCreateBody>;
/**
 * API-388: one change to a question, with the version it was based on: new text, one place up or down, or delete (`archived: true`).
 * 409 `last_question` when it is the last active question of its set; CONFLICT_STALE when the version is not the row's.
 */
export const PilotSfQuestionUpdateBody = z
  .strictObject({ version: z.int().min(1), text: z.string().trim().min(1).max(PILOT_SF_QUESTION_MAX).optional(), move: z.enum(['up', 'down']).optional(), archived: z.literal(true).optional() })
  .refine((b) => [b.text, b.move, b.archived].filter((v) => v !== undefined).length === 1, 'exactly one change');
export type PilotSfQuestionUpdateBody = z.infer<typeof PilotSfQuestionUpdateBody>;
/** API-389: `own` copies the company's active questions into the department (409 `has_own_questions` if it has its own); `company` deletes its own set. */
export const PilotSfDepartmentModeBody = z.strictObject({ mode: z.enum(['own', 'company']) });
export type PilotSfDepartmentModeBody = z.infer<typeof PilotSfDepartmentModeBody>;

// ---------------------------------------------------------------------------------------------------------------
// The catalogue

export const PILOT_KPI_ENDPOINTS = {
  'API-370': { id: 'API-370', method: 'GET', path: '/api/v1/pilot/kpis/mine', response: PilotKpiView },
  'API-371': { id: 'API-371', method: 'GET', path: '/api/v1/pilot/people/:personId/kpis', params: PilotPersonParams, response: PilotKpiView },
  'API-372': { id: 'API-372', method: 'POST', path: '/api/v1/pilot/kpis', body: PilotKpiCreateBody, response: PilotWritten },
  'API-373': { id: 'API-373', method: 'POST', path: '/api/v1/pilot/kpis/:id/update', params: PilotKpiParams, body: PilotKpiUpdateBody, response: PilotWritten },
  'API-374': { id: 'API-374', method: 'POST', path: '/api/v1/pilot/kpis/:id/delete', params: PilotKpiParams, response: PilotDeleted },
  'API-375': { id: 'API-375', method: 'POST', path: '/api/v1/pilot/kpis/:id/months/:month/note', params: PilotKpiMonthParams, body: PilotKpiNoteBody, response: PilotWritten },
  'API-376': { id: 'API-376', method: 'POST', path: '/api/v1/pilot/kpis/:id/periods/:periodId/rating', params: PilotKpiPeriodParams, body: PilotKpiRatingBody, response: PilotWritten },
  'API-377': { id: 'API-377', method: 'GET', path: '/api/v1/pilot/team', response: PilotTeam },
  'API-414': { id: 'API-414', method: 'GET', path: '/api/v1/pilot/people/:personId/team', params: PilotPersonParams, response: PilotPersonTeam },
  'API-378': { id: 'API-378', method: 'GET', path: '/api/v1/pilot/departments/periods', response: PilotDepartmentPeriods },
  'API-379': { id: 'API-379', method: 'POST', path: '/api/v1/pilot/departments/:id/period', params: PilotDepartmentParams, body: PilotDepartmentPeriodBody, response: PilotDepartmentPeriod },
} as const satisfies Record<string, WsEndpoint>;

export const PILOT_SELF_FEEDBACK_ENDPOINTS = {
  'API-380': { id: 'API-380', method: 'GET', path: '/api/v1/pilot/self-feedback/mine', response: PilotSelfFeedbackMine },
  'API-381': { id: 'API-381', method: 'POST', path: '/api/v1/pilot/self-feedback', body: PilotSelfFeedbackSubmitBody, response: PilotSelfFeedbackWritten },
  'API-382': { id: 'API-382', method: 'GET', path: '/api/v1/pilot/people/:personId/self-feedback', params: PilotPersonParams, response: PilotSelfFeedbackPerson },
  'API-383': { id: 'API-383', method: 'POST', path: '/api/v1/pilot/self-feedback/requests', body: PilotSelfFeedbackRequestBody, response: PilotSelfFeedbackWritten },
  'API-384': { id: 'API-384', method: 'POST', path: '/api/v1/pilot/self-feedback/requests/:id/withdraw', params: PilotKpiParams, response: PilotSelfFeedbackWritten },
  'API-385': { id: 'API-385', method: 'POST', path: '/api/v1/pilot/self-feedback/:id/reply', params: PilotKpiParams, body: PilotSelfFeedbackReplyBody, response: PilotSelfFeedbackWritten },
  'API-386': { id: 'API-386', method: 'GET', path: '/api/v1/pilot/self-feedback/questions', response: PilotSfQuestionSets },
  'API-387': { id: 'API-387', method: 'POST', path: '/api/v1/pilot/self-feedback/questions', body: PilotSfQuestionCreateBody, response: PilotWritten },
  'API-388': { id: 'API-388', method: 'POST', path: '/api/v1/pilot/self-feedback/questions/:id/update', params: PilotKpiParams, body: PilotSfQuestionUpdateBody, response: PilotWritten },
  'API-389': { id: 'API-389', method: 'POST', path: '/api/v1/pilot/departments/:id/self-feedback-questions', params: PilotDepartmentParams, body: PilotSfDepartmentModeBody, response: PilotSfDepartmentSet },
} as const satisfies Record<string, WsEndpoint>;

/** Everything the pilot serves beyond the workspace modules it keeps. */
export const PILOT_ENDPOINTS = { ...PILOT_KPI_ENDPOINTS, ...PILOT_SELF_FEEDBACK_ENDPOINTS } as const;
