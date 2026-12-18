// The reads a person or a manager makes: my reviews (API-280), my team's (API-281) and one review (API-282).
import { WS_REVIEWS_ENDPOINTS, type WsReviewDetail, type WsReviewMineItem, type WsReviewTeamItem, WsAnswer, WsReviewGradeKey, WsReviewPotential } from '@pms/contracts/api';
import { z } from 'zod';
import {
  endpoint,
  isViewOnly,
  notFound,
  openJson,
  openOrNull,
  peopleStmt,
  prepare,
  REPORTS_OF_ME_SQL,
  toPerson,
  type WsContext,
  wsAll,
  wsRead,
  type WsRoute,
} from '../core/index.ts';
import { toUniverse, universeStmts } from '../okr/data.ts';
import { quartersBetween } from '../okr/progress.ts';
import { feedbackOf, feedbackStmt, goalsOf, goalsStmt, targetsOf, targetsStmt } from './context.ts';
import { accessTo, briefOf, dueFrom, dueOf, dueStmt, gradeRef, questionsOf, REVIEW_SELECT, type ReviewRow, reviewById, scaleOf, viewingAdminId } from './read.ts';

/** What is stored, sealed, in `self_ct` and `manager_ct`. */
export const StoredSelf = z.strictObject({ answers: z.array(WsAnswer), suggestedGrade: WsReviewGradeKey.nullable() });
export const StoredManager = z.strictObject({
  comments: z.string(),
  proposedGrade: WsReviewGradeKey.nullable(),
  proposedPotential: WsReviewPotential.nullable(),
  promotionRecommended: z.boolean(),
  promotionNote: z.string(),
});

/** Where each sealed value of a review lives: the same three words seal and open it. */
export const sealedAt = (rowId: string, column: 'self_ct' | 'manager_ct' | 'promotion_note_ct' | 'calibration_note_ct' | 'ack_note_ct') => ({
  table: 'ws_review',
  column,
  rowId,
});

/**
 * Whoever is a reviewer of this person: the reviews a manager sees are those of people below the recorded manager. Binds
 * `:viewer`, the admin behind a view-as, whose own review is left out (read.ts, `viewingOwn`).
 */
const TEAM_PREDICATE = `r.subject_person_id <> :me AND r.subject_person_id <> :viewer AND (r.manager_person_id = :me OR r.manager_person_id IN ${REPORTS_OF_ME_SQL})`;

const nextOf = (row: ReviewRow): WsReviewMineItem['next'] => {
  if (row.published_at !== null) return row.acknowledged_at === null && row.cycle_state === 'published' ? 'acknowledge' : 'done';
  if (row.cycle_state === 'self_review' && row.self_submitted_at === null) return 'write_self';
  return 'wait';
};

async function detailOf(ctx: WsContext, id: string): Promise<WsReviewDetail> {
  const row = await reviewById(ctx, id);
  const access = row === null ? null : await accessTo(ctx, row);
  if (row === null || access === null) throw notFound('review_unknown');

  const scale = scaleOf(row.grade_scale_json);
  const people = [row.subject_person_id, ...(row.manager_person_id === null ? [] : [row.manager_person_id])];
  // the goals' progress is the goals module's, for each quarter the review's period touches (so a goal is the figure the Goals page gives it)
  const quarters = quartersBetween(row.period_from, row.period_to);
  const [peopleRows, dueRows, historyRows, goalRows, targetRows, requestRows, ...universeRows] = await wsRead(ctx, [
    peopleStmt(ctx, people),
    dueStmt(ctx, [row.id]),
    prepare(
      ctx.db,
      `${REVIEW_SELECT} WHERE r.subject_person_id = :subject AND r.published_at IS NOT NULL AND r.id <> :id
        ORDER BY c.period_from DESC, c.created_at DESC LIMIT 20`,
      { subject: row.subject_person_id, id: row.id },
    ),
    goalsStmt(ctx, row.subject_person_id, row.period_from, row.period_to),
    targetsStmt(ctx, row.subject_person_id, row.period_from, row.period_to),
    feedbackStmt(ctx, row.subject_person_id, row.period_from),
    ...quarters.flatMap((key) => universeStmts(ctx, key)),
  ]);
  const progress = new Map<string, number>();
  for (let i = 0; i < quarters.length; i++) for (const [id, value] of toUniverse(universeRows[i * 3] ?? [], universeRows[i * 3 + 1] ?? [], universeRows[i * 3 + 2] ?? []).progress) progress.set(id, value);
  const byId = new Map((peopleRows ?? []).map((r) => [String(r.id), toPerson(r)]));
  const subject = byId.get(row.subject_person_id);
  if (subject === undefined) throw notFound('review_subject_missing');
  const manager = row.manager_person_id === null ? null : (byId.get(row.manager_person_id) ?? null);
  const due = dueOf(row, dueFrom(dueRows ?? []).get(row.id));

  const viewOnly = isViewOnly(ctx);
  const submittedSelf = row.self_submitted_at !== null;
  const submittedManager = row.manager_submitted_at !== null;
  const published = row.published_at !== null;

  // the person's own writing: theirs always; a viewing admin sees the person's screens, but not a draft they never sent
  const selfVisible = access.self ? submittedSelf || !viewOnly : access.privileged && submittedSelf;
  const selfStored =
    selfVisible && row.self_ct !== null ? StoredSelf.safeParse(await openJson(ctx, row.self_ct, sealedAt(row.id, 'self_ct'))) : null;
  const self = selfStored?.success ? { ...selfStored.data, submittedAt: row.self_submitted_at } : null;

  // the manager's: their own draft to the recorded manager (but not to an admin viewing as them: a draft is its author's
  // alone, as the self review's is), the submitted assessment to the chain and admins, the comments alone to the person once
  // published
  const managerVisible = access.recordedManager ? submittedManager || !viewOnly : access.privileged ? submittedManager : access.self && published && submittedManager;
  const managerStored =
    managerVisible && row.manager_ct !== null ? StoredManager.safeParse(await openJson(ctx, row.manager_ct, sealedAt(row.id, 'manager_ct'))) : null;
  const stored = managerStored?.success ? managerStored.data : null;
  const assessment = stored === null ? null : { comments: stored.comments, submittedAt: row.manager_submitted_at };

  const seesGrades = access.privileged || access.recordedManager;
  const proposedGrade = !seesGrades ? null : submittedManager ? row.proposed_grade : (stored?.proposedGrade ?? null);
  const proposedPotential = !seesGrades ? null : submittedManager ? row.proposed_potential : (stored?.proposedPotential ?? null);
  const promotion = !seesGrades
    ? null
    : submittedManager
      ? { recommended: row.promotion_recommended === 1, note: (await openOrNull(ctx, row.promotion_note_ct, sealedAt(row.id, 'promotion_note_ct'))) ?? '' }
      : stored === null
        ? null
        : { recommended: stored.promotionRecommended, note: stored.promotionNote };

  const state = row.cycle_state;
  const detail: WsReviewDetail = {
    id: row.id,
    cycle: { ...briefOf(row), questions: questionsOf(row.questions_json), gradeScale: scale },
    subject,
    manager,
    viewer: { self: access.self, manager: access.manager, recordedManager: access.recordedManager, admin: access.admin },
    can: {
      writeSelf: access.self && state === 'self_review' && !submittedSelf,
      writeManager: access.recordedManager && state === 'manager_review' && !submittedManager,
      calibrate: access.admin && state === 'calibration',
      acknowledge: access.self && state === 'published' && published && row.acknowledged_at === null,
    },
    selfDueOn: due.self,
    managerDueOn: due.manager,
    self,
    assessment,
    proposedGrade,
    proposedPotential,
    finalGrade: access.privileged || (access.self && published) ? row.final_grade : null,
    finalPotential: access.privileged ? row.final_potential : null,
    promotion,
    calibrationNote: access.admin ? await openOrNull(ctx, row.calibration_note_ct, sealedAt(row.id, 'calibration_note_ct')) : null,
    publishedAt: row.published_at,
    acknowledgedAt: row.acknowledged_at,
    acknowledgementNote: await openOrNull(ctx, row.ack_note_ct, sealedAt(row.id, 'ack_note_ct')),
    context: {
      goals: goalsOf(goalRows ?? [], progress),
      targets: targetsOf(targetRows ?? []),
      feedback: await feedbackOf(ctx, requestRows ?? []),
    },
    history: (historyRows ?? []).flatMap((h) => {
      const past = h as unknown as ReviewRow;
      const grade = gradeRef(scaleOf(past.grade_scale_json), past.final_grade);
      return grade === null ? [] : [{ id: past.id, cycle: briefOf(past), finalGrade: grade }];
    }),
  };
  return detail;
}

export const readEndpoints: readonly WsRoute[] = [
  endpoint(WS_REVIEWS_ENDPOINTS['API-280'], async (ctx) => {
    const rows = await wsAll<ReviewRow>(
      ctx,
      `${REVIEW_SELECT} WHERE r.subject_person_id = :me AND c.state <> 'draft' ORDER BY c.period_from DESC, c.created_at DESC LIMIT 50`,
      { me: ctx.actor.personId },
    );
    const [dueRows] = rows.length === 0 ? [[]] : await wsRead(ctx, [dueStmt(ctx, rows.map((r) => r.id))]);
    const due = dueFrom(dueRows ?? []);
    return {
      items: rows.map((row): WsReviewMineItem => {
        const published = row.published_at !== null;
        return {
          id: row.id,
          cycle: briefOf(row),
          selfDueOn: dueOf(row, due.get(row.id)).self,
          selfSubmittedAt: row.self_submitted_at,
          publishedAt: row.published_at,
          acknowledgedAt: row.acknowledged_at,
          finalGrade: published ? gradeRef(scaleOf(row.grade_scale_json), row.final_grade) : null,
          next: nextOf(row),
        };
      }),
    };
  }),

  endpoint(WS_REVIEWS_ENDPOINTS['API-281'], async (ctx, { query }) => {
    const bind = { me: ctx.actor.personId, viewer: viewingAdminId(ctx), today: ctx.today };
    const cycleRows = await wsAll<ReviewRow>(
      ctx,
      `SELECT DISTINCT r.cycle_id, c.name AS cycle_name, c.state AS cycle_state, c.period_from, c.period_to, c.self_due_on, c.manager_due_on, c.created_at
         FROM ws_review r JOIN ws_review_cycle c ON c.id = r.cycle_id
        WHERE c.state <> 'draft' AND ${TEAM_PREDICATE}
        ORDER BY c.period_from DESC, c.created_at DESC LIMIT 20`,
      bind,
    );
    const cycles = cycleRows.map(briefOf);
    const chosen = cycles.find((c) => c.id === query.cycleId) ?? cycles[0] ?? null;
    if (chosen === null) return { cycles, cycle: null, items: [] };

    const rows = await wsAll<ReviewRow>(ctx, `${REVIEW_SELECT} WHERE r.cycle_id = :cycle AND ${TEAM_PREDICATE} ORDER BY r.id LIMIT 500`, { ...bind, cycle: chosen.id });
    const [peopleRows, dueRows] = await wsRead(ctx, [peopleStmt(ctx, rows.map((r) => r.subject_person_id)), dueStmt(ctx, rows.map((r) => r.id))]);
    const names = new Map((peopleRows ?? []).map((r) => [String(r.id), toPerson(r)]));
    const due = dueFrom(dueRows ?? []);
    const items: WsReviewTeamItem[] = [];
    for (const row of rows) {
      const subject = names.get(row.subject_person_id);
      if (subject === undefined) continue;
      const scale = scaleOf(row.grade_scale_json);
      const direct = row.manager_person_id === ctx.actor.personId;
      const own = dueOf(row, due.get(row.id));
      items.push({
        id: row.id,
        subject,
        direct,
        selfDueOn: own.self,
        managerDueOn: own.manager,
        selfSubmitted: row.self_submitted_at !== null,
        managerSubmitted: row.manager_submitted_at !== null,
        // a draft's grade is only inside the sealed assessment, so a proposed grade here is always a submitted one
        proposedGrade: gradeRef(scale, row.proposed_grade),
        finalGrade: gradeRef(scale, row.final_grade),
        canWrite: direct && row.cycle_state === 'manager_review' && row.manager_submitted_at === null,
      });
    }
    items.sort((a, b) => a.subject.displayName.localeCompare(b.subject.displayName) || a.id.localeCompare(b.id));
    return { cycles, cycle: chosen, items };
  }),

  endpoint(WS_REVIEWS_ENDPOINTS['API-282'], async (ctx, { params }) => detailOf(ctx, params.id), { content: true }),
];

