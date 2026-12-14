// The writes on one review: the person's self review (API-283), the manager's assessment (API-284), an admin's final grade
// (API-285) and the person's acknowledgement (API-286). Each checks who is calling against the review's own row, never
// anything in the body, and writes only while the cycle is in the state that stage belongs to; the UPDATE repeats that
// check, so a cycle moved on between the read and the write changes nothing. Free text is sealed.
//
// The manager's draft lives whole inside the sealed `manager_ct`; the plain columns the rest of the workspace reads
// (the proposed grade and potential, the promotion flag) are written only on submit.
import { type WsAnswer, WS_REVIEWS_ENDPOINTS, type WsQuestionSet } from '@pms/contracts/api';
import {
  audit,
  CHANGED,
  conflict,
  endpoint,
  forbidden,
  invalid,
  notFound,
  prepare,
  seal,
  sealJson,
  type WsContext,
  wsWrite,
  type WsRoute,
} from '../core/index.ts';
import { accessTo, type Access, questionsOf, type ReviewRow, reviewById, scaleOf } from './read.ts';
import { sealedAt } from './reads.ts';

const IN_STATE = (state: string): string => `EXISTS (SELECT 1 FROM ws_review_cycle c WHERE c.id = ws_review.cycle_id AND c.state = '${state}')`;

/** The review and the caller's basis, or NOT_FOUND for a caller with none. */
async function load(ctx: WsContext, id: string): Promise<{ row: ReviewRow; access: Access }> {
  const row = await reviewById(ctx, id);
  const access = row === null ? null : await accessTo(ctx, row);
  if (row === null || access === null) throw notFound('review_unknown');
  return { row, access };
}

/**
 * The answers as they are stored: one for each of the cycle's questions, in its order, the way its kind wants them.
 * Unknown or repeated question ids are refused; a submit also needs every required question answered.
 */
function answersFor(questions: WsQuestionSet, given: readonly WsAnswer[], submit: boolean): WsAnswer[] {
  const known = new Set(questions.map((q) => q.id));
  const seen = new Set<string>();
  for (const answer of given) {
    if (!known.has(answer.questionId) || seen.has(answer.questionId)) throw invalid(['answers']);
    seen.add(answer.questionId);
  }
  const missing: string[] = [];
  const stored = questions.map((question): WsAnswer => {
    const answer = given.find((a) => a.questionId === question.id);
    const text = (answer?.text ?? '').trim();
    const rating = answer?.rating ?? null;
    if (submit && question.required && (question.kind === 'rating' ? rating === null : text === '')) missing.push(`answers.${question.id}`);
    return question.kind === 'rating' ? { questionId: question.id, rating, text: null } : { questionId: question.id, rating: null, text: text === '' ? null : text };
  });
  if (missing.length > 0) throw invalid(missing);
  return stored;
}

export const writeEndpoints: readonly WsRoute[] = [
  endpoint(
    WS_REVIEWS_ENDPOINTS['API-283'],
    async (ctx, { params, body }) => {
      const { row, access } = await load(ctx, params.id);
      if (!access.self) throw forbidden('review_not_yours');
      if (row.cycle_state !== 'self_review') throw conflict('cycle_not_in_self_review');
      if (row.self_submitted_at !== null) throw conflict('self_already_submitted');

      const scale = scaleOf(row.grade_scale_json);
      const answers = answersFor(questionsOf(row.questions_json), body.answers, body.submit);
      if (body.suggestedGrade !== null && !scale.some((g) => g.key === body.suggestedGrade)) throw invalid(['suggestedGrade']);
      if (body.submit && body.suggestedGrade === null) throw invalid(['suggestedGrade']);

      const selfCt = await sealJson(ctx, { answers, suggestedGrade: body.suggestedGrade }, sealedAt(row.id, 'self_ct'));
      await wsWrite(
        ctx,
        [
          prepare(
            ctx.db,
            `UPDATE ws_review SET self_ct = :ct, self_submitted_at = :submitted, updated_at = :at
              WHERE id = :id AND self_submitted_at IS NULL AND ${IN_STATE('self_review')}`,
            { ct: selfCt, submitted: body.submit ? ctx.now : null, at: ctx.now, id: row.id },
          ),
        ],
        { audit: audit(ctx, { action: 'review.write', resource: 'ws_review', ids: [row.id], subjectPersonId: row.subject_person_id, basis: 'self', fields: ['self'] }, CHANGED) },
      );
      return { id: row.id, at: ctx.now };
    },
    { content: true },
  ),

  endpoint(
    WS_REVIEWS_ENDPOINTS['API-284'],
    async (ctx, { params, body }) => {
      const { row, access } = await load(ctx, params.id);
      if (!access.recordedManager) throw forbidden('review_not_yours_to_assess');
      if (row.cycle_state !== 'manager_review') throw conflict('cycle_not_in_manager_review');
      if (row.manager_submitted_at !== null) throw conflict('assessment_already_submitted');

      const scale = scaleOf(row.grade_scale_json);
      const comments = body.comments.trim();
      const note = body.promotionRecommended ? body.promotionNote.trim() : '';
      if (body.proposedGrade !== null && !scale.some((g) => g.key === body.proposedGrade)) throw invalid(['proposedGrade']);
      if (body.submit) {
        const missing = [
          ...(comments === '' ? ['comments'] : []),
          ...(body.proposedGrade === null ? ['proposedGrade'] : []),
          ...(body.proposedPotential === null ? ['proposedPotential'] : []),
          ...(body.promotionRecommended && note === '' ? ['promotionNote'] : []),
        ];
        if (missing.length > 0) throw invalid(missing);
      }

      const draft = { comments, proposedGrade: body.proposedGrade, proposedPotential: body.proposedPotential, promotionRecommended: body.promotionRecommended, promotionNote: note };
      const managerCt = await sealJson(ctx, draft, sealedAt(row.id, 'manager_ct'));
      const state = IN_STATE('manager_review');
      const statement = body.submit
        ? prepare(
            ctx.db,
            `UPDATE ws_review SET manager_ct = :ct, manager_submitted_at = :at, proposed_grade = :grade, proposed_potential = :potential,
                    promotion_recommended = :promotion, promotion_note_ct = :note, updated_at = :at
              WHERE id = :id AND manager_submitted_at IS NULL AND ${state}`,
            {
              ct: managerCt,
              at: ctx.now,
              grade: body.proposedGrade,
              potential: body.proposedPotential,
              promotion: body.promotionRecommended ? 1 : 0,
              note: body.promotionRecommended ? await seal(ctx, note, sealedAt(row.id, 'promotion_note_ct')) : null,
              id: row.id,
            },
          )
        : prepare(ctx.db, `UPDATE ws_review SET manager_ct = :ct, updated_at = :at WHERE id = :id AND manager_submitted_at IS NULL AND ${state}`, {
            ct: managerCt,
            at: ctx.now,
            id: row.id,
          });
      await wsWrite(ctx, [statement], {
        audit: audit(ctx, {
          action: 'review.write',
          resource: 'ws_review',
          ids: [row.id],
          subjectPersonId: row.subject_person_id,
          basis: 'manager',
          fields: body.submit ? ['manager', 'proposed_grade', 'proposed_potential', 'promotion'] : ['manager'],
        }, CHANGED),
      });
      return { id: row.id, at: ctx.now };
    },
    { content: true },
  ),

  endpoint(
    WS_REVIEWS_ENDPOINTS['API-285'],
    async (ctx, { params, body }) => {
      const { row, access } = await load(ctx, params.id);
      if (!access.admin) throw forbidden('review_not_yours_to_calibrate');
      if (row.cycle_state !== 'calibration') throw conflict('cycle_not_in_calibration');
      if (!scaleOf(row.grade_scale_json).some((g) => g.key === body.finalGrade)) throw invalid(['finalGrade']);

      const note = body.note.trim();
      await wsWrite(
        ctx,
        [
          prepare(
            ctx.db,
            `UPDATE ws_review SET final_grade = :grade, final_potential = :potential, calibration_note_ct = :note, updated_at = :at
              WHERE id = :id AND ${IN_STATE('calibration')}`,
            {
              grade: body.finalGrade,
              potential: body.finalPotential,
              note: note === '' ? null : await seal(ctx, note, sealedAt(row.id, 'calibration_note_ct')),
              at: ctx.now,
              id: row.id,
            },
          ),
        ],
        { audit: audit(ctx, { action: 'review.write', resource: 'ws_review', ids: [row.id], subjectPersonId: row.subject_person_id, basis: 'admin', fields: ['final_grade', 'final_potential', 'calibration_note'] }, CHANGED) },
      );
      return { id: row.id, at: ctx.now };
    },
    { content: true },
  ),

  endpoint(
    WS_REVIEWS_ENDPOINTS['API-286'],
    async (ctx, { params, body }) => {
      const { row, access } = await load(ctx, params.id);
      if (!access.self) throw forbidden('review_not_yours');
      if (row.cycle_state !== 'published' || row.published_at === null) throw conflict('review_not_published');
      if (row.acknowledged_at !== null) throw conflict('review_already_acknowledged');

      const comment = body.comment.trim();
      await wsWrite(
        ctx,
        [
          prepare(
            ctx.db,
            `UPDATE ws_review SET acknowledged_at = :at, ack_note_ct = :note, updated_at = :at
              WHERE id = :id AND acknowledged_at IS NULL AND published_at IS NOT NULL`,
            { note: comment === '' ? null : await seal(ctx, comment, sealedAt(row.id, 'ack_note_ct')), at: ctx.now, id: row.id },
          ),
        ],
        { audit: audit(ctx, { action: 'review.write', resource: 'ws_review', ids: [row.id], subjectPersonId: row.subject_person_id, basis: 'self', fields: ['acknowledged_at', 'ack_note'] }, CHANGED) },
      );
      return { id: row.id, at: ctx.now };
    },
    { content: true },
  ),
];
