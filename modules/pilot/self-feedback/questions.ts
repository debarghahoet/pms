// The questions of self feedback, set by admins (decision P10; API-386 to API-389; paths under /api/v1/pilot). The company set applies to
// everyone; a department may have a set of its own (copied from the company's when it switches, then edited), which then replaces it for
// that department's people. Questions are never removed: a delete archives the row. Answers keep the text they were given for
// (model.ts), so none of this changes past feedback. Admins only: anyone else is FORBIDDEN.
import { PILOT_SELF_FEEDBACK_ENDPOINTS, PILOT_SF_QUESTIONS_MAX, type PilotSfDepartmentSet } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { uuid } from '@pms/platform/ids';
import { audit, endpoint, forbidden, notFound, prepare, type WsContext, wsAll, wsFirst, type WsGuard, type WsRoute, wsWrite } from '@pms/workspace';
import { asQuestions, QUESTION_TABLE as T, questionRowsOf } from './model.ts';

const refusal = (reason: string): AppError => new AppError('CONFLICT_STATE', { details: { reason }, reason: `pilot_sf_${reason}` });
const stale = (): AppError => new AppError('CONFLICT_STALE', { reason: 'version_mismatch' });

function requireAdmin(ctx: WsContext): void {
  if (!ctx.actor.isAdmin) throw forbidden('pilot_sf_questions_admin_only');
}

const unitOf = async (ctx: WsContext, id: string): Promise<{ id: string; name: string }> => {
  const unit = await wsFirst<{ id: string; name: string }>(ctx, `SELECT id, name FROM org_unit WHERE id = :id AND kind = 'department' AND archived = 0`, { id });
  if (unit === null) throw notFound('pilot_department_unknown');
  return unit;
};

const activeIn = (alias: string, set: string): string => `(SELECT COUNT(*) FROM ${T} ${alias} WHERE ${alias}.department_id IS ${set} AND ${alias}.archived = 0)`;

const writeAudit = (ctx: WsContext, ids: string[], fields: string[]) => audit(ctx, { action: 'workspace.setting', resource: T, ids, basis: 'admin', fields });

interface QuestionHead {
  id: string;
  department_id: string | null;
  version: number;
  position: number;
  archived: number;
}

export const questionsEndpoints: readonly WsRoute[] = [
  // API-386: the company set, and every department with its own set if it has one.
  endpoint(PILOT_SELF_FEEDBACK_ENDPOINTS['API-386'], async (ctx) => {
    requireAdmin(ctx);
    const [departments, rows] = await Promise.all([
      wsAll<{ id: string; name: string }>(ctx, `SELECT id, name FROM org_unit WHERE kind = 'department' AND archived = 0 ORDER BY name, id LIMIT 500`),
      wsAll<{ id: string; department_id: string | null; text: string; position: number; version: number }>(
        ctx,
        `SELECT id, department_id, text, position, version FROM ${T} WHERE archived = 0 ORDER BY position, id`,
      ),
    ]);
    const setOf = (departmentId: string | null) => asQuestions(rows.filter((r) => r.department_id === departmentId));
    return {
      company: setOf(null),
      departments: departments.map((d) => {
        const questions = setOf(d.id);
        return { department: { id: d.id, name: d.name }, own: questions.length > 0, questions };
      }),
    };
  }),

  // API-387: adds a question at the end of a set.
  endpoint(PILOT_SELF_FEEDBACK_ENDPOINTS['API-387'], async (ctx, { body }) => {
    requireAdmin(ctx);
    if (body.departmentId !== null) await unitOf(ctx, body.departmentId);
    const active = await questionRowsOf(ctx, body.departmentId);
    if (body.departmentId !== null && active.length === 0) throw refusal('uses_company_questions');
    if (active.length >= PILOT_SF_QUESTIONS_MAX) throw refusal('too_many_questions');
    const id = uuid();
    const guards: WsGuard[] = [{ ok: `${activeIn('gq', ':gDept')} < :gMax`, params: { gDept: body.departmentId, gMax: PILOT_SF_QUESTIONS_MAX }, error: () => refusal('too_many_questions') }];
    if (body.departmentId !== null) guards.push({ ok: `${activeIn('gu', ':gDept')} > 0`, params: { gDept: body.departmentId }, error: () => refusal('uses_company_questions') });
    await wsWrite(
      ctx,
      [
        prepare(
          ctx.db,
          `INSERT INTO ${T} (id, department_id, text, position, archived, created_by, updated_by, created_at, updated_at)
           VALUES (:id, :dept, :text, (SELECT COALESCE(MAX(position), 0) + 1 FROM ${T} WHERE department_id IS :dept), 0, :me, :me, :at, :at)`,
          { id, dept: body.departmentId, text: body.text, me: ctx.actor.personId, at: ctx.now },
        ),
      ],
      { audit: writeAudit(ctx, [id], ['create', 'text']), guards },
    );
    return { id, version: 1 };
  }),

  // API-388: edits a question's text, moves it one place, or deletes (archives) it.
  endpoint(PILOT_SELF_FEEDBACK_ENDPOINTS['API-388'], async (ctx, { params, body }) => {
    requireAdmin(ctx);
    const q = await wsFirst<QuestionHead>(ctx, `SELECT id, department_id, version, position, archived FROM ${T} WHERE id = :id`, { id: params.id });
    if (q === null || q.archived === 1) throw notFound('pilot_sf_question_unknown');
    if (q.version !== body.version) throw stale();
    const mine: WsGuard = { ok: `EXISTS (SELECT 1 FROM ${T} gv WHERE gv.id = :gId AND gv.version = :gVersion AND gv.archived = 0)`, params: { gId: q.id, gVersion: body.version }, error: stale };
    const stamp = { at: ctx.now, me: ctx.actor.personId, id: q.id, version: body.version };
    const versionNow = async (): Promise<number> => (await wsFirst<{ version: number }>(ctx, `SELECT version FROM ${T} WHERE id = :id`, { id: q.id }))?.version ?? body.version + 1;

    if (body.text !== undefined) {
      await wsWrite(ctx, [prepare(ctx.db, `UPDATE ${T} SET text = :text, updated_by = :me, updated_at = :at, version = version + 1 WHERE id = :id AND version = :version`, { ...stamp, text: body.text })], {
        audit: writeAudit(ctx, [q.id], ['text']),
        guards: [mine],
      });
    } else if (body.archived === true) {
      const lastOne: WsGuard = { ok: `${activeIn('ga', ':gDept')} > 1`, params: { gDept: q.department_id }, error: () => refusal('last_question') };
      if ((await questionRowsOf(ctx, q.department_id)).length <= 1) throw lastOne.error();
      await wsWrite(ctx, [prepare(ctx.db, `UPDATE ${T} SET archived = 1, updated_by = :me, updated_at = :at, version = version + 1 WHERE id = :id AND version = :version`, stamp)], {
        audit: writeAudit(ctx, [q.id], ['archived']),
        guards: [mine, lastOne],
      });
    } else {
      // a move swaps places with the neighbour, and bumps both versions
      const set = await questionRowsOf(ctx, q.department_id);
      const at = set.findIndex((r) => r.id === q.id);
      const other = set[body.move === 'up' ? at - 1 : at + 1];
      if (other === undefined) return { id: q.id, version: q.version }; // already first or last: nothing to change
      const theirs: WsGuard = { ok: `EXISTS (SELECT 1 FROM ${T} go WHERE go.id = :gOther AND go.version = :gOtherVersion AND go.archived = 0)`, params: { gOther: other.id, gOtherVersion: other.version }, error: stale };
      await wsWrite(
        ctx,
        [
          prepare(ctx.db, `UPDATE ${T} SET position = :pos, updated_by = :me, updated_at = :at, version = version + 1 WHERE id = :id AND version = :version`, { ...stamp, pos: other.position }),
          prepare(ctx.db, `UPDATE ${T} SET position = :pos, updated_by = :me, updated_at = :at, version = version + 1 WHERE id = :id AND version = :version`, { at: ctx.now, me: ctx.actor.personId, id: other.id, version: other.version, pos: q.position }),
        ],
        { audit: writeAudit(ctx, [q.id, other.id], ['position']), guards: [mine, theirs] },
      );
    }
    return { id: q.id, version: await versionNow() };
  }),

  // API-389: a department switches to a set of its own (a copy of the company's), or back to the company's.
  endpoint(PILOT_SELF_FEEDBACK_ENDPOINTS['API-389'], async (ctx, { params, body }) => {
    requireAdmin(ctx);
    const unit = await unitOf(ctx, params.id);
    const own = await questionRowsOf(ctx, unit.id);
    if (body.mode === 'own') {
      if (own.length > 0) throw refusal('has_own_questions');
      const company = await questionRowsOf(ctx, null);
      const ids = company.map(() => uuid());
      await wsWrite(
        ctx,
        company.map((c, i) =>
          prepare(
            ctx.db,
            `INSERT INTO ${T} (id, department_id, text, position, archived, created_by, updated_by, created_at, updated_at) VALUES (:id, :dept, :text, :pos, 0, :me, :me, :at, :at)`,
            { id: ids[i] as string, dept: unit.id, text: c.text, pos: i + 1, me: ctx.actor.personId, at: ctx.now },
          ),
        ),
        {
          audit: writeAudit(ctx, ids, ['mode', 'create', 'text']),
          guards: [{ ok: `${activeIn('gh', ':gDept')} = 0`, params: { gDept: unit.id }, error: () => refusal('has_own_questions') }],
        },
      );
    } else if (own.length > 0) {
      await wsWrite(
        ctx,
        [prepare(ctx.db, `UPDATE ${T} SET archived = 1, updated_by = :me, updated_at = :at, version = version + 1 WHERE department_id = :dept AND archived = 0`, { me: ctx.actor.personId, at: ctx.now, dept: unit.id })],
        { audit: writeAudit(ctx, own.map((q) => q.id), ['mode', 'archived']) },
      );
    }
    const questions = asQuestions(await questionRowsOf(ctx, unit.id));
    return { department: { id: unit.id, name: unit.name }, own: questions.length > 0, questions } satisfies PilotSfDepartmentSet;
  }),
];
