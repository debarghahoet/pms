// The goals module's reads of its own tables: the columns an objective is read with, who may read and write one, and
// the progress of a quarter's objectives. Authorisation lives here once, so every endpoint asks the same questions:
//
// - Read: everyone signed in reads every objective that is not private. A private one is a draft, or a cancelled one
//   that was never approved. Its owner and creator read it, and while it is submitted so do the approvers: an admin, and
//   anyone up the owner's manager chain.
// - Write: company, an admin; department, an admin, the head of the department, or a manager with reports in it (any
//   depth), or anyone who heads a unit above it; individual, the owner, anyone up the owner's manager chain, or an admin.
// - Align: a goal may be aligned to any goal the caller can read that is active and in its quarter, at any level and in
//   any team; reading the parent is all it takes, writing to the parent's team is not.
import type { WsOkrObjectiveSummary } from '@pms/contracts/api';
import {
  activePerson,
  isManagerOf,
  managerChain,
  prepare,
  REPORTS_OF_ME_SQL,
  type Stmt,
  wsAll,
  type WsContext,
  wsFirst,
  wsRead,
  type WsRow,
} from '../core/index.ts';
import { computeProgress, wholePercent } from './progress.ts';

/** A private objective: a draft, or a cancelled one that never got approved (a withdrawn draft stays its owner's). */
export const PRIVATE_SQL = `(o.state = 'draft' OR (o.state = 'cancelled' AND o.approval_state IN ('draft','submitted','returned')))`;

/** The rows the caller may read, as a WHERE term. Binds `:me`, `:today` and `:admin` (1 or 0). */
export const READ_GATE_SQL = `(NOT ${PRIVATE_SQL} OR o.owner_person_id = :me OR o.created_by_person_id = :me
  OR (o.state = 'draft' AND o.approval_state = 'submitted' AND (:admin = 1 OR o.owner_person_id IN ${REPORTS_OF_ME_SQL})))`;

export const OBJECTIVE_COLUMNS = `o.id, o.level, o.org_unit_id, u.name AS org_unit_name, o.owner_person_id, ow.display_name AS owner_name,
  o.parent_objective_id, o.title, o.description, o.period_key, o.period_from, o.period_to, o.state, o.status, o.weight, o.approval_state,
  o.submitted_at, o.decided_by_person_id, de.display_name AS decided_by_name, o.decided_at, o.decision_note,
  o.created_by_person_id, cr.display_name AS created_by_name, o.created_at, o.updated_at,
  CASE WHEN o.level = 'company' THEN NULL ELSE COALESCE(u.id, od.id) END AS team_id,
  CASE WHEN o.level = 'company' THEN NULL ELSE COALESCE(u.name, od.name) END AS team_name`;

export const OBJECTIVE_FROM = `ws_objective o JOIN person ow ON ow.id = o.owner_person_id JOIN person cr ON cr.id = o.created_by_person_id
  LEFT JOIN person de ON de.id = o.decided_by_person_id LEFT JOIN org_unit u ON u.id = o.org_unit_id
  LEFT JOIN org_unit od ON od.id = ow.department_id`;

export interface ObjectiveRow {
  readonly id: string;
  readonly level: 'company' | 'department' | 'individual';
  readonly org_unit_id: string | null;
  readonly org_unit_name: string | null;
  readonly team_id: string | null;
  readonly team_name: string | null;
  readonly owner_person_id: string;
  readonly owner_name: string;
  readonly parent_objective_id: string | null;
  readonly title: string;
  readonly description: string;
  readonly period_key: string;
  readonly period_from: string;
  readonly period_to: string;
  readonly state: 'draft' | 'active' | 'closed' | 'cancelled';
  readonly status: 'on_track' | 'at_risk' | 'off_track';
  readonly weight: number;
  readonly approval_state: 'not_required' | 'draft' | 'submitted' | 'approved' | 'returned';
  readonly submitted_at: string | null;
  readonly decided_by_person_id: string | null;
  readonly decided_by_name: string | null;
  readonly decided_at: string | null;
  readonly decision_note: string | null;
  readonly created_by_person_id: string;
  readonly created_by_name: string;
  readonly created_at: string;
  readonly updated_at: string;
}

/** The objective with this id, whoever may read it, or null. Check `canRead` before using it. */
export async function loadObjective(ctx: WsContext, id: string): Promise<ObjectiveRow | null> {
  return wsFirst<ObjectiveRow>(ctx, `SELECT ${OBJECTIVE_COLUMNS} FROM ${OBJECTIVE_FROM} WHERE o.id = :id`, { id });
}

/** Whether the caller may read `row` at all: the rule at the top of this file, for one row. */
export async function canRead(ctx: WsContext, row: ObjectiveRow): Promise<boolean> {
  const hidden = row.state === 'draft' || (row.state === 'cancelled' && ['draft', 'submitted', 'returned'].includes(row.approval_state));
  if (!hidden) return true;
  if (row.owner_person_id === ctx.actor.personId || row.created_by_person_id === ctx.actor.personId) return true;
  if (!(row.state === 'draft' && row.approval_state === 'submitted')) return false;
  return ctx.actor.isAdmin || (await isManagerOf(ctx, ctx.actor.personId, row.owner_person_id));
}

/** How far down the units a head's reach goes; a deeper tree, or a loop, ends here. */
const UNIT_DEPTH = 10;

/**
 * SQL: the ids of the units the caller heads today and every unit under them, as a subquery. Binds `:me` and `:today`.
 * A person who heads a unit heads the units that sit under it too.
 */
export const HEADED_UNITS_SQL = `(WITH RECURSIVE headed (id, depth) AS (
    SELECT h.org_unit_id, 0 FROM org_unit_head h
     WHERE h.head_person_id = :me AND h.valid_from <= :today AND (h.valid_to IS NULL OR h.valid_to > :today)
    UNION
    SELECT o.id, headed.depth + 1 FROM org_unit o JOIN headed ON o.parent_id = headed.id WHERE headed.depth < ${UNIT_DEPTH}
  ) SELECT id FROM headed)`;

/**
 * Whether the caller may write `unitId`'s goals: they head it or a unit above it, or they manage people in it (any
 * depth). Their own department's goals only, never another's. Admins are checked by the caller.
 */
export async function canWriteDepartment(ctx: WsContext, unitId: string): Promise<boolean> {
  return (
    (await wsFirst<{ hit: number }>(
      ctx,
      `SELECT 1 AS hit FROM org_unit u WHERE u.id = :unit AND u.kind = 'department' AND (
         u.id IN ${HEADED_UNITS_SQL}
         OR EXISTS (SELECT 1 FROM person p WHERE p.department_id = u.id AND p.id IN ${REPORTS_OF_ME_SQL}))`,
      { unit: unitId, me: ctx.actor.personId, today: ctx.today },
    )) !== null
  );
}

export type Basis = 'self' | 'manager' | 'admin';

/** How the caller may write `row`, or null when they may not (they may still read it). */
export async function writeBasis(ctx: WsContext, row: ObjectiveRow): Promise<Basis | null> {
  const me = ctx.actor.personId;
  if (row.level === 'company') return ctx.actor.isAdmin ? 'admin' : null;
  if (row.level === 'department') {
    if (ctx.actor.isAdmin) return 'admin';
    return row.org_unit_id !== null && (await canWriteDepartment(ctx, row.org_unit_id)) ? 'manager' : null;
  }
  if (row.owner_person_id === me) return 'self';
  if (ctx.actor.isAdmin) return 'admin';
  return (await isManagerOf(ctx, me, row.owner_person_id)) ? 'manager' : null;
}

/**
 * Whether the caller may approve or return their own objective: only an admin, and only when nobody else could decide
 * on it, that is with no active person up their manager chain and no other active admin. The bootstrap admin, alone at
 * first, can still have their goals approved; once there is a manager or a second admin, it is someone else's to decide.
 */
export async function maySelfDecide(ctx: WsContext): Promise<boolean> {
  if (!ctx.actor.isAdmin) return false;
  // anyone above them who is still here can decide (a manager who left does not count, but one above them does)
  const above = await managerChain(ctx, ctx.actor.personId);
  const other = await wsFirst<{ hit: number }>(
    ctx,
    `SELECT 1 AS hit WHERE EXISTS (SELECT 1 FROM person p WHERE p.id IN (SELECT value FROM json_each(:above)) AND ${activePerson('p')})
        OR EXISTS (SELECT 1 FROM role_grant g JOIN person p ON p.id = g.person_id
                    WHERE g.role = 'hr_admin' AND g.state = 'active' AND g.valid_from <= :today AND (g.valid_to IS NULL OR g.valid_to >= :today)
                      AND g.person_id <> :me AND ${activePerson('p')})`,
    { above: JSON.stringify(above), me: ctx.actor.personId, today: ctx.today },
  );
  return other === null;
}

/** Whether the objective's content may be edited now: a draft that is not waiting for a decision, or an active one. */
export function isEditable(row: ObjectiveRow): boolean {
  return (row.state === 'draft' && row.approval_state !== 'submitted') || row.state === 'active';
}

// --- progress -------------------------------------------------------------------------------------------------------

/** At most this many objectives and key results of a quarter are read for its progress figures. */
const UNIVERSE_OBJECTIVES = 5000;
const UNIVERSE_KEY_RESULTS = 20000;

/** The two statements that read a quarter's objectives and active key results, for `progressOf`. */
export function universeStmts(ctx: WsContext, periodKey: string): [Stmt, Stmt] {
  return [
    prepare(
      ctx.db,
      `SELECT o.id, o.parent_objective_id, o.state FROM ws_objective o WHERE o.period_key = :period AND o.state <> 'cancelled' LIMIT ${UNIVERSE_OBJECTIVES}`,
      { period: periodKey },
    ),
    prepare(
      ctx.db,
      `SELECT k.objective_id, k.metric, k.start_value, k.target_value, k.current_value, k.weight
         FROM ws_key_result k JOIN ws_objective o ON o.id = k.objective_id
        WHERE o.period_key = :period AND o.state <> 'cancelled' AND k.state = 'active' LIMIT ${UNIVERSE_KEY_RESULTS}`,
      { period: periodKey },
    ),
  ];
}

export interface Universe {
  readonly progress: Map<string, number>;
  /** How many active key results each objective has. */
  readonly keyResults: Map<string, number>;
  /** How many active or closed aligned goals each has. */
  readonly children: Map<string, number>;
}

/** Progress, key result and child counts from the rows `universeStmts` read. */
export function toUniverse(objectives: readonly WsRow[], keyResults: readonly WsRow[]): Universe {
  const objs = objectives.map((r) => ({ id: String(r.id), parentId: r.parent_objective_id === null ? null : String(r.parent_objective_id), state: String(r.state) }));
  const krs = keyResults.map((r) => ({
    objectiveId: String(r.objective_id),
    metric: String(r.metric),
    start: Number(r.start_value),
    target: Number(r.target_value),
    current: Number(r.current_value),
    weight: Number(r.weight),
  }));
  const counted = new Map<string, number>();
  for (const kr of krs) counted.set(kr.objectiveId, (counted.get(kr.objectiveId) ?? 0) + 1);
  const children = new Map<string, number>();
  for (const o of objs) {
    if (o.parentId !== null && (o.state === 'active' || o.state === 'closed')) children.set(o.parentId, (children.get(o.parentId) ?? 0) + 1);
  }
  return { progress: computeProgress(objs, krs), keyResults: counted, children };
}

/** One quarter's universe, as its own read. */
export async function loadUniverse(ctx: WsContext, periodKey: string): Promise<Universe> {
  const [objectives, keyResults] = await wsRead(ctx, universeStmts(ctx, periodKey));
  return toUniverse(objectives ?? [], keyResults ?? []);
}

/** An objective as the contract's summary, with the figures from its quarter's universe. */
export function toSummary(row: ObjectiveRow | WsRow, universe: Universe): WsOkrObjectiveSummary {
  const r = row as unknown as ObjectiveRow;
  return {
    id: r.id,
    level: r.level,
    orgUnit: r.org_unit_id === null || r.org_unit_name === null ? null : { id: r.org_unit_id, name: r.org_unit_name },
    team: r.team_id === null || r.team_name === null ? null : { id: r.team_id, name: r.team_name },
    owner: { id: r.owner_person_id, displayName: r.owner_name },
    parentId: r.parent_objective_id,
    title: r.title,
    periodKey: r.period_key,
    periodFrom: r.period_from,
    periodTo: r.period_to,
    state: r.state,
    status: r.status,
    weight: r.weight,
    approvalState: r.approval_state,
    decisionNote: r.decision_note,
    progress: wholePercent(universe.progress.get(r.id) ?? 0),
    keyResultCount: universe.keyResults.get(r.id) ?? 0,
    childCount: universe.children.get(r.id) ?? 0,
    updatedAt: r.updated_at,
  } as WsOkrObjectiveSummary;
}

/** The weight a person's individual objectives in a quarter add up to (cancelled ones do not count), leaving one out. */
export async function assignedWeight(ctx: WsContext, personId: string, periodKey: string, exceptId: string | null): Promise<number> {
  const rows = await wsAll<{ total: number }>(
    ctx,
    `SELECT COALESCE(SUM(o.weight), 0) AS total FROM ws_objective o
      WHERE o.owner_person_id = :owner AND o.period_key = :period AND o.level = 'individual' AND o.state <> 'cancelled' AND o.id <> :except`,
    { owner: personId, period: periodKey, except: exceptId ?? '' },
  );
  return Number(rows[0]?.total ?? 0);
}
