// The goals module's writes (API-201, 203 to 210, 213 and 214). Every handler loads what the id names, answers NOT_FOUND
// to a caller with no basis to read it (the same as for an id that names nothing), FORBIDDEN to one who may read it but
// not do this, and CONFLICT_STATE when the state does not allow the action. Ids, owners, levels and states from the
// body are never trusted: each is checked against the rows and the rules before anything is written.
import { WS_OKR_ENDPOINTS, WS_OKR_LIMITS } from '@pms/contracts/api';
import { uuid } from '@pms/platform/ids';
import {
  activity,
  audit,
  CHANGED,
  conflict,
  endpoint,
  forbidden,
  invalid,
  isActivePerson,
  isManagerOf,
  lineMade,
  notFound,
  prepare,
  relationTo,
  type SqlParams,
  type Stmt,
  type WsContext,
  type WsGuard,
  type WsWhen,
  wsFirst,
  wsRead,
  wsWrite,
  type WsRoute,
} from '../core/index.ts';
import {
  type Basis,
  canRead,
  canWriteDepartment,
  isEditable,
  loadObjective,
  maySelfDecide,
  type ObjectiveRow,
  writeBasis,
} from './data.ts';
import { keyResultProgress, parsePeriod, wholePercent } from './progress.ts';

const MAX_KEY_RESULTS = 20;
/** The most goals one goal's subtree is read for when its height is measured (a quarter holds at most this many). */
const SUBTREE_ROWS = 5000;
const STATUS_WORD = { on_track: 'on track', at_risk: 'at risk', off_track: 'off track' } as const;

/** The objective the id names, or NOT_FOUND for one the caller has no basis to read. */
async function readable(ctx: WsContext, id: string): Promise<ObjectiveRow> {
  const row = await loadObjective(ctx, id);
  if (row === null || !(await canRead(ctx, row))) throw notFound('objective_unknown');
  return row;
}

/** How the caller may write `row`; FORBIDDEN when they may not. */
async function writable(ctx: WsContext, row: ObjectiveRow): Promise<Basis> {
  const basis = await writeBasis(ctx, row);
  if (basis === null) throw forbidden('objective_not_writable');
  return basis;
}

/**
 * What a goal may be aligned to (its parent). The parent is any goal the caller can read that is active and in the goal's
 * quarter, at any level and in any team; reading it is enough, writing to its team is not. Then two rules keep the chain a
 * chain:
 * - no loop: the goal being moved (`child.id`, null for a new one) is not the parent nor any of the parent's ancestors,
 *   which is the same as the parent not being one of the goal's own descendants;
 * - no deeper than `WS_OKR_LIMITS.depth` levels: the parent's depth, plus the goal, plus the goal's own subtree below it.
 * Both walks are one bounded read over every state (a cancelled goal in the middle of a chain still counts), so a loop already
 * in the data ends at the cap and is refused. Refusals name `parentObjectiveId`.
 */
async function checkParent(ctx: WsContext, parentId: string, child: { id: string | null; periodKey: string }): Promise<void> {
  if (parentId === child.id) throw invalid(['parentObjectiveId']);
  const parent = await loadObjective(ctx, parentId);
  if (parent === null || !(await canRead(ctx, parent))) throw invalid(['parentObjectiveId']);
  if (parent.state !== 'active' || parent.period_key !== child.periodKey) throw invalid(['parentObjectiveId']);
  const max = WS_OKR_LIMITS.depth;
  const stmts: Stmt[] = [
    // the parent and everything above it, one row each: at most `max + 1` are read, one more than the chain may hold
    prepare(
      ctx.db,
      `WITH RECURSIVE up (id, parent_id, depth) AS (
         SELECT o.id, o.parent_objective_id, 1 FROM ws_objective o WHERE o.id = :parent
         UNION ALL
         SELECT o.id, o.parent_objective_id, up.depth + 1 FROM ws_objective o JOIN up ON o.id = up.parent_id WHERE up.depth <= :max
       )
       SELECT id, depth FROM up ORDER BY depth LIMIT :rows`,
      { parent: parentId, max, rows: max + 1 },
    ),
  ];
  if (child.id !== null) {
    // the goal and its aligned goals, at any depth: only the deepest level is wanted, so the read is capped by depth and by rows
    stmts.push(
      prepare(
        ctx.db,
        `WITH RECURSIVE down (id, depth) AS (
           SELECT :child, 1
           UNION ALL
           SELECT o.id, down.depth + 1 FROM ws_objective o JOIN down ON o.parent_objective_id = down.id WHERE down.depth < :max
           LIMIT :rows
         )
         SELECT COALESCE(MAX(depth), 1) AS height FROM down`,
        { child: child.id, max, rows: SUBTREE_ROWS },
      ),
    );
  }
  const [above, below] = await wsRead(ctx, stmts);
  const chain = above ?? [];
  if (chain.some((row) => row.id === child.id)) throw invalid(['parentObjectiveId']);
  const height = Number(below?.[0]?.height ?? 0) + (child.id === null ? 1 : 0);
  if (chain.length + height > max) throw invalid(['parentObjectiveId']);
}

/**
 * An individual objective's weight may not take its owner's quarter past 100 (cancelled goals do not count; `exceptId` is
 * the goal being changed). A guard of the write, so the total is added up in the write's own transaction: two saves at
 * the same moment cannot both pass. Refused with the same answer the old check gave.
 */
const weightGuard = (ownerId: string, periodKey: string, weight: number, exceptId: string | null): WsGuard => ({
  ok: `:wWeight + COALESCE((SELECT SUM(o.weight) FROM ws_objective o
         WHERE o.owner_person_id = :wOwner AND o.period_key = :wPeriod AND o.level = 'individual' AND o.state <> 'cancelled' AND o.id <> :wExcept), 0) <= 100`,
  params: { wWeight: weight, wOwner: ownerId, wPeriod: periodKey, wExcept: exceptId ?? '' },
  error: () => invalid(['weight']),
});

/** A goal holds at most `MAX_KEY_RESULTS` active key results; counted by the write that adds one. */
const keyResultRoomGuard = (objectiveId: string): WsGuard => ({
  ok: `(SELECT COUNT(*) FROM ws_key_result k WHERE k.objective_id = :kObjective AND k.state = 'active') < :kMax`,
  params: { kObjective: objectiveId, kMax: MAX_KEY_RESULTS },
  error: () => conflict('too_many_key_results'),
});

const objectiveAudit = (ctx: WsContext, row: Pick<ObjectiveRow, 'id' | 'owner_person_id'>, basis: Basis, fields: readonly string[], when?: WsWhen): Stmt[] =>
  audit(ctx, { action: 'objective.write', resource: 'ws_objective', ids: [row.id], subjectPersonId: row.owner_person_id, basis, fields }, when);

const note = (ctx: WsContext, row: Pick<ObjectiveRow, 'id'>, action: string, summary: string, when?: WsWhen): Stmt =>
  activity(ctx, { entityKind: 'objective', entityId: row.id, action, summary }, when);

const touch = (ctx: WsContext, id: string): Stmt => prepare(ctx.db, `UPDATE ws_objective SET updated_at = :at WHERE id = :id`, { at: ctx.now, id });

/** A key result, with the columns its writes read. */
interface KeyResultRow {
  readonly id: string;
  readonly objective_id: string;
  readonly title: string;
  readonly metric: 'number' | 'percent' | 'currency' | 'boolean';
  readonly unit: string | null;
  readonly start_value: number;
  readonly target_value: number;
  readonly current_value: number;
  readonly weight: number;
  readonly owner_person_id: string;
  readonly due_on: string | null;
  readonly state: 'active' | 'cancelled';
}

async function loadKeyResult(ctx: WsContext, id: string): Promise<KeyResultRow> {
  const kr = await wsFirst<KeyResultRow>(
    ctx,
    `SELECT k.id, k.objective_id, k.title, k.metric, k.unit, k.start_value, k.target_value, k.current_value, k.weight, k.owner_person_id, k.due_on, k.state
       FROM ws_key_result k WHERE k.id = :id`,
    { id },
  );
  if (kr === null) throw notFound('key_result_unknown');
  return kr;
}

/** The key result and its objective for an edit: readable, writable by the caller, editable now, and not removed. */
async function editableKeyResult(ctx: WsContext, id: string): Promise<{ kr: KeyResultRow; objective: ObjectiveRow; basis: Basis }> {
  const kr = await loadKeyResult(ctx, id);
  const objective = await readable(ctx, kr.objective_id);
  const basis = await writable(ctx, objective);
  if (kr.state !== 'active') throw notFound('key_result_removed');
  if (!isEditable(objective)) throw conflict('objective_not_editable');
  return { kr, objective, basis };
}

const trimmedUnit = (unit: string | null | undefined): string | null => (unit === undefined || unit === null || unit.trim() === '' ? null : unit.trim());

const keyResultAudit = (ctx: WsContext, objective: ObjectiveRow, krId: string, basis: Basis, fields: readonly string[]): Stmt[] =>
  audit(ctx, { action: 'key_result.write', resource: 'ws_key_result', ids: [krId], subjectPersonId: objective.owner_person_id, basis, fields });

export const writeEndpoints: readonly WsRoute[] = [
  endpoint(WS_OKR_ENDPOINTS['API-201'], async (ctx, { body }) => {
    const me = ctx.actor.personId;
    const period = parsePeriod(body.periodKey);
    if (period === null) throw invalid(['periodKey']);
    let ownerId = me;
    let orgUnitId: string | null = null;
    let basis: Basis = ctx.actor.isAdmin ? 'admin' : 'self';

    if (body.level === 'company') {
      if (!ctx.actor.isAdmin) throw forbidden('company_objective_admin_only');
    } else if (body.level === 'department') {
      if (body.orgUnitId === undefined) throw invalid(['orgUnitId']);
      const unit = await wsFirst<{ id: string }>(ctx, `SELECT u.id FROM org_unit u WHERE u.id = :id AND u.kind = 'department' AND u.archived = 0`, { id: body.orgUnitId });
      if (unit === null) throw invalid(['orgUnitId']);
      if (!ctx.actor.isAdmin) {
        if (!(await canWriteDepartment(ctx, unit.id))) throw forbidden('department_objective_not_allowed');
        basis = 'manager';
      }
      orgUnitId = unit.id;
    } else if (body.ownerPersonId !== undefined && body.ownerPersonId !== me) {
      const rel = await relationTo(ctx, body.ownerPersonId);
      if (!rel.manager && !rel.admin) throw forbidden('assign_not_allowed');
      if (!(await isActivePerson(ctx, body.ownerPersonId))) throw invalid(['ownerPersonId']);
      ownerId = body.ownerPersonId;
      basis = rel.admin && !rel.manager ? 'admin' : 'manager';
    }
    if (body.level !== 'individual' && body.weight !== undefined && body.weight !== 0) throw invalid(['weight']);
    if (body.level !== 'individual' && body.ownerPersonId !== undefined && body.ownerPersonId !== me) throw invalid(['ownerPersonId']);
    if (body.parentObjectiveId !== undefined && body.parentObjectiveId !== null) {
      await checkParent(ctx, body.parentObjectiveId, { id: null, periodKey: body.periodKey });
    }
    const weight = body.level === 'individual' ? (body.weight ?? 0) : 0;

    // an owner's own goal waits for approval; one made for a person by their managers or an admin is live at once
    const needsApproval = body.level === 'individual' && ownerId === me;
    if (needsApproval) basis = 'self';
    const id = uuid();
    await wsWrite(
      ctx,
      [
        prepare(
          ctx.db,
          `INSERT INTO ws_objective (id, level, org_unit_id, owner_person_id, parent_objective_id, title, description, period_key, period_from, period_to,
             state, status, weight, approval_state, created_by_person_id, created_at, updated_at)
           VALUES (:id, :level, :unit, :owner, :parent, :title, :description, :period, :from, :to, :state, 'on_track', :weight, :approval, :me, :at, :at)`,
          {
            id,
            level: body.level,
            unit: orgUnitId,
            owner: ownerId,
            parent: body.parentObjectiveId ?? null,
            title: body.title,
            description: body.description ?? '',
            period: period.key,
            from: period.from,
            to: period.to,
            state: needsApproval ? 'draft' : 'active',
            weight,
            approval: needsApproval ? 'draft' : 'not_required',
            me,
            at: ctx.now,
          },
        ),
        note(ctx, { id }, 'created', needsApproval ? 'Created this objective as a draft' : 'Created this objective'),
      ],
      { audit: objectiveAudit(ctx, { id, owner_person_id: ownerId }, basis, ['create']), guards: weight > 0 ? [weightGuard(ownerId, body.periodKey, weight, null)] : [] },
    );
    return { id };
  }),

  endpoint(WS_OKR_ENDPOINTS['API-203'], async (ctx, { params, body }) => {
    const row = await readable(ctx, params.id);
    const basis = await writable(ctx, row);
    if (!isEditable(row)) throw conflict(row.approval_state === 'submitted' ? 'objective_waiting_for_decision' : 'objective_not_editable');
    const sets = ['updated_at = :at'];
    const values: Record<string, string | number | null> = { id: row.id, at: ctx.now };
    const fields: string[] = [];
    const lines: string[] = [];
    const guards: WsGuard[] = [];
    if (body.title !== undefined && body.title !== row.title) {
      sets.push('title = :title');
      values.title = body.title;
      fields.push('title');
      lines.push('title');
    }
    if (body.description !== undefined && body.description !== row.description) {
      sets.push('description = :description');
      values.description = body.description;
      fields.push('description');
      lines.push('description');
    }
    if (body.parentObjectiveId !== undefined && body.parentObjectiveId !== row.parent_objective_id) {
      if (body.parentObjectiveId !== null) {
        await checkParent(ctx, body.parentObjectiveId, { id: row.id, periodKey: row.period_key });
      }
      sets.push('parent_objective_id = :parent');
      values.parent = body.parentObjectiveId;
      fields.push('parent_objective_id');
      lines.push('alignment');
    }
    if (body.weight !== undefined && body.weight !== row.weight) {
      if (row.level !== 'individual') throw invalid(['weight']);
      guards.push(weightGuard(row.owner_person_id, row.period_key, body.weight, row.id));
      sets.push('weight = :weight');
      values.weight = body.weight;
      fields.push('weight');
      lines.push(`weight (now ${body.weight}%)`);
    }
    if (body.status !== undefined && body.status !== row.status) {
      sets.push('status = :status');
      values.status = body.status;
      fields.push('status');
      lines.push(`status (now ${STATUS_WORD[body.status]})`);
    }
    if (fields.length > 0) {
      await wsWrite(
        ctx,
        [
          prepare(ctx.db, `UPDATE ws_objective SET ${sets.join(', ')} WHERE id = :id`, values as SqlParams),
          note(ctx, row, body.status !== undefined && fields.length === 1 && fields[0] === 'status' ? 'status_changed' : 'edited', `Changed the ${lines.join(', ')}`),
        ],
        { audit: objectiveAudit(ctx, row, basis, fields), guards },
      );
    }
    return { id: row.id };
  }),

  endpoint(WS_OKR_ENDPOINTS['API-204'], async (ctx, { params }) => {
    const row = await readable(ctx, params.id);
    if (row.level !== 'individual' || row.owner_person_id !== ctx.actor.personId) throw forbidden('objective_not_owner');
    if (row.state !== 'draft' || !['draft', 'returned'].includes(row.approval_state)) throw conflict('objective_not_submittable');
    await wsWrite(
      ctx,
      [
        // the UPDATE repeats the state read above, so a draft another request has just submitted (or withdrawn) is not submitted twice
        prepare(ctx.db, `UPDATE ws_objective SET approval_state = 'submitted', submitted_at = :at, updated_at = :at WHERE id = :id AND state = 'draft' AND approval_state IN ('draft', 'returned')`, {
          at: ctx.now,
          id: row.id,
        }),
        note(ctx, row, 'submitted', 'Submitted it for approval', CHANGED),
      ],
      { audit: objectiveAudit(ctx, row, 'self', ['approval_state'], CHANGED) },
    );
    return { id: row.id };
  }),

  endpoint(WS_OKR_ENDPOINTS['API-205'], async (ctx, { params, body }) => {
    const row = await readable(ctx, params.id);
    const me = ctx.actor.personId;
    const byManager = !ctx.actor.isAdmin && (await isManagerOf(ctx, me, row.owner_person_id));
    if (!ctx.actor.isAdmin && !byManager) throw forbidden('objective_not_approver');
    // an admin decides on their own goal only when nobody else could (the bootstrap admin, alone at first)
    if (row.owner_person_id === me && !(await maySelfDecide(ctx))) throw forbidden('objective_own_decision');
    if (row.level !== 'individual' || row.state !== 'draft' || row.approval_state !== 'submitted') throw conflict('objective_not_waiting');
    const decisionNote = body.note === undefined || body.note === '' ? null : body.note;
    if (body.decision === 'return' && decisionNote === null) throw invalid(['note']);
    const approving = body.decision === 'approve';
    await wsWrite(
      ctx,
      [
        prepare(
          ctx.db,
          `UPDATE ws_objective SET state = :state, approval_state = :approval, decided_by_person_id = :me, decided_at = :at, decision_note = :note, updated_at = :at
            WHERE id = :id AND level = 'individual' AND state = 'draft' AND approval_state = 'submitted'`,
          // the note is for the owner to act on, so only a return keeps it; an approved goal is read by everyone
          { state: approving ? 'active' : 'draft', approval: approving ? 'approved' : 'returned', me, at: ctx.now, note: approving ? null : decisionNote, id: row.id },
        ),
        note(ctx, row, approving ? 'approved' : 'returned', approving ? 'Approved it' : 'Returned it with a note for the owner to change', CHANGED),
      ],
      { audit: objectiveAudit(ctx, row, ctx.actor.isAdmin ? 'admin' : 'manager', approving ? ['state', 'approval_state'] : ['state', 'approval_state', 'decision_note'], CHANGED) },
    );
    return { id: row.id };
  }),

  endpoint(WS_OKR_ENDPOINTS['API-206'], async (ctx, { params, body }) => {
    const row = await readable(ctx, params.id);
    const basis = await writable(ctx, row);
    // a draft is withdrawn by its owner only: an approver decides on a submitted one (approve, or return with a note)
    if (row.state === 'draft' && row.owner_person_id !== ctx.actor.personId) throw forbidden('objective_not_owner');
    const allowed: Readonly<Record<string, readonly string[]>> = { active: ['closed', 'cancelled'], closed: ['active', 'cancelled'], draft: ['cancelled'] };
    if (!(allowed[row.state]?.includes(body.state) ?? false)) throw conflict('objective_state_change_not_allowed');
    const words = { active: 'Reopened it', closed: 'Closed it', cancelled: 'Cancelled it' } as const;
    await wsWrite(
      ctx,
      [
        prepare(ctx.db, `UPDATE ws_objective SET state = :state, updated_at = :at WHERE id = :id AND state = :from`, { state: body.state, at: ctx.now, id: row.id, from: row.state }),
        note(ctx, row, body.state === 'active' ? 'reopened' : body.state, words[body.state], CHANGED),
      ],
      { audit: objectiveAudit(ctx, row, basis, ['state'], CHANGED) },
    );
    return { id: row.id };
  }),

  endpoint(WS_OKR_ENDPOINTS['API-207'], async (ctx, { params, body }) => {
    const row = await readable(ctx, params.id);
    const basis = await writable(ctx, row);
    if (!isEditable(row)) throw conflict('objective_not_editable');
    const isBoolean = body.metric === 'boolean';
    const start = isBoolean ? 0 : (body.startValue ?? 0);
    const target = isBoolean ? 1000 : body.targetValue;
    if (target === undefined || target === start) throw invalid(['targetValue']);
    const ownerId = body.ownerPersonId ?? row.owner_person_id;
    if (!(await isActivePerson(ctx, ownerId))) throw invalid(['ownerPersonId']);
    const id = uuid();
    await wsWrite(
      ctx,
      [
        prepare(
          ctx.db,
          `INSERT INTO ws_key_result (id, objective_id, title, metric, unit, start_value, target_value, current_value, weight, owner_person_id, due_on, ordinal, state, created_at, updated_at)
           VALUES (:id, :objective, :title, :metric, :unit, :start, :target, :start, :weight, :owner, :due, COALESCE((SELECT MAX(ordinal) + 1 FROM ws_key_result WHERE objective_id = :objective), 0), 'active', :at, :at)`,
          {
            id,
            objective: row.id,
            title: body.title,
            metric: body.metric,
            unit: isBoolean ? null : trimmedUnit(body.unit),
            start,
            target,
            weight: body.weight ?? 1000,
            owner: ownerId,
            due: body.dueOn ?? null,
            at: ctx.now,
          },
        ),
        touch(ctx, row.id),
        note(ctx, row, 'key_result_added', `Added the key result "${body.title}"`),
      ],
      { audit: keyResultAudit(ctx, row, id, basis, ['create']), guards: [keyResultRoomGuard(row.id)] },
    );
    return { id };
  }),

  endpoint(WS_OKR_ENDPOINTS['API-208'], async (ctx, { params, body }) => {
    const { kr, objective, basis } = await editableKeyResult(ctx, params.id);
    const sets = ['updated_at = :at'];
    const values: Record<string, string | number | null> = { id: kr.id, at: ctx.now };
    const fields: string[] = [];
    if (body.title !== undefined) {
      sets.push('title = :title');
      values.title = body.title;
      fields.push('title');
    }
    if (body.unit !== undefined && kr.metric !== 'boolean') {
      sets.push('unit = :unit');
      values.unit = trimmedUnit(body.unit);
      fields.push('unit');
    }
    if (body.startValue !== undefined || body.targetValue !== undefined) {
      if (kr.metric === 'boolean') throw invalid(['startValue', 'targetValue']);
      const start = body.startValue ?? kr.start_value;
      const target = body.targetValue ?? kr.target_value;
      if (start === target) throw invalid(['targetValue']);
      sets.push('start_value = :start', 'target_value = :target');
      values.start = start;
      values.target = target;
      fields.push('start_value', 'target_value');
    }
    if (body.weight !== undefined) {
      sets.push('weight = :weight');
      values.weight = body.weight;
      fields.push('weight');
    }
    if (body.ownerPersonId !== undefined) {
      if (!(await isActivePerson(ctx, body.ownerPersonId))) throw invalid(['ownerPersonId']);
      sets.push('owner_person_id = :owner');
      values.owner = body.ownerPersonId;
      fields.push('owner_person_id');
    }
    if (body.dueOn !== undefined) {
      sets.push('due_on = :due');
      values.due = body.dueOn;
      fields.push('due_on');
    }
    if (fields.length > 0) {
      await wsWrite(
        ctx,
        [
          prepare(ctx.db, `UPDATE ws_key_result SET ${sets.join(', ')} WHERE id = :id`, values as SqlParams),
          touch(ctx, objective.id),
          note(ctx, objective, 'key_result_edited', `Changed the key result "${body.title ?? kr.title}"`),
        ],
        { audit: keyResultAudit(ctx, objective, kr.id, basis, fields) },
      );
    }
    return { id: kr.id };
  }),

  endpoint(WS_OKR_ENDPOINTS['API-209'], async (ctx, { params }) => {
    const { kr, objective, basis } = await editableKeyResult(ctx, params.id);
    // the key result's own UPDATE comes first, then its line; the objective's touch and the event wait on the line, so a key
    // result another request has just removed is not removed twice
    const lineId = uuid();
    const removed = lineMade(lineId);
    await wsWrite(
      ctx,
      [
        prepare(ctx.db, `UPDATE ws_key_result SET state = 'cancelled', updated_at = :at WHERE id = :id AND state = 'active'`, { at: ctx.now, id: kr.id }),
        activity(ctx, { id: lineId, entityKind: 'objective', entityId: objective.id, action: 'key_result_removed', summary: `Removed the key result "${kr.title}"` }, CHANGED),
        prepare(ctx.db, `UPDATE ws_objective SET updated_at = :at WHERE id = :id AND ${removed.sql}`, { at: ctx.now, id: objective.id, ...removed.params }),
      ],
      { audit: audit(ctx, { action: 'key_result.write', resource: 'ws_key_result', ids: [kr.id], subjectPersonId: objective.owner_person_id, basis, fields: ['state'] }, removed) },
    );
    return { id: kr.id };
  }),

  endpoint(WS_OKR_ENDPOINTS['API-210'], async (ctx, { params, body }) => {
    const me = ctx.actor.personId;
    const kr = await loadKeyResult(ctx, params.id);
    const objective = await readable(ctx, kr.objective_id);
    const rel = await relationTo(ctx, objective.owner_person_id);
    if (kr.owner_person_id !== me && !rel.any) throw forbidden('key_result_not_updatable');
    if (kr.state !== 'active') throw notFound('key_result_removed');
    if (objective.state !== 'active') throw conflict('objective_not_active');
    if (kr.metric === 'boolean' && body.value !== 0 && body.value !== 1000) throw invalid(['value']);
    const percent = wholePercent(keyResultProgress({ metric: kr.metric, start: kr.start_value, target: kr.target_value, current: body.value }));
    await wsWrite(
      ctx,
      [
        prepare(ctx.db, `INSERT INTO ws_kr_update (id, key_result_id, value, status, note, author_person_id, created_at) VALUES (:id, :kr, :value, :status, :note, :me, :at)`, {
          id: uuid(),
          kr: kr.id,
          value: body.value,
          status: body.status,
          note: body.note ?? '',
          me,
          at: ctx.now,
        }),
        prepare(ctx.db, `UPDATE ws_key_result SET current_value = :value, updated_at = :at WHERE id = :id`, { value: body.value, at: ctx.now, id: kr.id }),
        // the objective's status follows its key results: the worst of each one's latest update
        prepare(
          ctx.db,
          `UPDATE ws_objective SET updated_at = :at, status = COALESCE((
             SELECT CASE MAX(CASE u.status WHEN 'off_track' THEN 3 WHEN 'at_risk' THEN 2 ELSE 1 END) WHEN 3 THEN 'off_track' WHEN 2 THEN 'at_risk' ELSE 'on_track' END
               FROM ws_kr_update u JOIN ws_key_result k ON k.id = u.key_result_id
              WHERE k.objective_id = :objective AND k.state = 'active'
                AND u.id = (SELECT u2.id FROM ws_kr_update u2 WHERE u2.key_result_id = k.id ORDER BY u2.created_at DESC, u2.rowid DESC LIMIT 1)), status)
            WHERE id = :objective`,
          { at: ctx.now, objective: objective.id },
        ),
        note(ctx, objective, 'progress_updated', `Updated "${kr.title}" to ${percent}% and marked it ${STATUS_WORD[body.status]}`),
      ],
      { audit: keyResultAudit(ctx, objective, kr.id, rel.admin && !rel.self && !rel.manager ? 'admin' : rel.manager ? 'manager' : 'self', ['current_value', 'status']) },
    );
    return { id: kr.id };
  }),

  endpoint(WS_OKR_ENDPOINTS['API-213'], async (ctx, { params, body }) => {
    const row = await readable(ctx, params.id);
    const id = uuid();
    await wsWrite(
      ctx,
      [prepare(ctx.db, `INSERT INTO ws_comment (id, entity_kind, entity_id, author_person_id, body, created_at) VALUES (:id, 'objective', :objective, :me, :body, :at)`, {
        id,
        objective: row.id,
        me: ctx.actor.personId,
        body: body.body,
        at: ctx.now,
      })],
      { audit: audit(ctx, { action: 'objective.write', resource: 'ws_comment', ids: [id], subjectPersonId: row.owner_person_id, fields: ['comment'] }) },
    );
    return { id };
  }),

  endpoint(WS_OKR_ENDPOINTS['API-214'], async (ctx, { params }) => {
    const comment = await wsFirst<{ id: string; entity_id: string; author_person_id: string }>(
      ctx,
      `SELECT c.id, c.entity_id, c.author_person_id FROM ws_comment c WHERE c.id = :id AND c.entity_kind = 'objective' AND c.deleted_at IS NULL`,
      { id: params.id },
    );
    if (comment === null) throw notFound('comment_unknown');
    const row = await readable(ctx, comment.entity_id);
    if (comment.author_person_id !== ctx.actor.personId) throw forbidden('comment_not_author');
    await wsWrite(ctx, [prepare(ctx.db, `UPDATE ws_comment SET deleted_at = :at WHERE id = :id AND deleted_at IS NULL`, { at: ctx.now, id: comment.id })], {
      audit: audit(ctx, { action: 'objective.write', resource: 'ws_comment', ids: [comment.id], subjectPersonId: row.owner_person_id, fields: ['deleted_at'] }, CHANGED),
    });
    return { id: comment.id };
  }),
];
