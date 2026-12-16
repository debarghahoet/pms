// What the feedback handlers share: the request row and who may do what with it, the question snapshot, answer
// checks, and the results arithmetic (the part that decides what a subject may learn, so it is pure and tested alone).
import {
  type WsAnswer,
  type WsFeedbackAnonymity,
  type WsFeedbackComment,
  type WsFeedbackFooter,
  type WsFeedbackKind,
  type WsFeedbackRatingResult,
  type WsFeedbackRelationship,
  type WsFeedbackResponseRow,
  type WsFeedbackReviewerState,
  type WsFeedbackView,
  type WsPerson,
  type WsQuestionSet,
  WS_FEEDBACK_MIN_GROUP,
  WsQuestionSet as QuestionSetSchema,
} from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { invalid, managedAmong, relationTo, type WsContext, type WsRelation, wsAll, wsFirst } from '../core/index.ts';

/** The order groups are shown in. */
export const RELATIONSHIPS: readonly WsFeedbackRelationship[] = ['self', 'manager', 'peer', 'report', 'other'];

/** Given feedback keeps "the manager may read it too" as a second question of its snapshot: list SQL can see it with no keys. */
export const SHARED_MARKER_ID = 'shared_with_manager';
export const GIVEN_NOTE_ID = 'note';

/** SQL: the request `r` is given feedback its author shared with the subject's manager. */
export const SHARED_SQL = `EXISTS (SELECT 1 FROM json_each(r.questions_json) q WHERE json_extract(q.value, '$.id') = '${SHARED_MARKER_ID}')`;

export interface RequestRow {
  readonly id: string;
  readonly subject_person_id: string;
  readonly requested_by_person_id: string;
  readonly kind: WsFeedbackKind;
  readonly title: string;
  readonly questions_json: string;
  readonly due_on: string | null;
  readonly anonymity: WsFeedbackAnonymity;
  readonly state: 'open' | 'closed' | 'released';
  readonly released_at: string | null;
  readonly created_at: string;
  readonly my_id: string | null;
  readonly my_relationship: WsFeedbackRelationship | null;
  readonly my_state: WsFeedbackReviewerState | null;
  readonly my_decline: string | null;
  readonly my_answers_ct: string | null;
  readonly my_submitted_at: string | null;
  readonly invited_count: number;
  readonly submitted_count: number;
  readonly declined_count: number;
  readonly shared: number;
}

const COUNT = (state: string): string => `(SELECT COUNT(*) FROM ws_feedback_reviewer v WHERE v.request_id = r.id${state === '' ? '' : ` AND v.state = '${state}'`})`;

/** A request by id, with the signed-in person's own reviewer row when they have one: one query. */
export async function loadRequest(ctx: WsContext, id: string): Promise<RequestRow | null> {
  return wsFirst<RequestRow>(
    ctx,
    `SELECT r.id, r.subject_person_id, r.requested_by_person_id, r.kind, r.title, r.questions_json, r.due_on, r.anonymity, r.state, r.released_at, r.created_at,
            rv.id AS my_id, rv.relationship AS my_relationship, rv.state AS my_state, rv.decline_reason AS my_decline,
            rv.answers_ct AS my_answers_ct, rv.submitted_at AS my_submitted_at,
            ${COUNT('')} AS invited_count, ${COUNT('submitted')} AS submitted_count, ${COUNT('declined')} AS declined_count, ${SHARED_SQL} AS shared
       FROM ws_feedback_request r LEFT JOIN ws_feedback_reviewer rv ON rv.request_id = r.id AND rv.reviewer_person_id = :me
      WHERE r.id = :id`,
    { id, me: ctx.actor.personId },
  );
}

/** The requests with these ids, each with the signed-in person's own reviewer row (as `loadRequest`), in one query. */
export async function loadRequests(ctx: WsContext, ids: readonly string[]): Promise<readonly RequestRow[]> {
  if (ids.length === 0) return [];
  return wsAll<RequestRow>(
    ctx,
    `SELECT r.id, r.subject_person_id, r.requested_by_person_id, r.kind, r.title, r.questions_json, r.due_on, r.anonymity, r.state, r.released_at, r.created_at,
            rv.id AS my_id, rv.relationship AS my_relationship, rv.state AS my_state, rv.decline_reason AS my_decline,
            rv.answers_ct AS my_answers_ct, rv.submitted_at AS my_submitted_at,
            ${COUNT('')} AS invited_count, ${COUNT('submitted')} AS submitted_count, ${COUNT('declined')} AS declined_count,
            -- only given feedback keeps the marker: a list must not fail on one request whose stored questions cannot be read (its own read says so)
            CASE WHEN r.kind = 'given' THEN ${SHARED_SQL} ELSE 0 END AS shared
       FROM ws_feedback_request r LEFT JOIN ws_feedback_reviewer rv ON rv.request_id = r.id AND rv.reviewer_person_id = :me
      WHERE r.id IN (SELECT value FROM json_each(:ids))`,
    { ids: JSON.stringify(ids), me: ctx.actor.personId },
  );
}

/** What the signed-in person is to one request. */
export interface Access {
  readonly isSubject: boolean;
  readonly isReviewer: boolean;
  /** May read every response, by name. */
  readonly full: boolean;
  readonly view: WsFeedbackView;
  /** May close and release. */
  readonly canManage: boolean;
  /** Has any basis to know the request exists. */
  readonly known: boolean;
}

/**
 * Who the signed-in person is to a request. The subject is checked first: a subject who is also an admin or a manager
 * still gets only the released summary. Given feedback is read by its subject, its author and, when the author shared it,
 * the subject's manager chain; an admin has no more right to it than anyone else.
 */
export async function accessTo(ctx: WsContext, row: RequestRow): Promise<Access> {
  return accessOf(ctx, row, await relationTo(ctx, row.subject_person_id));
}

/** `accessTo` once the signed-in person's relation to the subject is known: the one rule, for one request and for a list of them. */
export function accessOf(ctx: WsContext, row: RequestRow, rel: Pick<WsRelation, 'self' | 'manager' | 'admin'>): Access {
  const given = row.kind === 'given';
  // An admin who is the subject of a request may view as someone who can read every response about them (their manager,
  // another admin) or as one of its reviewers. The viewing must not become a way to unmask an anonymous request: it
  // reads as the subject does, and the viewed person's own place on the request (asked, answered, declined) is not shown.
  const subjectViewing = ctx.viewAs !== undefined && ctx.viewAs.adminPersonId === row.subject_person_id;
  const isReviewer = row.my_id !== null && !subjectViewing;
  const asSubject = rel.self || subjectViewing;
  const full = !asSubject && (given ? rel.manager && row.shared === 1 : rel.manager || rel.admin);
  const view: WsFeedbackView = asSubject ? (row.state === 'released' ? 'summary' : 'none') : full ? 'full' : 'none';
  return {
    isSubject: asSubject,
    isReviewer,
    full,
    view,
    canManage: !given && !subjectViewing && (rel.manager || rel.admin),
    known: asSubject || isReviewer || full,
  };
}

/** What a request's drawer footer is made of, from the request and what the signed-in person is to it: the same facts the request's own read (API-262) gives. */
export function footerOf(row: RequestRow, access: Access): WsFeedbackFooter {
  return {
    kind: row.kind,
    state: row.state,
    view: access.view,
    canClose: access.canManage && row.state === 'open',
    canRelease: access.canManage && row.state !== 'released' && row.submitted_count > 0,
    mine: access.isReviewer && row.my_id !== null && row.my_relationship !== null ? row.my_state : null,
  };
}

/** `footerOf` for each of these requests, by id: what the signed-in person is to each is read once for the whole list, never a query a row. */
export async function footersFor(ctx: WsContext, ids: readonly string[]): Promise<ReadonlyMap<string, WsFeedbackFooter>> {
  const rows = await loadRequests(ctx, [...new Set(ids)]);
  const managed = await managedAmong(ctx, rows.map((row) => row.subject_person_id));
  return new Map(
    rows.map((row) => [row.id, footerOf(row, accessOf(ctx, row, { self: row.subject_person_id === ctx.actor.personId, manager: managed.has(row.subject_person_id), admin: ctx.actor.isAdmin }))]),
  );
}

/** A request's questions as its reader sees them: the stored snapshot, without the given-feedback marker. */
export function questionsOf(row: Pick<RequestRow, 'questions_json'>): WsQuestionSet {
  let raw: unknown;
  try {
    raw = JSON.parse(row.questions_json);
  } catch {
    throw new AppError('INTERNAL', { reason: 'feedback_questions_unreadable' });
  }
  // a request made with no questions (an old or imported one) reads as an empty set, not as a fault: its page shows no questions
  if (Array.isArray(raw) && raw.length === 0) return [];
  const parsed = QuestionSetSchema.safeParse(raw);
  if (!parsed.success) throw new AppError('INTERNAL', { reason: 'feedback_questions_invalid' });
  return parsed.data.filter((question) => question.id !== SHARED_MARKER_ID);
}

/**
 * Checks answers against the request's questions and returns them in the questions' order: each question answered at
 * most once, a rating question by a rating and a text question by text, every required question answered.
 */
export function checkAnswers(questions: WsQuestionSet, answers: readonly WsAnswer[]): WsAnswer[] {
  const known = new Map(questions.map((question) => [question.id, question]));
  const seen = new Set<string>();
  const bad: string[] = [];
  for (const answer of answers) {
    const question = known.get(answer.questionId);
    if (question === undefined || seen.has(answer.questionId)) {
      bad.push('answers');
      continue;
    }
    seen.add(answer.questionId);
    if (question.kind === 'rating' ? answer.text !== null : answer.rating !== null) bad.push(`answers.${answer.questionId}`);
  }
  const ordered: WsAnswer[] = [];
  for (const question of questions) {
    const given = answers.find((answer) => answer.questionId === question.id);
    const text = given?.text?.trim() ?? '';
    const filled = given !== undefined && (question.kind === 'rating' ? given.rating !== null : text !== '');
    if (question.required && !filled) bad.push(`answers.${question.id}`);
    if (given !== undefined && filled) ordered.push({ questionId: question.id, rating: question.kind === 'rating' ? given.rating : null, text: question.kind === 'text' ? text : null });
  }
  if (bad.length > 0) throw invalid([...new Set(bad)], 'feedback_answers_invalid');
  return ordered;
}

/** One reviewer of a request, with their answers opened (null for anyone who has not submitted). */
export interface ReviewerData {
  readonly person: WsPerson;
  readonly relationship: WsFeedbackRelationship;
  readonly state: WsFeedbackReviewerState;
  readonly submittedAt: string | null;
  readonly declineReason: string | null;
  readonly answers: readonly WsAnswer[] | null;
}

export interface ResultsInput {
  readonly questions: WsQuestionSet;
  readonly reviewers: readonly ReviewerData[];
  readonly anonymity: WsFeedbackAnonymity;
  readonly view: 'full' | 'summary';
  /** A person whose own answers are held back (an admin is viewing as them). */
  readonly holdBackAnswersOf?: string | null;
}

export interface ResultsBody {
  readonly ratings: WsFeedbackRatingResult[];
  readonly withheldGroups: WsFeedbackRelationship[];
  readonly comments: WsFeedbackComment[];
  readonly responses: WsFeedbackResponseRow[];
}

const average = (sum: number, count: number): number | null => (count === 0 ? null : Math.round((sum * 1000) / count));

/**
 * The figures and words a reader may see. `full` readers (the subject's manager chain, admins) get every figure and every
 * response by name. A `summary` reader, the subject, gets figures per relationship group and comments with no names
 * (names only when the request is named). On an anonymous request a group other than the subject's own shows nothing
 * until it has `WS_FEEDBACK_MIN_GROUP` submitted responses, including groups with none, so a withheld group never tells
 * whether anyone in it answered; and the overall figure is made of the groups shown only, so it cannot be subtracted from.
 * Only submitted responses count.
 */
export function buildResults(input: ResultsInput): ResultsBody {
  const { questions, reviewers, anonymity, view } = input;
  const held = (reviewer: ReviewerData): boolean => input.holdBackAnswersOf !== undefined && input.holdBackAnswersOf === reviewer.person.id;
  // what a held-back person wrote is in no figure and no comment either: a group of one would give it away
  const submitted = reviewers.filter((reviewer) => reviewer.state === 'submitted' && reviewer.answers !== null && !held(reviewer));
  const hides = view === 'summary' && anonymity === 'anonymous';
  const invitedIn = (group: WsFeedbackRelationship): number => reviewers.filter((reviewer) => reviewer.relationship === group).length;
  const submittedIn = (group: WsFeedbackRelationship): number => submitted.filter((reviewer) => reviewer.relationship === group).length;
  const shown = (group: WsFeedbackRelationship): boolean => !hides || group === 'self' || submittedIn(group) >= WS_FEEDBACK_MIN_GROUP;
  const groups = RELATIONSHIPS.filter((group) => invitedIn(group) > 0);
  const withheldGroups = groups.filter((group) => !shown(group));

  const ratings: WsFeedbackRatingResult[] = questions
    .filter((question) => question.kind === 'rating')
    .map((question) => {
      const given = (group: WsFeedbackRelationship): number[] =>
        submitted
          .filter((reviewer) => reviewer.relationship === group)
          .flatMap((reviewer) => reviewer.answers?.find((answer) => answer.questionId === question.id)?.rating ?? []);
      let sum = 0;
      let count = 0;
      const figures = groups.map((group) => {
        if (!shown(group)) return { relationship: group, average: null, count: null, withheld: true };
        const values = given(group);
        if (group !== 'self') {
          sum += values.reduce((total, value) => total + value, 0);
          count += values.length;
        }
        return { relationship: group, average: average(values.reduce((total, value) => total + value, 0), values.length), count: values.length, withheld: false };
      });
      return { questionId: question.id, overall: { average: average(sum, count), count }, groups: figures };
    });

  const comments: WsFeedbackComment[] = [];
  if (view === 'summary') {
    for (const question of questions.filter((q) => q.kind === 'text')) {
      for (const group of RELATIONSHIPS.filter(shown)) {
        const texts = submitted
          .filter((reviewer) => reviewer.relationship === group)
          .flatMap((reviewer) => {
            const text = reviewer.answers?.find((answer) => answer.questionId === question.id)?.text ?? null;
            return text === null || text.trim() === '' ? [] : [{ text, person: reviewer.person }];
          })
          // by text, never by reviewer or submission order, so the order says nothing about who wrote what
          .sort((a, b) => a.text.localeCompare(b.text));
        for (const { text, person } of texts) comments.push({ questionId: question.id, relationship: group, text, author: anonymity === 'named' ? person : null });
      }
    }
  }

  const responses: WsFeedbackResponseRow[] =
    view === 'full'
      ? reviewers.map((reviewer) => {
          const hidden = held(reviewer);
          return {
            reviewer: reviewer.person,
            relationship: reviewer.relationship,
            state: reviewer.state,
            submittedAt: reviewer.submittedAt,
            declineReason: hidden ? null : reviewer.declineReason,
            answers: hidden ? [] : [...(reviewer.answers ?? [])],
            withheld: hidden && reviewer.state === 'submitted',
          };
        })
      : [];

  return { ratings, withheldGroups, comments, responses };
}

/**
 * How many questions a request asks, as its detail lists them. A set that cannot be read counts as none here: the detail refuses it
 * (INTERNAL), and one such request must not fail the whole list.
 */
export function questionCountOf(row: Pick<RequestRow, 'questions_json'>): number {
  try {
    return questionsOf(row).length;
  } catch {
    return 0;
  }
}
