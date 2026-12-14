// What admins do with cycles: list and open them (API-287, API-294), make one (API-288), move it on (API-289), calibrate
// it (API-290), extend due dates (API-291), the default grade scale (API-292, API-293) and the new-cycle form's options
// (API-295). A cycle is an admin's business alone: for an id, anyone else is told it does not exist; for the lists, that
// it is not theirs to do.
import {
  type WsReviewCalibration,
  type WsReviewCounts,
  type WsReviewCycleSummary,
  type WsReviewDistributionRow,
  type WsReviewGridCell,
  type WsReviewState,
  type WsGradeScale,
  WS_REVIEWS_ENDPOINTS,
  WS_REVIEW_LIMITS,
} from '@pms/contracts/api';
import { uuid } from '@pms/platform/ids';
import { primaryLine } from '@pms/policy';
import {
  activePerson,
  activity,
  audit,
  CHANGED,
  conflict,
  endpoint,
  forbidden,
  gradeScale,
  invalid,
  notFound,
  peopleStmt,
  prepare,
  settingStmt,
  toPerson,
  type WsContext,
  wsAll,
  wsRead,
  type WsRoute,
  wsWrite,
} from '../core/index.ts';
import { REVIEW_QUESTIONS } from './questions.ts';
import { dueFrom, dueOf, dueStmt, extensionAction, questionsOf, scaleOf, viewingOwn } from './read.ts';

// --- cycles with their counts ---------------------------------------------------------------------------------------------

interface CycleRow {
  readonly id: string;
  readonly name: string;
  readonly state: WsReviewState;
  readonly period_from: string;
  readonly period_to: string;
  readonly self_due_on: string | null;
  readonly manager_due_on: string | null;
  readonly grade_scale_json: string;
  readonly questions_json: string;
  readonly created_at: string;
  readonly total: number;
  readonly self_submitted: number;
  readonly manager_submitted: number;
  readonly graded: number;
  readonly published: number;
  readonly acknowledged: number;
}

const CYCLES_SELECT = `SELECT c.id, c.name, c.state, c.period_from, c.period_to, c.self_due_on, c.manager_due_on, c.grade_scale_json, c.questions_json, c.created_at,
    COUNT(r.id) AS total,
    COALESCE(SUM(r.self_submitted_at IS NOT NULL), 0) AS self_submitted,
    COALESCE(SUM(r.manager_submitted_at IS NOT NULL), 0) AS manager_submitted,
    COALESCE(SUM(r.final_grade IS NOT NULL), 0) AS graded,
    COALESCE(SUM(r.published_at IS NOT NULL), 0) AS published,
    COALESCE(SUM(r.acknowledged_at IS NOT NULL), 0) AS acknowledged
  FROM ws_review_cycle c LEFT JOIN ws_review r ON r.cycle_id = c.id`;

const countsOf = (row: CycleRow): WsReviewCounts => ({
  total: Number(row.total),
  selfSubmitted: Number(row.self_submitted),
  managerSubmitted: Number(row.manager_submitted),
  graded: Number(row.graded),
  published: Number(row.published),
  acknowledged: Number(row.acknowledged),
});

const briefOf = (row: CycleRow) => ({
  id: row.id,
  name: row.name,
  state: row.state,
  periodFrom: row.period_from,
  periodTo: row.period_to,
  selfDueOn: row.self_due_on,
  managerDueOn: row.manager_due_on,
});

const fullOf = (row: CycleRow) => ({ ...briefOf(row), questions: questionsOf(row.questions_json), gradeScale: scaleOf(row.grade_scale_json) });

const summaryOf = (row: CycleRow): WsReviewCycleSummary => ({ ...briefOf(row), counts: countsOf(row), createdAt: row.created_at });

/** One cycle with its counts, for an admin; anyone else is told there is no such cycle. */
async function cycleFor(ctx: WsContext, id: string): Promise<CycleRow> {
  if (!ctx.actor.isAdmin) throw notFound('cycle_unknown');
  const row = (await wsAll<CycleRow>(ctx, `${CYCLES_SELECT} WHERE c.id = :id GROUP BY c.id`, { id }))[0];
  if (row === undefined) throw notFound('cycle_unknown');
  return row;
}

const adminOnly = (ctx: WsContext): void => {
  if (!ctx.actor.isAdmin) throw forbidden('admin_only');
};

const NEXT: Readonly<Record<WsReviewState, WsReviewState | null>> = {
  draft: 'self_review',
  self_review: 'manager_review',
  manager_review: 'calibration',
  calibration: 'published',
  published: 'closed',
  closed: null,
};
const STATE_WORDS: Readonly<Record<WsReviewState, string>> = {
  draft: 'draft',
  self_review: 'self review',
  manager_review: 'manager review',
  calibration: 'calibration',
  published: 'published',
  closed: 'closed',
};

/** A new UUID (version 4) from SQLite's own random bytes, so one INSERT … SELECT can give every new row its id. */
const SQL_UUID = `lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' ||
  substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))`;

/** SQL: the manager `p` has today, from their primary reporting line (null at the top). Binds `:today`. */
const CURRENT_MANAGER = (p: string): string =>
  `(SELECT rl.manager_person_id FROM reporting_line rl WHERE rl.person_id = ${p} AND ${primaryLine('rl')} ORDER BY rl.valid_from DESC LIMIT 1)`;

// --- calibration ----------------------------------------------------------------------------------------------------------

interface CalibrationRow {
  readonly id: string;
  readonly subject_person_id: string;
  readonly manager_person_id: string | null;
  readonly self_submitted_at: string | null;
  readonly manager_submitted_at: string | null;
  readonly proposed_grade: string | null;
  readonly final_grade: string | null;
  readonly proposed_potential: 'low' | 'medium' | 'high' | null;
  readonly final_potential: 'low' | 'medium' | 'high' | null;
  readonly promotion_recommended: number;
  readonly has_note: number;
  readonly active: number;
}

const BANDS = ['high', 'medium', 'low'] as const;
const POTENTIALS = ['high', 'medium', 'low'] as const;

function distributionOf(scale: WsGradeScale, rows: readonly CalibrationRow[]): { distribution: WsReviewDistributionRow[]; rated: number } {
  const keys = new Set(scale.map((g) => g.key));
  const effective = rows.map((r) => r.final_grade ?? r.proposed_grade).filter((key): key is string => key !== null && keys.has(key));
  const rated = effective.length;
  const distribution = scale.map((grade) => ({
    key: grade.key,
    label: grade.label,
    band: grade.band,
    expectedShare: grade.expectedShare,
    proposed: rows.filter((r) => r.proposed_grade === grade.key).length,
    final: rows.filter((r) => r.final_grade === grade.key).length,
    current: effective.filter((key) => key === grade.key).length,
    expected: grade.expectedShare === null ? null : Math.round((rated * grade.expectedShare) / 100),
  }));
  return { distribution, rated };
}

// --- validation of a grade scale ------------------------------------------------------------------------------------------

function checkedScale(scale: WsGradeScale): WsGradeScale {
  const keys = new Set(scale.map((g) => g.key));
  if (keys.size !== scale.length) throw invalid(['gradeScale']);
  const shares = scale.map((g) => g.expectedShare);
  const some = shares.some((share) => share !== null);
  // shares are all given and add up to the whole, or none are given
  if (some && (shares.some((share) => share === null) || shares.reduce<number>((sum, share) => sum + (share ?? 0), 0) !== 100)) throw invalid(['gradeScale']);
  return scale.map((g) => ({ ...g, label: g.label.trim(), description: g.description.trim() }));
}

export const adminEndpoints: readonly WsRoute[] = [
  endpoint(WS_REVIEWS_ENDPOINTS['API-287'], async (ctx) => {
    adminOnly(ctx);
    const rows = await wsAll<CycleRow>(ctx, `${CYCLES_SELECT} GROUP BY c.id ORDER BY c.period_from DESC, c.created_at DESC, c.id LIMIT ${WS_REVIEW_LIMITS.cycles}`);
    return { items: rows.map(summaryOf) };
  }),

  endpoint(WS_REVIEWS_ENDPOINTS['API-288'], async (ctx, { body }) => {
    adminOnly(ctx);
    const wrong = [
      ...(body.periodTo < body.periodFrom ? ['periodTo'] : []),
      ...(body.managerDueOn < body.selfDueOn ? ['managerDueOn'] : []),
      ...(body.scope === 'departments' && body.departmentIds.length === 0 ? ['departmentIds'] : []),
    ];
    if (wrong.length > 0) throw invalid(wrong);

    const departments = body.scope === 'departments' ? JSON.stringify([...new Set(body.departmentIds)]) : null;
    const inScope = departments === null ? '' : ` AND p.department_id IN (SELECT value FROM json_each(:departments))`;
    const roster = `FROM person p WHERE ${activePerson('p')}${inScope}`;
    const scale = await gradeScale(ctx);
    const [counted, known] = await wsRead(ctx, [
      prepare(ctx.db, `SELECT COUNT(*) AS n ${roster}`, departments === null ? {} : { departments }),
      prepare(ctx.db, `SELECT COUNT(*) AS n FROM org_unit WHERE kind = 'department' AND id IN (SELECT value FROM json_each(:ids))`, {
        ids: JSON.stringify([...new Set(body.departmentIds)]),
      }),
    ]);
    if (departments !== null && Number(known?.[0]?.n) !== new Set(body.departmentIds).size) throw invalid(['departmentIds']);
    const people = Number(counted?.[0]?.n);
    if (people === 0 || people > WS_REVIEW_LIMITS.people) throw invalid(['scope']);

    const id = uuid();
    await wsWrite(
      ctx,
      [
        prepare(
          ctx.db,
          `INSERT INTO ws_review_cycle (id, name, period_from, period_to, self_due_on, manager_due_on, grade_scale_json, questions_json, state, created_by_person_id, created_at, updated_at)
           VALUES (:id, :name, :from, :to, :selfDue, :managerDue, :scale, :questions, 'draft', :by, :at, :at)`,
          {
            id,
            name: body.name,
            from: body.periodFrom,
            to: body.periodTo,
            selfDue: body.selfDueOn,
            managerDue: body.managerDueOn,
            scale: JSON.stringify(scale),
            questions: JSON.stringify(REVIEW_QUESTIONS),
            by: ctx.actor.personId,
            at: ctx.now,
          },
        ),
        prepare(
          ctx.db,
          `INSERT INTO ws_review (id, cycle_id, subject_person_id, manager_person_id, created_at, updated_at)
           SELECT ${SQL_UUID}, :cycle, p.id, ${CURRENT_MANAGER('p.id')}, :at, :at ${roster}`,
          { cycle: id, at: ctx.now, today: ctx.today, ...(departments === null ? {} : { departments }) },
        ),
        activity(ctx, { entityKind: 'review_cycle', entityId: id, action: 'created', summary: 'Created the review cycle' }),
      ],
      { audit: audit(ctx, { action: 'review.write', resource: 'ws_review_cycle', ids: [id], basis: 'admin', fields: ['cycle', 'reviews'] }) },
    );
    return { id, at: ctx.now };
  }),

  endpoint(WS_REVIEWS_ENDPOINTS['API-289'], async (ctx, { params, body }) => {
    const cycle = await cycleFor(ctx, params.id);
    const next = NEXT[cycle.state];
    if (cycle.state !== body.from || next === null) throw conflict('cycle_state_changed');
    const counts = countsOf(cycle);
    if (next === 'published' && counts.graded === 0) throw conflict('nothing_to_publish');

    const changes = [];
    if (cycle.state === 'draft') {
      // the roster was made with the cycle: starting it takes today's managers, and drops anyone who has left since.
      // Only while the cycle is still in draft: one that another request has just started is left as that request made it.
      const inDraft = `EXISTS (SELECT 1 FROM ws_review_cycle c WHERE c.id = :cycle AND c.state = 'draft')`;
      changes.push(
        prepare(ctx.db, `DELETE FROM ws_review WHERE cycle_id = :cycle AND ${inDraft} AND subject_person_id NOT IN (SELECT p.id FROM person p WHERE ${activePerson('p')})`, { cycle: cycle.id }),
        prepare(ctx.db, `UPDATE ws_review SET manager_person_id = ${CURRENT_MANAGER('ws_review.subject_person_id')}, updated_at = :at WHERE cycle_id = :cycle AND ${inDraft}`, {
          cycle: cycle.id,
          at: ctx.now,
          today: ctx.today,
        }),
      );
    }
    if (next === 'published') {
      changes.push(
        prepare(
          ctx.db,
          `UPDATE ws_review SET published_at = :at, updated_at = :at
            WHERE cycle_id = :cycle AND final_grade IS NOT NULL AND published_at IS NULL
              AND EXISTS (SELECT 1 FROM ws_review_cycle c WHERE c.id = :cycle AND c.state = 'calibration')`,
          { cycle: cycle.id, at: ctx.now },
        ),
      );
    }
    changes.push(
      prepare(ctx.db, `UPDATE ws_review_cycle SET state = :next, updated_at = :at WHERE id = :cycle AND state = :from`, { next, at: ctx.now, cycle: cycle.id, from: cycle.state }),
      // the cycle's own UPDATE comes last, so its line and its event wait on it having moved the cycle
      activity(ctx, { entityKind: 'review_cycle', entityId: cycle.id, action: next === 'published' ? 'published' : 'advanced', summary: `Moved the cycle to ${STATE_WORDS[next]}` }, CHANGED),
    );
    await wsWrite(ctx, changes, {
      audit: audit(ctx, { action: next === 'published' ? 'review.publish' : 'review.write', resource: 'ws_review_cycle', ids: [cycle.id], basis: 'admin', fields: ['state'] }, CHANGED),
    });
    return { id: cycle.id, state: next, published: next === 'published' ? counts.graded : 0 };
  }),

  endpoint(WS_REVIEWS_ENDPOINTS['API-294'], async (ctx, { params }) => {
    const cycle = await cycleFor(ctx, params.id);
    const reviews = await wsAll<{ id: string; subject_person_id: string; manager_person_id: string | null; self_submitted_at: string | null; manager_submitted_at: string | null }>(
      ctx,
      `SELECT id, subject_person_id, manager_person_id, self_submitted_at, manager_submitted_at FROM ws_review WHERE cycle_id = :cycle ORDER BY id LIMIT ${WS_REVIEW_LIMITS.people}`,
      { cycle: cycle.id },
    );
    const ids = reviews.flatMap((r) => [r.subject_person_id, ...(r.manager_person_id === null ? [] : [r.manager_person_id])]);
    const [peopleRows, dueRows] = reviews.length === 0 ? [[], []] : await wsRead(ctx, [peopleStmt(ctx, ids), dueStmt(ctx, reviews.map((r) => r.id))]);
    const names = new Map((peopleRows ?? []).map((r) => [String(r.id), toPerson(r)]));
    const due = dueFrom(dueRows ?? []);
    const people = reviews.flatMap((r) => {
      const subject = names.get(r.subject_person_id);
      if (subject === undefined) return [];
      const manager = r.manager_person_id === null ? undefined : names.get(r.manager_person_id);
      const own = dueOf({ self_due_on: cycle.self_due_on, manager_due_on: cycle.manager_due_on }, due.get(r.id));
      return [
        {
          id: r.id,
          subject,
          manager: manager === undefined ? null : { id: manager.id, displayName: manager.displayName },
          selfSubmitted: r.self_submitted_at !== null,
          managerSubmitted: r.manager_submitted_at !== null,
          selfDueOn: own.self,
          managerDueOn: own.manager,
          selfExtended: own.self !== cycle.self_due_on,
          managerExtended: own.manager !== cycle.manager_due_on,
        },
      ];
    });
    people.sort((a, b) => a.subject.displayName.localeCompare(b.subject.displayName) || a.id.localeCompare(b.id));
    return { cycle: fullOf(cycle), counts: countsOf(cycle), people };
  }),

  endpoint(WS_REVIEWS_ENDPOINTS['API-290'], async (ctx, { params }) => {
    const cycle = await cycleFor(ctx, params.id);
    const scale = scaleOf(cycle.grade_scale_json);
    const rows = await wsAll<CalibrationRow>(
      ctx,
      `SELECT r.id, r.subject_person_id, r.manager_person_id, r.self_submitted_at, r.manager_submitted_at, r.proposed_grade, r.final_grade,
              r.proposed_potential, r.final_potential, r.promotion_recommended, r.calibration_note_ct IS NOT NULL AS has_note,
              EXISTS (SELECT 1 FROM person p WHERE p.id = r.subject_person_id AND ${activePerson('p')}) AS active
         FROM ws_review r WHERE r.cycle_id = :cycle ORDER BY r.id LIMIT ${WS_REVIEW_LIMITS.people}`,
      { cycle: cycle.id },
    );
    const ids = rows.flatMap((r) => [r.subject_person_id, ...(r.manager_person_id === null ? [] : [r.manager_person_id])]);
    const [peopleRows] = rows.length === 0 ? [[]] : await wsRead(ctx, [peopleStmt(ctx, ids)]);
    const names = new Map((peopleRows ?? []).map((r) => [String(r.id), toPerson(r)]));

    // an admin's own review is held back from them: no grade, potential or promotion, here or in any figure; and so is the
    // review of the admin behind a view-as, who would otherwise read their own row through another admin's eyes
    const own = (r: CalibrationRow): boolean => r.subject_person_id === ctx.actor.personId || viewingOwn(ctx, r.subject_person_id);
    const visible = rows.filter((r) => !own(r));
    const { distribution, rated } = distributionOf(scale, visible);

    const bandOf = new Map(scale.map((g) => [g.key, g.band]));
    const grid: WsReviewGridCell[] = BANDS.flatMap((band) => POTENTIALS.map((potential) => ({ band, potential, people: [] as WsReviewGridCell['people'] })));
    let placed = 0;
    const rowsOut: WsReviewCalibration['rows'] = [];
    for (const r of rows) {
      const subject = names.get(r.subject_person_id);
      if (subject === undefined) continue;
      const mine = own(r);
      const manager = r.manager_person_id === null ? undefined : names.get(r.manager_person_id);
      rowsOut.push({
        id: r.id,
        subject,
        manager: manager === undefined ? null : { id: manager.id, displayName: manager.displayName },
        selfSubmitted: r.self_submitted_at !== null,
        managerSubmitted: r.manager_submitted_at !== null,
        proposedGrade: mine ? null : r.proposed_grade,
        finalGrade: mine ? null : r.final_grade,
        proposedPotential: mine ? null : r.proposed_potential,
        finalPotential: mine ? null : r.final_potential,
        promotionRecommended: !mine && r.promotion_recommended === 1,
        hasNote: !mine && r.has_note === 1,
        own: mine,
      });
      if (mine) continue;
      const band = bandOf.get(r.final_grade ?? r.proposed_grade ?? '');
      const potential = r.final_potential ?? r.proposed_potential;
      const cell = band === undefined || potential === null ? undefined : grid.find((c) => c.band === band && c.potential === potential);
      if (cell !== undefined) {
        cell.people.push({ id: r.id, displayName: subject.displayName });
        placed += 1;
      }
    }
    rowsOut.sort((a, b) => a.subject.displayName.localeCompare(b.subject.displayName) || a.id.localeCompare(b.id));
    for (const cell of grid) cell.people.sort((a, b) => a.displayName.localeCompare(b.displayName));
    return {
      cycle: fullOf(cycle),
      canCalibrate: cycle.state === 'calibration',
      rows: rowsOut,
      distribution,
      rated,
      grid,
      unplaced: rowsOut.length - placed,
      // the caller's own review is left out here too: it is not theirs to grade, and the figure opens a list without it
      withoutFinal: visible.filter((r) => r.final_grade === null && r.active === 1).length,
    };
  }),

  endpoint(WS_REVIEWS_ENDPOINTS['API-291'], async (ctx, { params, body }) => {
    const cycle = await cycleFor(ctx, params.id);
    const open = body.kind === 'self' ? ['draft', 'self_review'] : ['draft', 'self_review', 'manager_review'];
    if (!open.includes(cycle.state)) throw conflict('stage_over');
    const current = body.kind === 'self' ? cycle.self_due_on : cycle.manager_due_on;
    // an extension is later than the date the cycle set, and is not already past
    if (body.dueOn < ctx.today || (current !== null && body.dueOn <= current)) throw invalid(['dueOn']);

    const ids = [...new Set(body.reviewIds)];
    const [found, dueRows] = await wsRead(ctx, [
      prepare(ctx.db, `SELECT COUNT(*) AS n FROM ws_review WHERE cycle_id = :cycle AND id IN (SELECT value FROM json_each(:ids))`, { cycle: cycle.id, ids: JSON.stringify(ids) }),
      dueStmt(ctx, ids),
    ]);
    if (Number(found?.[0]?.n) !== ids.length) throw invalid(['reviewIds']);
    // nor earlier than a date someone chosen already has: an extension never takes time away
    const extended = dueFrom(dueRows ?? []);
    const shortens = ids.some((reviewId) => {
      const own = extended.get(reviewId)?.[body.kind];
      return own !== undefined && body.dueOn <= own;
    });
    if (shortens) throw invalid(['dueOn']);

    const stage = body.kind === 'self' ? 'self review' : 'manager review';
    await wsWrite(
      ctx,
      ids.map((reviewId) => activity(ctx, { entityKind: 'review', entityId: reviewId, action: extensionAction(body.kind, body.dueOn), summary: `Extended the ${stage} due date` })),
      { audit: audit(ctx, { action: 'review.write', resource: 'ws_review', ids, basis: 'admin', fields: [body.kind === 'self' ? 'self_due' : 'manager_due'] }) },
    );
    return { updated: ids.length };
  }),

  endpoint(WS_REVIEWS_ENDPOINTS['API-292'], async (ctx) => {
    adminOnly(ctx);
    return { gradeScale: await gradeScale(ctx) };
  }),

  endpoint(WS_REVIEWS_ENDPOINTS['API-293'], async (ctx, { body }) => {
    adminOnly(ctx);
    const scale = checkedScale(body.gradeScale);
    await wsWrite(ctx, [settingStmt(ctx, 'grade_scale', scale)], {
      audit: audit(ctx, { action: 'workspace.setting', resource: 'ws_setting', ids: ['grade_scale'], basis: 'admin', fields: ['grade_scale'] }),
    });
    return { gradeScale: scale };
  }),

  endpoint(WS_REVIEWS_ENDPOINTS['API-295'], async (ctx) => {
    adminOnly(ctx);
    const [departments, everyone] = await wsRead(ctx, [
      prepare(
        ctx.db,
        `SELECT u.id, u.name, (SELECT COUNT(*) FROM person p WHERE p.department_id = u.id AND ${activePerson('p')}) AS people
           FROM org_unit u WHERE u.kind = 'department' ORDER BY u.name, u.id LIMIT 200`,
      ),
      prepare(ctx.db, `SELECT COUNT(*) AS n FROM person p WHERE ${activePerson('p')}`),
    ]);
    return {
      departments: (departments ?? []).map((d) => ({ id: String(d.id), name: String(d.name), people: Number(d.people) })),
      everyone: Number(everyone?.[0]?.n),
    };
  }),
];
