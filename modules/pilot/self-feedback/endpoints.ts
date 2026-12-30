// Self feedback (API-380 to API-385; its admin-set questions are questions.ts; paths under /api/v1/pilot). A person's direct manager may ask for it (one open request at a
// time, with an optional note) and withdraw the request; the person answers it, or gives self feedback unasked at any time; once
// submitted it is read-only, and the direct manager replies once and may edit the reply. The person, their manager chain and
// admins read it. Anyone else gets NOT_FOUND, as for an id that does not exist; FORBIDDEN is for someone who may see it but not do this.
import { PILOT_SELF_FEEDBACK_ENDPOINTS, type PilotSelfFeedbackAnswers } from '@pms/contracts/api';
import { uuid } from '@pms/platform/ids';
import { AppError } from '@pms/platform/errors';
import { log } from '@pms/platform/log';
import {
  audit,
  CHANGED,
  endpoint,
  forbidden,
  isActivePerson,
  notFound,
  personById,
  prepare,
  relationTo,
  type WsContext,
  type WsRoute,
  wsWrite,
} from '@pms/workspace';
import {
  hasWritten,
  isDirectManagerOf,
  loadRow,
  openRequestOf,
  present,
  questionsOf,
  sealAnswers,
  sealNote,
  sealReply,
  submissionsOf,
  TABLE,
} from './model.ts';
import { logContentRead } from '../read-log.ts';
import { notify, settle } from '../notify/notify.ts';
import { questionsEndpoints } from './questions.ts';


/** The inbox item (#8) that asks for this request: made when it is asked, done when it is answered or withdrawn. */
const askedKey = (requestId: string): string => `sf_asked:${requestId}`;

/** Runs an inbox change after the write it follows, and never as its failure: a failure is logged, and the item is left as it was. */
async function inboxQuietly(what: 'asked' | 'answered' | 'withdrawn', change: () => Promise<unknown>): Promise<void> {
  try {
    await change();
  } catch (e) {
    log.failure('pilot.notify.self_feedback_failed', e, { what });
  }
}

/** A request is already open for this person: the sentence the screen shows is its own (details.reason). */
const requestOpen = () => new AppError('CONFLICT_STATE', { details: { reason: 'request_open' }, reason: 'pilot_self_feedback_request_open' });
/** The request was answered or withdrawn while the person had it open. */
const requestClosed = () => new AppError('CONFLICT_STATE', { details: { reason: 'request_closed' }, reason: 'pilot_self_feedback_request_closed' });

/** The questions the person was answering are not the ones they have now (an admin changed them): they reload to see the new ones. */
const questionsChanged = () => new AppError('CONFLICT_STATE', { details: { reason: 'questions_changed' }, reason: 'pilot_self_feedback_questions_changed' });

/**
 * The answers to store (decision P10): the body must answer exactly the person's current questions, each once; the stored entries keep
 * each question's text as it is now, in the set's order.
 */
async function snapshotOf(ctx: WsContext, personId: string, given: readonly { questionId: string; answer: string }[]): Promise<PilotSelfFeedbackAnswers> {
  const questions = await questionsOf(ctx, personId);
  const byId = new Map(given.map((a) => [a.questionId, a.answer]));
  if (byId.size !== given.length || given.length !== questions.length || questions.some((q) => !byId.has(q.id))) throw questionsChanged();
  return questions.map((q) => ({ questionId: q.id, question: q.text, answer: byId.get(q.id) as string }));
}

/** The version a write left on a row. */
const versionOf = async (ctx: WsContext, id: string): Promise<number> => (await loadRow(ctx, id))?.version ?? 1;

export const selfFeedbackEndpoints: readonly WsRoute[] = [
  // API-380: what is open for me, and what I have given.
  endpoint(
    PILOT_SELF_FEEDBACK_ENDPOINTS['API-380'],
    async (ctx) => {
      const me = ctx.actor.personId;
      const [open, items] = await Promise.all([openRequestOf(ctx, me), submissionsOf(ctx, me)]);
      const [openOut] = await present(ctx, open === null ? [] : [open]);
      const given = await present(ctx, items);
      // logged only under view-as (the person's own read is not)
      await logContentRead(ctx, me, { direct: false, chain: false }, hasWritten([...(openOut === undefined ? [] : [openOut]), ...given]) ? ['pilot_self_feedback'] : []);
      return { open: openOut ?? null, items: given, questions: await questionsOf(ctx, me) };
    },
    { content: true },
  ),

  // API-381: answers my open request, or gives self feedback unasked.
  endpoint(
    PILOT_SELF_FEEDBACK_ENDPOINTS['API-381'],
    async (ctx, { body }) => {
      const me = ctx.actor.personId;
      const audited = (id: string, when?: typeof CHANGED) => audit(ctx, { action: 'pilot.self_feedback.write', resource: TABLE, ids: [id], subjectPersonId: me, basis: 'self', fields: ['answers'] }, when);
      const answers = await snapshotOf(ctx, me, body.answers);
      if (body.requestId === undefined) {
        const id = uuid();
        const ct = await sealAnswers(ctx, id, answers);
        await wsWrite(
          ctx,
          [
            prepare(
              ctx.db,
              `INSERT INTO ${TABLE} (id, person_id, state, answers_ct, submitted_at, created_at, updated_at)
               VALUES (:id, :me, 'submitted', :ct, :at, :at, :at)`,
              { id, me, ct, at: ctx.now },
            ),
          ],
          { audit: audited(id) },
        );
        return { id, version: 1 };
      }
      const row = await loadRow(ctx, body.requestId);
      if (row === null || row.person_id !== me) throw notFound('pilot_self_feedback_unknown');
      if (row.state !== 'requested') throw requestClosed();
      const ct = await sealAnswers(ctx, row.id, answers);
      await wsWrite(
        ctx,
        [
          prepare(
            ctx.db,
            `UPDATE ${TABLE} SET state = 'submitted', answers_ct = :ct, submitted_at = :at, updated_at = :at, version = version + 1
              WHERE id = :id AND person_id = :me AND state = 'requested'`,
            { ct, at: ctx.now, id: row.id, me },
          ),
        ],
        {
          audit: audited(row.id, CHANGED),
          guards: [{ ok: `EXISTS (SELECT 1 FROM ${TABLE} WHERE id = :gid AND person_id = :gme AND state = 'requested')`, params: { gid: row.id, gme: me }, error: requestClosed }],
        },
      );
      await inboxQuietly('answered', () => settle(ctx.db, askedKey(row.id), ctx.now));
      return { id: row.id, version: await versionOf(ctx, row.id) };
    },
    { content: true },
  ),

  // API-382: a person's self feedback as the viewer may see it, and what the viewer may do about it.
  endpoint(
    PILOT_SELF_FEEDBACK_ENDPOINTS['API-382'],
    async (ctx, { params }) => {
      const relation = await relationTo(ctx, params.personId);
      if (!relation.any) throw notFound('pilot_self_feedback_unknown');
      const person = await personById(ctx, params.personId);
      if (person === null) throw notFound('pilot_self_feedback_unknown');
      const direct = await isDirectManagerOf(ctx, person.id);
      const [open, items] = await Promise.all([openRequestOf(ctx, person.id), submissionsOf(ctx, person.id)]);
      const [openOut] = await present(ctx, open === null ? [] : [open]);
      const given = await present(ctx, items);
      const written = hasWritten([...(openOut === undefined ? [] : [openOut]), ...given]);
      await logContentRead(ctx, person.id, { direct, chain: relation.manager }, written ? ['pilot_self_feedback'] : []);
      return {
        person,
        open: openOut ?? null,
        items: given,
        canAsk: direct && open === null && (await isActivePerson(ctx, person.id)),
        canReply: direct,
      };
    },
    { content: true },
  ),

  // API-383: the direct manager asks, with an optional note. One open request per person.
  endpoint(
    PILOT_SELF_FEEDBACK_ENDPOINTS['API-383'],
    async (ctx, { body }) => {
      const relation = await relationTo(ctx, body.personId);
      if (!relation.any || (await personById(ctx, body.personId)) === null) throw notFound('pilot_self_feedback_unknown');
      if (!(await isDirectManagerOf(ctx, body.personId))) throw forbidden('pilot_self_feedback_not_direct_manager');
      if (!(await isActivePerson(ctx, body.personId))) throw notFound('pilot_self_feedback_unknown');
      if ((await openRequestOf(ctx, body.personId)) !== null) throw requestOpen();
      const id = uuid();
      const note = body.note === undefined || body.note === '' ? null : await sealNote(ctx, id, body.note);
      await wsWrite(
        ctx,
        [
          prepare(
            ctx.db,
            `INSERT INTO ${TABLE} (id, person_id, requested_by, request_note_ct, requested_at, state, created_at, updated_at)
             VALUES (:id, :person, :me, :note, :at, 'requested', :at, :at)`,
            { id, person: body.personId, me: ctx.actor.personId, note, at: ctx.now },
          ),
        ],
        {
          audit: audit(ctx, { action: 'pilot.self_feedback.write', resource: TABLE, ids: [id], subjectPersonId: body.personId, basis: 'manager', fields: ['state', 'requestNote'] }),
          // two asks at the same moment: the second finds the first
          guards: [{ ok: `NOT EXISTS (SELECT 1 FROM ${TABLE} WHERE person_id = :gp AND state = 'requested')`, params: { gp: body.personId }, error: requestOpen }],
        },
      );
      await inboxQuietly('asked', () =>
        notify(ctx.db, { personId: body.personId, kind: 'self_feedback_asked', dedupeKey: askedKey(id), subjectId: id }, ctx.now),
      );
      return { id, version: 1 };
    },
    { content: true },
  ),

  // API-384: the asker withdraws a request that is still open.
  endpoint(PILOT_SELF_FEEDBACK_ENDPOINTS['API-384'], async (ctx, { params }) => {
    const row = await loadRow(ctx, params.id);
    if (row === null) throw notFound('pilot_self_feedback_unknown');
    if (row.requested_by !== ctx.actor.personId) {
      throw (await relationTo(ctx, row.person_id)).any ? forbidden('pilot_self_feedback_not_asker') : notFound('pilot_self_feedback_unknown');
    }
    if (row.state !== 'requested') throw requestClosed();
    await wsWrite(
      ctx,
      [
        prepare(ctx.db, `UPDATE ${TABLE} SET state = 'cancelled', updated_at = :at, version = version + 1 WHERE id = :id AND state = 'requested'`, { at: ctx.now, id: row.id }),
      ],
      {
        audit: audit(ctx, { action: 'pilot.self_feedback.write', resource: TABLE, ids: [row.id], subjectPersonId: row.person_id, basis: 'manager', fields: ['state'] }, CHANGED),
        guards: [{ ok: `EXISTS (SELECT 1 FROM ${TABLE} WHERE id = :gid AND state = 'requested')`, params: { gid: row.id }, error: requestClosed }],
      },
    );
    await inboxQuietly('withdrawn', () => settle(ctx.db, askedKey(row.id), ctx.now));
    return { id: row.id, version: await versionOf(ctx, row.id) };
  }),

  // API-385: the direct manager's reply to a submission: written once, editable.
  endpoint(
    PILOT_SELF_FEEDBACK_ENDPOINTS['API-385'],
    async (ctx, { params, body }) => {
      const row = await loadRow(ctx, params.id);
      if (row === null) throw notFound('pilot_self_feedback_unknown');
      if (!(await relationTo(ctx, row.person_id)).any) throw notFound('pilot_self_feedback_unknown');
      if (row.state === 'cancelled') throw notFound('pilot_self_feedback_unknown');
      if (!(await isDirectManagerOf(ctx, row.person_id))) throw forbidden('pilot_self_feedback_not_direct_manager');
      if (row.state !== 'submitted') throw requestClosed();
      const ct = await sealReply(ctx, row.id, body.comment);
      await wsWrite(
        ctx,
        [
          prepare(
            ctx.db,
            `UPDATE ${TABLE} SET reply_ct = :ct, replied_by = :me, replied_at = :at, updated_at = :at, version = version + 1 WHERE id = :id AND state = 'submitted'`,
            { ct, me: ctx.actor.personId, at: ctx.now, id: row.id },
          ),
        ],
        { audit: audit(ctx, { action: 'pilot.self_feedback.write', resource: TABLE, ids: [row.id], subjectPersonId: row.person_id, basis: 'manager', fields: ['reply'] }, CHANGED) },
      );
      return { id: row.id, version: await versionOf(ctx, row.id) };
    },
    { content: true },
  ),

  // API-386 to API-389: the questions an admin sets (questions.ts).
  ...questionsEndpoints,
];
