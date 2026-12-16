// 360 feedback (API-260 to API-270; paths under /api/v1/feedback). A request is about one person, the subject:
// - the subject, anyone up their manager chain and an admin may start one, and the last two close and release it;
// - a reviewer sees it under To give and reads and writes only their own response, until the request is closed;
// - the manager chain and admins read every response by name; the subject reads only the released summary, which
//   withholds small groups when the request is anonymous (model.ts, buildResults).
// Answers are sealed JSON on the reviewer's row. Nobody learns a request exists without a basis: NOT_FOUND, the same
// as for an id that does not exist; FORBIDDEN is for someone who may see it but not do this.
import {
  type WsFeedbackAboutMe,
  type WsFeedbackFooter,
  type WsFeedbackGivenEntry,
  type WsFeedbackRelationship,
  type WsFeedbackRequested,
  type WsFeedbackToGive,
  type WsPerson,
  type WsQuestionSet,
  WsAnswer,
  WS_FEEDBACK_ENDPOINTS,
  WS_FEEDBACK_LIST_LIMIT,
} from '@pms/contracts/api';
import { uuid } from '@pms/platform/ids';
import { addDays } from '@pms/platform/time';
import { z } from 'zod';
import {
  activePerson,
  activity,
  audit,
  CHANGED,
  conflict,
  endpoint,
  forbidden,
  invalid,
  isManagerOf,
  isViewOnly,
  notFound,
  open,
  peopleByIds,
  prepare,
  questionSet,
  REPORTS_OF_ME_SQL,
  relationTo,
  seal,
  settingStmt,
  wsAll,
  wsFirst,
  wsRead,
  type WsRoute,
  wsWrite,
} from '../core/index.ts';
import {
  accessTo,
  buildResults,
  checkAnswers,
  GIVEN_NOTE_ID,
  loadRequest,
  footersFor,
  questionCountOf,
  questionsOf,
  type ReviewerData,
  SHARED_MARKER_ID,
  SHARED_SQL,
} from './model.ts';

const ANSWERS = z.array(WsAnswer);
const OPEN_YEAR_DAYS = 366;

/** Where a reviewer's sealed answers live: bound to their row, so a copy to any other row fails to open. */
const answersAt = (reviewerId: string) => ({ table: 'ws_feedback_reviewer', column: 'answers_ct', rowId: reviewerId }) as const;

const COUNTS = `(SELECT COUNT(*) FROM ws_feedback_reviewer v WHERE v.request_id = r.id) AS invited,
  (SELECT COUNT(*) FROM ws_feedback_reviewer v WHERE v.request_id = r.id AND v.state = 'submitted') AS submitted,
  (SELECT COUNT(*) FROM ws_feedback_reviewer v WHERE v.request_id = r.id AND v.state = 'declined') AS declined`;

interface ToGiveRow {
  request_id: string;
  title: string;
  subject_person_id: string;
  relationship: WsFeedbackRelationship;
  state: WsFeedbackToGive['state'];
  request_state: WsFeedbackToGive['requestState'];
  due_on: string | null;
  anonymity: WsFeedbackToGive['anonymity'];
  questions_json: string;
}
interface AboutRow {
  id: string;
  kind: WsFeedbackAboutMe['kind'];
  title: string;
  state: WsFeedbackAboutMe['state'];
  due_on: string | null;
  anonymity: WsFeedbackAboutMe['anonymity'];
  requested_by_person_id: string;
  released_at: string | null;
}
interface RequestedRow extends AboutRow {
  subject_person_id: string;
  invited: number;
  submitted: number;
  declined: number;
}
interface GivenRow {
  id: string;
  subject_person_id: string;
  released_at: string;
  shared: number;
}

const person = (people: ReadonlyMap<string, WsPerson>, id: string): WsPerson => {
  const found = people.get(id);
  if (found === undefined) throw new Error('feedback: a person on a request is missing');
  return found;
};

/** The error for a request the signed-in person may not act on: they may see it (FORBIDDEN) or have no basis to (NOT_FOUND). */
const refusal = (known: boolean, reason: string) => (known ? forbidden(reason) : notFound('feedback_unknown'));

export const feedbackEndpoints: readonly WsRoute[] = [
  // API-260: the four lists.
  endpoint(WS_FEEDBACK_ENDPOINTS['API-260'], async (ctx) => {
    const base = { me: ctx.actor.personId, limit: WS_FEEDBACK_LIST_LIMIT };
    // an admin viewing as someone never sees a request about themselves through that person's lists: who was asked to
    // answer it, and who answered or declined, is what an anonymous request keeps from its subject
    const viewer = ctx.viewAs?.adminPersonId ?? '';
    const statements = [
      prepare(
        ctx.db,
        `SELECT r.id AS request_id, r.title, r.subject_person_id, rv.relationship, rv.state, r.state AS request_state, r.due_on, r.anonymity, r.questions_json
           FROM ws_feedback_reviewer rv JOIN ws_feedback_request r ON r.id = rv.request_id
          WHERE rv.reviewer_person_id = :me AND r.kind = 'request' AND r.subject_person_id <> :viewer
          ORDER BY (rv.state = 'pending' AND r.state = 'open') DESC, r.due_on IS NULL, r.due_on, r.created_at DESC, r.id LIMIT :limit`,
        { ...base, viewer },
      ),
      prepare(
        ctx.db,
        `SELECT r.id, r.kind, r.title, r.state, r.due_on, r.anonymity, r.requested_by_person_id, r.released_at
           FROM ws_feedback_request r WHERE r.subject_person_id = :me ORDER BY r.created_at DESC, r.id LIMIT :limit`,
        base,
      ),
      // requests about the people below me (every one, for an admin); given feedback only when its author shared it with
      // the manager chain, which an admin outside the chain is not: they could not open it, so the list does not name it
      prepare(
        ctx.db,
        `SELECT r.id, r.kind, r.title, r.state, r.due_on, r.anonymity, r.requested_by_person_id, r.subject_person_id, r.released_at, ${COUNTS}
           FROM ws_feedback_request r
          WHERE r.subject_person_id <> :me AND r.subject_person_id <> :viewer
            AND ((r.kind = 'request' AND (:admin = 1 OR r.subject_person_id IN ${REPORTS_OF_ME_SQL}))
              OR (r.kind = 'given' AND ${SHARED_SQL} AND r.subject_person_id IN ${REPORTS_OF_ME_SQL}))
          ORDER BY (r.state = 'open') DESC, r.due_on IS NULL, r.due_on, r.created_at DESC, r.id LIMIT :limit`,
        { ...base, admin: ctx.actor.isAdmin ? 1 : 0, today: ctx.today, viewer },
      ),
      // what a person wrote about others is private from an admin looking in as them
      ...(isViewOnly(ctx)
        ? []
        : [
            // every feedback the person has submitted: what they gave unasked, and what they answered on a request about someone else
            // (a self assessment is not feedback given); an answer is shared once the request is released, when its summary is read
            prepare(
              ctx.db,
              `SELECT id, subject_person_id, released_at, shared FROM (
                 SELECT r.id, r.subject_person_id, r.released_at, ${SHARED_SQL} AS shared, r.created_at
                   FROM ws_feedback_request r WHERE r.kind = 'given' AND r.requested_by_person_id = :me
                 UNION ALL
                 SELECT r.id, r.subject_person_id, rv.submitted_at, r.state = 'released', r.created_at
                   FROM ws_feedback_reviewer rv JOIN ws_feedback_request r ON r.id = rv.request_id
                  WHERE r.kind = 'request' AND rv.reviewer_person_id = :me AND rv.state = 'submitted' AND rv.relationship <> 'self' AND r.subject_person_id <> :me)
               ORDER BY released_at DESC, id LIMIT :limit`,
              base,
            ),
          ]),
    ];
    const [toGive = [], about = [], requested = [], given = []] = await wsRead(ctx, statements);
    const toGiveRows = toGive as unknown as ToGiveRow[];
    const aboutRows = about as unknown as AboutRow[];
    const requestedRows = requested as unknown as RequestedRow[];
    const givenRows = given as unknown as GivenRow[];
    const people = await peopleByIds(ctx, [
      ...toGiveRows.map((row) => row.subject_person_id),
      ...aboutRows.map((row) => row.requested_by_person_id),
      ...requestedRows.flatMap((row) => [row.subject_person_id, row.requested_by_person_id]),
      ...givenRows.map((row) => row.subject_person_id),
    ]);
    // what each request's drawer footer is made of, for this person: the answers the request's own read gives, read once for every row
    const footers = await footersFor(ctx, [...toGiveRows.map((row) => row.request_id), ...aboutRows.map((row) => row.id), ...requestedRows.map((row) => row.id), ...givenRows.map((row) => row.id)]);
    // a request that vanished between the reads has no footer to hold: nothing is offered on it
    const footer = (id: string, kind: WsFeedbackFooter['kind'], state: WsFeedbackFooter['state']): WsFeedbackFooter =>
      footers.get(id) ?? { kind, state, view: 'none', canClose: false, canRelease: false, mine: null };
    return {
      toGive: toGiveRows.map((row) => ({
        requestId: row.request_id,
        title: row.title,
        subject: person(people, row.subject_person_id),
        relationship: row.relationship,
        state: row.state,
        requestState: row.request_state,
        dueOn: row.due_on,
        anonymity: row.anonymity,
        questionCount: questionCountOf(row),
        footer: footer(row.request_id, 'request', row.request_state),
      })),
      aboutMe: aboutRows.map((row) => ({
        id: row.id,
        kind: row.kind,
        title: row.title,
        state: row.state,
        dueOn: row.due_on,
        anonymity: row.anonymity,
        requestedBy: person(people, row.requested_by_person_id),
        releasedAt: row.released_at,
        footer: footer(row.id, row.kind, row.state),
      })),
      requested: requestedRows.map(
        (row): WsFeedbackRequested => ({
          id: row.id,
          kind: row.kind,
          title: row.title,
          subject: person(people, row.subject_person_id),
          requestedBy: person(people, row.requested_by_person_id),
          state: row.state,
          dueOn: row.due_on,
          anonymity: row.anonymity,
          invited: row.invited,
          submitted: row.submitted,
          declined: row.declined,
          releasedAt: row.released_at,
          footer: footer(row.id, row.kind, row.state),
        }),
      ),
      given: givenRows.map(
        (row): WsFeedbackGivenEntry => ({
          id: row.id,
          subject: person(people, row.subject_person_id),
          sharedWithManager: row.shared === 1,
          givenAt: row.released_at,
          footer: footer(row.id, 'given', 'released'),
        }),
      ),
    };
  }),

  // API-261: start a request. The subject, their manager chain or an admin; the questions are the default set now.
  endpoint(WS_FEEDBACK_ENDPOINTS['API-261'], async (ctx, { body }) => {
    const subject = await wsFirst<{ display_name: string }>(ctx, `SELECT p.display_name FROM person p WHERE p.id = :id AND ${activePerson('p')}`, { id: body.subjectId });
    if (subject === null) throw notFound('feedback_subject_unknown');
    const rel = await relationTo(ctx, body.subjectId);
    if (!rel.any) throw forbidden('feedback_request_not_allowed');

    const ids = body.reviewers.map((reviewer) => reviewer.personId);
    const bad: string[] = [];
    if (new Set(ids).size !== ids.length) bad.push('reviewers');
    // the self relationship is the subject's own answer: nobody else may hold it, and the subject holds no other
    if (body.reviewers.some((reviewer) => (reviewer.relationship === 'self') !== (reviewer.personId === body.subjectId))) bad.push('reviewers');
    if (body.dueOn < ctx.today || body.dueOn > addDays(ctx.today, OPEN_YEAR_DAYS)) bad.push('dueOn');
    if (bad.length > 0) throw invalid([...new Set(bad)], 'feedback_request_invalid');
    const active = await wsAll<{ id: string }>(ctx, `SELECT p.id FROM person p WHERE p.id IN (SELECT value FROM json_each(:ids)) AND ${activePerson('p')}`, { ids: JSON.stringify(ids) });
    if (active.length !== ids.length) throw invalid(['reviewers'], 'feedback_reviewer_not_active');

    const questions = await questionSet(ctx, 'feedback_questions');
    const id = uuid();
    const title = body.title ?? `Feedback for ${subject.display_name}`.slice(0, 200);
    const stamps = { at: ctx.now };
    await wsWrite(
      ctx,
      [
        prepare(
          ctx.db,
          `INSERT INTO ws_feedback_request (id, subject_person_id, requested_by_person_id, kind, title, questions_json, due_on, anonymity, state, created_at, updated_at)
           VALUES (:id, :subject, :by, 'request', :title, :questions, :due, :anonymity, 'open', :at, :at)`,
          { id, subject: body.subjectId, by: ctx.actor.personId, title, questions: JSON.stringify(questions), due: body.dueOn, anonymity: body.anonymity, ...stamps },
        ),
        ...body.reviewers.map((reviewer) =>
          prepare(
            ctx.db,
            `INSERT INTO ws_feedback_reviewer (id, request_id, reviewer_person_id, relationship, state, created_at, updated_at)
             VALUES (:id, :request, :reviewer, :relationship, 'pending', :at, :at)`,
            { id: uuid(), request: id, reviewer: reviewer.personId, relationship: reviewer.relationship, ...stamps },
          ),
        ),
        activity(ctx, { entityKind: 'feedback_request', entityId: id, action: 'created', summary: `Started a feedback request for ${body.reviewers.length} ${body.reviewers.length === 1 ? 'person' : 'people'}` }),
      ],
      {
        audit: audit(ctx, {
          action: 'feedback.write',
          resource: 'ws_feedback_request',
          ids: [id],
          subjectPersonId: body.subjectId,
          basis: rel.self ? 'self' : rel.manager ? 'manager' : 'admin',
          fields: ['subject', 'reviewers', 'dueOn', 'anonymity'],
        }),
      },
    );
    return { id };
  }),

  // API-262: one request. Its subject, their manager chain, an admin, and the reviewers asked: each sees what is theirs.
  endpoint(
    WS_FEEDBACK_ENDPOINTS['API-262'],
    async (ctx, { params }) => {
      const row = await loadRequest(ctx, params.id);
      if (row === null) throw notFound('feedback_unknown');
      const access = await accessTo(ctx, row);
      if (!access.known) throw notFound('feedback_unknown');

      const [reviewerRows = []] = access.full
        ? await wsRead(ctx, [
            prepare(ctx.db, `SELECT reviewer_person_id, relationship, state, submitted_at, decline_reason FROM ws_feedback_reviewer WHERE request_id = :id ORDER BY created_at, id LIMIT 20`, { id: row.id }),
          ])
        : [];
      const reviewers = reviewerRows as unknown as { reviewer_person_id: string; relationship: WsFeedbackRelationship; state: ReviewerData['state']; submitted_at: string | null; decline_reason: string | null }[];
      const people = await peopleByIds(ctx, [row.subject_person_id, row.requested_by_person_id, ...reviewers.map((reviewer) => reviewer.reviewer_person_id)]);

      let mine = null;
      if (access.isReviewer && row.my_id !== null && row.my_relationship !== null && row.my_state !== null) {
        const hold = isViewOnly(ctx);
        const answers = hold || row.my_answers_ct === null ? [] : ANSWERS.parse(JSON.parse(await open(ctx, row.my_answers_ct, answersAt(row.my_id))));
        mine = {
          relationship: row.my_relationship,
          state: row.my_state,
          answers,
          declineReason: hold ? null : row.my_decline,
          submittedAt: row.my_submitted_at,
          withheld: hold,
        };
      }
      const open_ = row.state === 'open';
      return {
        id: row.id,
        kind: row.kind,
        title: row.title,
        state: row.state,
        dueOn: row.due_on,
        anonymity: row.anonymity,
        releasedAt: row.released_at,
        createdAt: row.created_at,
        subject: person(people, row.subject_person_id),
        requestedBy: person(people, row.requested_by_person_id),
        questions: questionsOf(row),
        sharedWithManager: row.shared === 1,
        isSubject: access.isSubject,
        view: access.view,
        canClose: access.canManage && open_,
        canRelease: access.canManage && row.state !== 'released' && row.submitted_count > 0,
        progress: access.full ? { invited: row.invited_count, submitted: row.submitted_count, declined: row.declined_count } : null,
        reviewers: reviewers.map((reviewer) => ({
          person: person(people, reviewer.reviewer_person_id),
          relationship: reviewer.relationship,
          state: reviewer.state,
          submittedAt: reviewer.submitted_at,
          // what a viewed person wrote about others is held back, a decline's reason with it
          declineReason: isViewOnly(ctx) && reviewer.reviewer_person_id === ctx.actor.personId ? null : reviewer.decline_reason,
        })),
        mine,
      };
    },
    { content: true },
  ),

  // API-263: results. Full for the manager chain and admins; the subject's summary only after release.
  endpoint(
    WS_FEEDBACK_ENDPOINTS['API-263'],
    async (ctx, { params }) => {
      const row = await loadRequest(ctx, params.id);
      if (row === null) throw notFound('feedback_unknown');
      const access = await accessTo(ctx, row);
      if (!access.known) throw notFound('feedback_unknown');
      if (access.view === 'none') throw forbidden('feedback_results_not_available');
      const view = access.view;

      const [reviewerRows = []] = await wsRead(ctx, [
        prepare(ctx.db, `SELECT id, reviewer_person_id, relationship, state, submitted_at, decline_reason, answers_ct FROM ws_feedback_reviewer WHERE request_id = :id ORDER BY created_at, id LIMIT 20`, { id: row.id }),
      ]);
      const stored = reviewerRows as unknown as {
        id: string;
        reviewer_person_id: string;
        relationship: WsFeedbackRelationship;
        state: ReviewerData['state'];
        submitted_at: string | null;
        decline_reason: string | null;
        answers_ct: string | null;
      }[];
      const people = await peopleByIds(ctx, [row.subject_person_id, ...stored.map((reviewer) => reviewer.reviewer_person_id)]);
      const reviewers: ReviewerData[] = [];
      for (const reviewer of stored) {
        const answers =
          reviewer.state === 'submitted' && reviewer.answers_ct !== null ? ANSWERS.parse(JSON.parse(await open(ctx, reviewer.answers_ct, answersAt(reviewer.id)))) : null;
        reviewers.push({
          person: person(people, reviewer.reviewer_person_id),
          relationship: reviewer.relationship,
          state: reviewer.state,
          submittedAt: reviewer.submitted_at,
          // a decline's reason is the reviewer's own words: never to the subject
          declineReason: view === 'full' ? reviewer.decline_reason : null, // never to the subject; held back with the rest by buildResults
          answers,
        });
      }
      const questions = questionsOf(row);
      // The viewed person's own answers are held back from a full reader's view only. A summary is the subject's, and is
      // the same whoever is viewed: an admin who is the subject, viewing as one reviewer, must not get the summary less
      // that reviewer, which set against their own would be exactly what that reviewer wrote.
      const holdBackAnswersOf = view === 'full' && isViewOnly(ctx) ? ctx.actor.personId : null;
      const results = buildResults({ questions, reviewers, anonymity: row.anonymity, view, holdBackAnswersOf });
      return {
        requestId: row.id,
        title: row.title,
        kind: row.kind,
        state: row.state,
        anonymity: row.anonymity,
        view,
        subject: person(people, row.subject_person_id),
        questions,
        ...results,
      };
    },
    { content: true },
  ),

  // API-264: a reviewer's answers, new or changed, until the request is closed.
  endpoint(
    WS_FEEDBACK_ENDPOINTS['API-264'],
    async (ctx, { params, body }) => {
      const row = await loadRequest(ctx, params.id);
      if (row === null) throw notFound('feedback_unknown');
      if (row.my_id === null) throw refusal((await accessTo(ctx, row)).known, 'feedback_not_a_reviewer');
      if (row.state !== 'open') throw conflict('feedback_not_open');
      const answers = checkAnswers(questionsOf(row), body.answers);
      const ct = await seal(ctx, JSON.stringify(answers), answersAt(row.my_id));
      await wsWrite(
        ctx,
        [
          prepare(
            ctx.db,
            `UPDATE ws_feedback_reviewer SET state = 'submitted', answers_ct = :ct, decline_reason = NULL, submitted_at = :at, updated_at = :at
              WHERE id = :id AND EXISTS (SELECT 1 FROM ws_feedback_request r WHERE r.id = :request AND r.state = 'open')`,
            { ct, at: ctx.now, id: row.my_id, request: row.id },
          ),
        ],
        { audit: audit(ctx, { action: 'feedback.write', resource: 'ws_feedback_reviewer', ids: [row.my_id], subjectPersonId: row.subject_person_id, fields: ['answers'] }, CHANGED) },
      );
      return { id: row.id, state: 'submitted' as const };
    },
    { content: true },
  ),

  // API-265: a reviewer declines, with a reason, until the request is closed. Answers already submitted stay theirs to edit.
  endpoint(WS_FEEDBACK_ENDPOINTS['API-265'], async (ctx, { params, body }) => {
    const row = await loadRequest(ctx, params.id);
    if (row === null) throw notFound('feedback_unknown');
    if (row.my_id === null) throw refusal((await accessTo(ctx, row)).known, 'feedback_not_a_reviewer');
    if (row.state !== 'open') throw conflict('feedback_not_open');
    if (row.my_state === 'submitted') throw conflict('feedback_already_submitted');
    await wsWrite(
      ctx,
      [
        prepare(
          ctx.db,
          `UPDATE ws_feedback_reviewer SET state = 'declined', decline_reason = :reason, updated_at = :at
            WHERE id = :id AND state <> 'submitted' AND EXISTS (SELECT 1 FROM ws_feedback_request r WHERE r.id = :request AND r.state = 'open')`,
          { reason: body.reason, at: ctx.now, id: row.my_id, request: row.id },
        ),
      ],
      { audit: audit(ctx, { action: 'feedback.write', resource: 'ws_feedback_reviewer', ids: [row.my_id], subjectPersonId: row.subject_person_id, fields: ['state', 'declineReason'] }, CHANGED) },
    );
    return { id: row.id, state: 'declined' as const };
  }),

  // API-266: close an open request: no more answers. The subject's manager chain or an admin.
  endpoint(WS_FEEDBACK_ENDPOINTS['API-266'], async (ctx, { params }) => {
    const row = await loadRequest(ctx, params.id);
    if (row === null) throw notFound('feedback_unknown');
    const access = await accessTo(ctx, row);
    if (!access.known) throw notFound('feedback_unknown');
    if (!access.canManage) throw forbidden('feedback_close_not_allowed');
    if (row.state !== 'open') throw conflict('feedback_not_open');
    await wsWrite(
      ctx,
      [
        prepare(ctx.db, `UPDATE ws_feedback_request SET state = 'closed', updated_at = :at WHERE id = :id AND state = 'open'`, { at: ctx.now, id: row.id }),
        activity(ctx, { entityKind: 'feedback_request', entityId: row.id, action: 'closed', summary: 'Closed the request to new answers' }, CHANGED),
      ],
      { audit: audit(ctx, { action: 'feedback.write', resource: 'ws_feedback_request', ids: [row.id], subjectPersonId: row.subject_person_id, basis: ctx.actor.isAdmin ? 'admin' : 'manager', fields: ['state'] }, CHANGED) },
    );
    return { id: row.id, state: 'closed' as const };
  }),

  // API-267: release the summary to the subject. Open or closed, with at least one submitted response.
  endpoint(WS_FEEDBACK_ENDPOINTS['API-267'], async (ctx, { params }) => {
    const row = await loadRequest(ctx, params.id);
    if (row === null) throw notFound('feedback_unknown');
    const access = await accessTo(ctx, row);
    if (!access.known) throw notFound('feedback_unknown');
    if (!access.canManage) throw forbidden('feedback_release_not_allowed');
    if (row.state === 'released') throw conflict('feedback_already_released');
    if (row.submitted_count === 0) throw conflict('feedback_nothing_to_release');
    await wsWrite(
      ctx,
      [
        prepare(
          ctx.db,
          `UPDATE ws_feedback_request SET state = 'released', released_at = :at, released_by_person_id = :by, updated_at = :at WHERE id = :id AND state IN ('open','closed')`,
          { at: ctx.now, by: ctx.actor.personId, id: row.id },
        ),
        activity(ctx, { entityKind: 'feedback_request', entityId: row.id, action: 'released', summary: 'Released the results to the person they are about' }, CHANGED),
      ],
      { audit: audit(ctx, { action: 'feedback.release', resource: 'ws_feedback_request', ids: [row.id], subjectPersonId: row.subject_person_id, basis: ctx.actor.isAdmin ? 'admin' : 'manager', fields: ['state'] }, CHANGED) },
    );
    return { id: row.id, state: 'released' as const };
  }),

  // API-268: feedback nobody asked for: a request of kind given, already submitted and released, always named.
  endpoint(
    WS_FEEDBACK_ENDPOINTS['API-268'],
    async (ctx, { body }) => {
      if (body.subjectId === ctx.actor.personId) throw invalid(['subjectId'], 'feedback_given_to_self');
      const subject = await wsFirst<{ display_name: string }>(ctx, `SELECT p.display_name FROM person p WHERE p.id = :id AND ${activePerson('p')}`, { id: body.subjectId });
      if (subject === null) throw notFound('feedback_subject_unknown');
      const relationship: WsFeedbackRelationship = (await isManagerOf(ctx, ctx.actor.personId, body.subjectId))
        ? 'manager'
        : (await isManagerOf(ctx, body.subjectId, ctx.actor.personId))
          ? 'report'
          : 'peer';
      const id = uuid();
      const reviewerId = uuid();
      const questions: WsQuestionSet = [
        { id: GIVEN_NOTE_ID, kind: 'text', text: 'Feedback', required: true },
        ...(body.shareWithManager ? [{ id: SHARED_MARKER_ID, kind: 'text' as const, text: 'Shared with the manager', required: false }] : []),
      ];
      const ct = await seal(ctx, JSON.stringify([{ questionId: GIVEN_NOTE_ID, rating: null, text: body.note }]), answersAt(reviewerId));
      await wsWrite(
        ctx,
        [
          prepare(
            ctx.db,
            `INSERT INTO ws_feedback_request (id, subject_person_id, requested_by_person_id, kind, title, questions_json, due_on, anonymity, state, released_at, released_by_person_id, created_at, updated_at)
             VALUES (:id, :subject, :by, 'given', 'Feedback given', :questions, NULL, 'named', 'released', :at, :by, :at, :at)`,
            { id, subject: body.subjectId, by: ctx.actor.personId, questions: JSON.stringify(questions), at: ctx.now },
          ),
          prepare(
            ctx.db,
            `INSERT INTO ws_feedback_reviewer (id, request_id, reviewer_person_id, relationship, state, answers_ct, submitted_at, created_at, updated_at)
             VALUES (:rid, :id, :by, :relationship, 'submitted', :ct, :at, :at, :at)`,
            { rid: reviewerId, id, by: ctx.actor.personId, relationship, ct, at: ctx.now },
          ),
          activity(ctx, { entityKind: 'feedback_request', entityId: id, action: 'given', summary: 'Gave feedback' }),
        ],
        { audit: audit(ctx, { action: 'feedback.write', resource: 'ws_feedback_request', ids: [id], subjectPersonId: body.subjectId, fields: ['note', 'shareWithManager'] }) },
      );
      return { id };
    },
    { content: true },
  ),

  // API-269 and API-270: the default question set new requests copy. Requests already made keep theirs.
  endpoint(WS_FEEDBACK_ENDPOINTS['API-269'], async (ctx) => {
    if (!ctx.actor.isAdmin) throw forbidden('feedback_settings_admin_only');
    return { questions: await questionSet(ctx, 'feedback_questions') };
  }),

  endpoint(WS_FEEDBACK_ENDPOINTS['API-270'], async (ctx, { body }) => {
    if (!ctx.actor.isAdmin) throw forbidden('feedback_settings_admin_only');
    const ids = body.questions.map((question) => question.id);
    if (new Set(ids).size !== ids.length || ids.includes(SHARED_MARKER_ID)) throw invalid(['questions'], 'feedback_questions_invalid');
    await wsWrite(ctx, [settingStmt(ctx, 'feedback_questions', body.questions)], {
      audit: audit(ctx, { action: 'workspace.setting', resource: 'ws_setting', ids: ['feedback_questions'], basis: 'admin', fields: ['questions'] }),
    });
    return { questions: body.questions };
  }),
];

