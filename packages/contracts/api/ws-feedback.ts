// 360 feedback (API-260 to API-279; paths under /api/v1/feedback). A request is about one person (the subject): the
// reviewers named on it answer a snapshot of the question set, the subject's manager chain and admins read every
// response by name, and the subject reads only the released summary, with small groups withheld when it is anonymous.
// Feedback given without being asked is the same record with kind `given`: already submitted and released, named.
import { z } from 'zod';
import { BusinessDate, Id, Instant } from './http.ts';
import { type WsEndpoint, WsAnswer, WsPerson, WsQuestion, WsQuestionSet } from './ws-org.ts';
import {
  WS_FEEDBACK_ANONYMITY,
  WS_FEEDBACK_RELATIONSHIP,
  WS_FEEDBACK_REQUEST_KIND,
  WS_FEEDBACK_REQUEST_STATE,
  WS_FEEDBACK_REVIEWER_STATE,
} from './ws-enums.ts';

export const WsFeedbackRelationship = z.enum(WS_FEEDBACK_RELATIONSHIP);
export type WsFeedbackRelationship = z.infer<typeof WsFeedbackRelationship>;
export const WsFeedbackRequestState = z.enum(WS_FEEDBACK_REQUEST_STATE);
export type WsFeedbackRequestState = z.infer<typeof WsFeedbackRequestState>;
export const WsFeedbackKind = z.enum(WS_FEEDBACK_REQUEST_KIND);
export type WsFeedbackKind = z.infer<typeof WsFeedbackKind>;
export const WsFeedbackAnonymity = z.enum(WS_FEEDBACK_ANONYMITY);
export type WsFeedbackAnonymity = z.infer<typeof WsFeedbackAnonymity>;
export const WsFeedbackReviewerState = z.enum(WS_FEEDBACK_REVIEWER_STATE);
export type WsFeedbackReviewerState = z.infer<typeof WsFeedbackReviewerState>;

/** Most reviewers on one request, and most rows in each list the overview returns. */
export const WS_FEEDBACK_MAX_REVIEWERS = 20;
export const WS_FEEDBACK_LIST_LIMIT = 200;
/** An anonymous request shows a relationship group's figures and comments to the subject only from this many submitted responses. */
export const WS_FEEDBACK_MIN_GROUP = 3;
/** The longest a decline reason, a note given without a request, and a title may be. */
export const WS_FEEDBACK_REASON_MAX = 500;
export const WS_FEEDBACK_NOTE_MAX = 4000;
export const WS_FEEDBACK_TITLE_MAX = 200;

/** What the signed-in person may read from a request's results: `full` (every response, by name), `summary` (the subject's, once released) or `none`. */
export const WsFeedbackView = z.enum(['full', 'summary', 'none']);
export type WsFeedbackView = z.infer<typeof WsFeedbackView>;

/**
 * What a request's drawer footer is made of, for the signed-in person: the same answers the request's own read gives (API-262: its kind and state,
 * `view`, `canClose`, `canRelease`, and the state of their own place on it as a reviewer), carried on every row that opens it, so the drawer draws
 * the footer it ends with (Close request, Release, Decline, View results, Answer) from its first frame, before the request itself is read.
 */
export const WsFeedbackFooter = z.strictObject({
  kind: WsFeedbackKind,
  state: WsFeedbackRequestState,
  view: WsFeedbackView,
  canClose: z.boolean(),
  canRelease: z.boolean(),
  /** Their own place on it as a reviewer; null when they were not asked to answer it. */
  mine: WsFeedbackReviewerState.nullable(),
});
export type WsFeedbackFooter = z.infer<typeof WsFeedbackFooter>;

/** One row of To give: a request someone asked the signed-in person to answer. */
export const WsFeedbackToGive = z.strictObject({
  requestId: Id,
  title: z.string(),
  subject: WsPerson,
  /** What the signed-in person is to the subject, as the request names it. */
  relationship: WsFeedbackRelationship,
  state: WsFeedbackReviewerState,
  requestState: WsFeedbackRequestState,
  dueOn: BusinessDate.nullable(),
  anonymity: WsFeedbackAnonymity,
  /** How many questions the request asks (as its detail lists them), so the answer drawer knows its footer's shape before it has read the request. */
  questionCount: z.int().min(0),
  /** What the request's drawer's footer is made of, when the row opens it (a request already answered or closed). */
  footer: WsFeedbackFooter,
});
export type WsFeedbackToGive = z.infer<typeof WsFeedbackToGive>;

/** One row of About me: a request about the signed-in person, or feedback someone gave them. No counts: see the summary. */
export const WsFeedbackAboutMe = z.strictObject({
  id: Id,
  kind: WsFeedbackKind,
  title: z.string(),
  state: WsFeedbackRequestState,
  dueOn: BusinessDate.nullable(),
  anonymity: WsFeedbackAnonymity,
  /** Who started the request, or who gave the feedback. */
  requestedBy: WsPerson,
  releasedAt: Instant.nullable(),
  footer: WsFeedbackFooter,
});
export type WsFeedbackAboutMe = z.infer<typeof WsFeedbackAboutMe>;

/** One row of Requested: a request about someone the signed-in person manages (every one, for an admin). */
export const WsFeedbackRequested = z.strictObject({
  id: Id,
  kind: WsFeedbackKind,
  title: z.string(),
  subject: WsPerson,
  requestedBy: WsPerson,
  state: WsFeedbackRequestState,
  dueOn: BusinessDate.nullable(),
  anonymity: WsFeedbackAnonymity,
  invited: z.int().min(0),
  submitted: z.int().min(0),
  declined: z.int().min(0),
  releasedAt: Instant.nullable(),
  footer: WsFeedbackFooter,
});
export type WsFeedbackRequested = z.infer<typeof WsFeedbackRequested>;

/** One row of Given: feedback the signed-in person gave without being asked. Its text is in the detail read. */
export const WsFeedbackGivenEntry = z.strictObject({
  id: Id,
  subject: WsPerson,
  sharedWithManager: z.boolean(),
  givenAt: Instant,
  footer: WsFeedbackFooter,
});
export type WsFeedbackGivenEntry = z.infer<typeof WsFeedbackGivenEntry>;

/** API-260: the feedback overview, all four lists in one read. Each is at most `WS_FEEDBACK_LIST_LIMIT` rows. */
export const WsFeedbackOverview = z.strictObject({
  toGive: z.array(WsFeedbackToGive).max(WS_FEEDBACK_LIST_LIMIT),
  aboutMe: z.array(WsFeedbackAboutMe).max(WS_FEEDBACK_LIST_LIMIT),
  /** Empty unless the signed-in person manages someone or is an admin. */
  requested: z.array(WsFeedbackRequested).max(WS_FEEDBACK_LIST_LIMIT),
  given: z.array(WsFeedbackGivenEntry).max(WS_FEEDBACK_LIST_LIMIT),
});
export type WsFeedbackOverview = z.infer<typeof WsFeedbackOverview>;

export const WsFeedbackReviewerInput = z.strictObject({ personId: Id, relationship: WsFeedbackRelationship });
export type WsFeedbackReviewerInput = z.infer<typeof WsFeedbackReviewerInput>;

/** API-261's body: a new request. The questions are the default set as it is now, copied; they are never sent. */
export const WsFeedbackCreate = z.strictObject({
  subjectId: Id,
  /** Optional: it defaults to "Feedback for <the subject's name>". */
  title: z.string().trim().min(1).max(WS_FEEDBACK_TITLE_MAX).optional(),
  reviewers: z.array(WsFeedbackReviewerInput).min(1).max(WS_FEEDBACK_MAX_REVIEWERS),
  dueOn: BusinessDate,
  anonymity: WsFeedbackAnonymity,
});
export type WsFeedbackCreate = z.infer<typeof WsFeedbackCreate>;

export const WsFeedbackIdAnswer = z.strictObject({ id: Id });
export type WsFeedbackIdAnswer = z.infer<typeof WsFeedbackIdAnswer>;

export const WsFeedbackParams = z.strictObject({ id: Id });

/** The signed-in person's own response on a request they were asked to answer. Withheld while an admin views as them. */
export const WsFeedbackMine = z.strictObject({
  relationship: WsFeedbackRelationship,
  state: WsFeedbackReviewerState,
  answers: z.array(WsAnswer),
  declineReason: z.string().nullable(),
  submittedAt: Instant.nullable(),
  /** True when the answers were held back because an admin is viewing as this person. */
  withheld: z.boolean(),
});
export type WsFeedbackMine = z.infer<typeof WsFeedbackMine>;

/** One reviewer as the subject's manager chain and admins see them. Never sent to the subject. */
export const WsFeedbackReviewerRow = z.strictObject({
  person: WsPerson,
  relationship: WsFeedbackRelationship,
  state: WsFeedbackReviewerState,
  submittedAt: Instant.nullable(),
  declineReason: z.string().nullable(),
});
export type WsFeedbackReviewerRow = z.infer<typeof WsFeedbackReviewerRow>;

/** API-262: a request, as far as the signed-in person may see it. */
export const WsFeedbackDetail = z.strictObject({
  id: Id,
  kind: WsFeedbackKind,
  title: z.string(),
  state: WsFeedbackRequestState,
  dueOn: BusinessDate.nullable(),
  anonymity: WsFeedbackAnonymity,
  releasedAt: Instant.nullable(),
  createdAt: Instant,
  subject: WsPerson,
  requestedBy: WsPerson,
  /** The questions as they were when the request was made (a given note's one question, for given feedback). */
  /** A request's own snapshot of its questions; it may hold none, if it was made without any. */
  questions: z.array(WsQuestion).max(20),
  /** Given feedback only: the author chose that the subject's manager sees it too. */
  sharedWithManager: z.boolean(),
  /** The signed-in person is the subject. */
  isSubject: z.boolean(),
  view: WsFeedbackView,
  canClose: z.boolean(),
  canRelease: z.boolean(),
  /** Only for `full` readers: how many were asked, have submitted and have declined. */
  progress: z.strictObject({ invited: z.int().min(0), submitted: z.int().min(0), declined: z.int().min(0) }).nullable(),
  /** Only for `full` readers. */
  reviewers: z.array(WsFeedbackReviewerRow).max(WS_FEEDBACK_MAX_REVIEWERS),
  /** Only for someone the request asked to answer. */
  mine: WsFeedbackMine.nullable(),
});
export type WsFeedbackDetail = z.infer<typeof WsFeedbackDetail>;

/** The average and the count of one rating question for one relationship group. `withheld` groups carry neither. */
export const WsFeedbackGroupFigure = z.strictObject({
  relationship: WsFeedbackRelationship,
  /** The average in thousandths (4250 is 4.25); null when withheld. */
  average: z.int().min(1000).max(5000).nullable(),
  count: z.int().min(0).nullable(),
  withheld: z.boolean(),
});
export type WsFeedbackGroupFigure = z.infer<typeof WsFeedbackGroupFigure>;

export const WsFeedbackRatingResult = z.strictObject({
  questionId: WsQuestion.shape.id,
  /** Across the groups shown, other than self; null when no group is shown or nobody rated it. */
  overall: z.strictObject({ average: z.int().min(1000).max(5000).nullable(), count: z.int().min(0) }),
  groups: z.array(WsFeedbackGroupFigure).max(5),
});
export type WsFeedbackRatingResult = z.infer<typeof WsFeedbackRatingResult>;

/** A comment of the summary: the group it came from, and its author only when the request is named. */
export const WsFeedbackComment = z.strictObject({
  questionId: WsQuestion.shape.id,
  relationship: WsFeedbackRelationship,
  text: z.string(),
  author: WsPerson.nullable(),
});
export type WsFeedbackComment = z.infer<typeof WsFeedbackComment>;

/** One response as `full` readers see it: by name, with its answers. */
export const WsFeedbackResponseRow = z.strictObject({
  reviewer: WsPerson,
  relationship: WsFeedbackRelationship,
  state: WsFeedbackReviewerState,
  submittedAt: Instant.nullable(),
  declineReason: z.string().nullable(),
  answers: z.array(WsAnswer),
  /** True when the answers were held back because an admin is viewing as this reviewer. */
  withheld: z.boolean(),
});
export type WsFeedbackResponseRow = z.infer<typeof WsFeedbackResponseRow>;

/** API-263: a request's results. `view` says whose they are; `responses` is for `full`, `comments` for `summary`. */
export const WsFeedbackResults = z.strictObject({
  requestId: Id,
  title: z.string(),
  kind: WsFeedbackKind,
  state: WsFeedbackRequestState,
  anonymity: WsFeedbackAnonymity,
  view: z.enum(['full', 'summary']),
  subject: WsPerson,
  /** A request's own snapshot of its questions; it may hold none, if it was made without any. */
  questions: z.array(WsQuestion).max(20),
  ratings: z.array(WsFeedbackRatingResult).max(20),
  /** Anonymous requests, summary only: groups with someone asked but fewer than the minimum submitted. */
  withheldGroups: z.array(WsFeedbackRelationship).max(5),
  comments: z.array(WsFeedbackComment).max(WS_FEEDBACK_MAX_REVIEWERS * 20),
  responses: z.array(WsFeedbackResponseRow).max(WS_FEEDBACK_MAX_REVIEWERS),
});
export type WsFeedbackResults = z.infer<typeof WsFeedbackResults>;

/** API-264's body: the signed-in reviewer's answers. Every required question needs one. */
export const WsFeedbackRespond = z.strictObject({ answers: z.array(WsAnswer).max(20) });
export type WsFeedbackRespond = z.infer<typeof WsFeedbackRespond>;

/** API-265's body. */
export const WsFeedbackDecline = z.strictObject({ reason: z.string().trim().min(1).max(WS_FEEDBACK_REASON_MAX) });
export type WsFeedbackDecline = z.infer<typeof WsFeedbackDecline>;

/** The state a write left the request, or the reviewer's response, in. */
export const WsFeedbackWritten = z.strictObject({ id: Id, state: z.enum(['open', 'closed', 'released', 'submitted', 'declined']) });
export type WsFeedbackWritten = z.infer<typeof WsFeedbackWritten>;

/** API-268's body: feedback nobody asked for. Always named. */
export const WsFeedbackGive = z.strictObject({
  subjectId: Id,
  note: z.string().trim().min(1).max(WS_FEEDBACK_NOTE_MAX),
  /** The subject's manager chain may read it too. */
  shareWithManager: z.boolean(),
});
export type WsFeedbackGive = z.infer<typeof WsFeedbackGive>;

/** API-269 and API-270: the default question set new requests copy. Admin only. */
export const WsFeedbackSettings = z.strictObject({ questions: WsQuestionSet });
export type WsFeedbackSettings = z.infer<typeof WsFeedbackSettings>;

export const WS_FEEDBACK_ENDPOINTS = {
  'API-260': { id: 'API-260', method: 'GET', path: '/api/v1/feedback/overview', response: WsFeedbackOverview },
  'API-261': { id: 'API-261', method: 'POST', path: '/api/v1/feedback/requests', body: WsFeedbackCreate, response: WsFeedbackIdAnswer },
  'API-262': { id: 'API-262', method: 'GET', path: '/api/v1/feedback/requests/:id', params: WsFeedbackParams, response: WsFeedbackDetail },
  'API-263': { id: 'API-263', method: 'GET', path: '/api/v1/feedback/requests/:id/results', params: WsFeedbackParams, response: WsFeedbackResults },
  'API-264': { id: 'API-264', method: 'POST', path: '/api/v1/feedback/requests/:id/respond', params: WsFeedbackParams, body: WsFeedbackRespond, response: WsFeedbackWritten },
  'API-265': { id: 'API-265', method: 'POST', path: '/api/v1/feedback/requests/:id/decline', params: WsFeedbackParams, body: WsFeedbackDecline, response: WsFeedbackWritten },
  'API-266': { id: 'API-266', method: 'POST', path: '/api/v1/feedback/requests/:id/close', params: WsFeedbackParams, response: WsFeedbackWritten },
  'API-267': { id: 'API-267', method: 'POST', path: '/api/v1/feedback/requests/:id/release', params: WsFeedbackParams, response: WsFeedbackWritten },
  'API-268': { id: 'API-268', method: 'POST', path: '/api/v1/feedback/given', body: WsFeedbackGive, response: WsFeedbackIdAnswer },
  'API-269': { id: 'API-269', method: 'GET', path: '/api/v1/feedback/settings', response: WsFeedbackSettings },
  'API-270': { id: 'API-270', method: 'POST', path: '/api/v1/feedback/settings', body: WsFeedbackSettings, response: WsFeedbackSettings },
} as const satisfies Record<string, WsEndpoint>;
