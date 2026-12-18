// The goals module's reads: API-200 (the list, the tree and the parent picker), API-202 (one objective), API-211, 212
// and 215 (its updates, comments and change log), API-216 (a person's weight) and API-217 (what the forms need).
import { meanOfPercents, WS_OKR_ENDPOINTS, WS_OKR_LIMITS, type WsOkrGoalRef, type WsOkrObjectiveSummary, type WsOkrRowCan, type WsOkrWeekly } from '@pms/contracts/api';
import {
  allReports,
  endpoint,
  managerChain,
  notFound,
  prepare,
  REPORTS_OF_ME_SQL,
  relationTo,
  type SqlParams,
  type Stmt,
  type WsContext,
  type WsRow,
  wsAll,
  wsRead,
  type WsRoute,
} from '../core/index.ts';
import {
  assignedWeight,
  canRead,
  HEADED_UNITS_SQL,
  loadObjective,
  OBJECTIVE_COLUMNS,
  OBJECTIVE_FROM,
  READ_GATE_SQL,
  toRow,
  toSummary,
  canOfRows,
  rowCan,
  type ObjectiveRow,
  toUniverse,
  universeStmts,
  writeBasis,
  isEditable,
  maySelfDecide,
} from './data.ts';
import { keyResultProgress, parsePeriod, periodOf, shiftPeriod, wholePercent } from './progress.ts';
import { measureTargets, targetRows } from '../targets/read.ts';
import type { DatedEntry } from '../targets/measure.ts';
import { settleLastWeek, type WeeklyKeyResult, type WeeklyTarget, type WeeklyTargets, type WeeklyUpdate, waitingByWeek, weeklyProgress, weeksOf } from './weekly.ts';

const LIST_LIMIT = 500;
type WeeklyGoalStatus = 'on_track' | 'at_risk' | 'off_track';
type View = 'mine' | 'drafts' | 'team' | 'approvals' | 'department' | 'company' | 'all';

/** What each view selects, as a WHERE term. The gate already binds `:me`, `:today` and `:admin`. */
const VIEW_SQL: Readonly<Record<View, string>> = {
  mine: `o.owner_person_id = :me AND o.state IN ('active','closed')`,
  drafts: `o.state = 'draft' AND (o.owner_person_id = :me OR o.created_by_person_id = :me)`,
  team: `o.owner_person_id IN ${REPORTS_OF_ME_SQL} AND o.level = 'individual' AND o.state IN ('active','closed')`,
  approvals: `o.state = 'draft' AND o.approval_state = 'submitted' AND o.level = 'individual' AND (:admin = 1 OR o.owner_person_id IN ${REPORTS_OF_ME_SQL})`,
  department: `o.level = 'department' AND o.state IN ('active','closed')`,
  company: `o.level = 'company' AND o.state IN ('active','closed')`,
  all: `o.state IN ('active','closed')`,
};

interface Filters {
  readonly level?: string | undefined;
  readonly orgUnitId?: string | undefined;
}

/**
 * The statement for the objectives of `view` in a quarter that the caller may read, one more than the list holds.
 * `ownDecisions` says whether the approvals view may list the caller's own goals (see `maySelfDecide`).
 */
function listParts(ctx: WsContext, view: View, periodKey: string, filters: Filters, ownDecisions: boolean): { where: string; order: string; params: SqlParams } {
  const params: Record<string, string | number> = { me: ctx.actor.personId, today: ctx.today, admin: ctx.actor.isAdmin ? 1 : 0, period: periodKey, limit: LIST_LIMIT + 1 };
  let extra = view === 'approvals' && !ownDecisions ? ' AND o.owner_person_id <> :me' : '';
  if (filters.level !== undefined) {
    extra += ' AND o.level = :level';
    params.level = filters.level;
  }
  if (filters.orgUnitId !== undefined) {
    extra += ' AND o.org_unit_id = :unit';
    params.unit = filters.orgUnitId;
  }
  const order = view === 'approvals' ? 'o.submitted_at, o.id' : `CASE o.level WHEN 'company' THEN 0 WHEN 'department' THEN 1 ELSE 2 END, o.title COLLATE NOCASE, o.id`;
  return { where: `o.period_key = :period AND o.state <> 'cancelled' AND ${READ_GATE_SQL} AND ${VIEW_SQL[view]}${extra}`, order, params: params as SqlParams };
}

function listStmt(ctx: WsContext, view: View, periodKey: string, filters: Filters, ownDecisions = false): Stmt {
  const { where, order, params } = listParts(ctx, view, periodKey, filters, ownDecisions);
  return prepare(ctx.db, `SELECT ${OBJECTIVE_COLUMNS} FROM ${OBJECTIVE_FROM} WHERE ${where} ORDER BY ${order} LIMIT :limit`, params);
}

/** The views whose quarter has a progress history worth drawing. */
const HAS_WEEKLY: readonly View[] = ['mine', 'team', 'department', 'company'];

/**
 * The quarter chart's three reads: the key results of the listed goals, their updates (newest first), and the goals of the caller's
 * team that were sent for approval (the waiting line). Bounded; one query with the rest of the list's batch.
 */
function weeklyStmts(ctx: WsContext, view: View, periodKey: string, filters: Filters): Stmt[] {
  const { where, params: all } = listParts(ctx, view, periodKey, filters, false);
  // a statement binds exactly the names it uses (an unused one is a bug), so the list's `limit` is left out
  const params: Record<string, string | number> = { ...(all as Record<string, string | number>) };
  delete params.limit;
  const scope = `SELECT o.id, o.status, o.created_at FROM ${OBJECTIVE_FROM} WHERE ${where} ORDER BY o.id LIMIT ${LIST_LIMIT}`;
  return [
    prepare(
      ctx.db,
      `SELECT k.id AS kr_id, k.objective_id, k.metric, k.start_value, k.target_value, k.weight AS kr_weight, k.created_at AS kr_created, s.status, s.created_at
         FROM ws_key_result k JOIN (${scope}) s ON s.id = k.objective_id WHERE k.state = 'active' ORDER BY k.id LIMIT 3000`,
      params as SqlParams,
    ),
    prepare(
      ctx.db,
      `SELECT u.key_result_id, u.value, u.created_at FROM ws_kr_update u
        WHERE u.key_result_id IN (SELECT k.id FROM ws_key_result k JOIN (${scope}) s ON s.id = k.objective_id WHERE k.state = 'active')
        ORDER BY u.created_at DESC LIMIT 6000`,
      params as SqlParams,
    ),
    prepare(
      ctx.db,
      `SELECT o.submitted_at, o.decided_at FROM ws_objective o
        WHERE o.period_key = :period AND o.level = 'individual' AND o.submitted_at IS NOT NULL AND o.owner_person_id <> :me
          AND (:admin = 1 OR o.owner_person_id IN ${REPORTS_OF_ME_SQL}) LIMIT ${LIST_LIMIT}`,
      { me: params.me, today: params.today, admin: params.admin, period: params.period } as SqlParams,
    ),
    // the active targets attached to the listed goals, and their entries by date (the chart reads a target at each week's end)
    prepare(
      ctx.db,
      `SELECT t.id, t.objective_id, t.direction, t.aggregation, t.target_value, t.created_at, s.status, s.created_at AS goal_created
         FROM ws_target t JOIN (${scope}) s ON s.id = t.objective_id WHERE t.state = 'active' ORDER BY t.id LIMIT 3000`,
      params as SqlParams,
    ),
    prepare(
      ctx.db,
      `SELECT e.target_id, e.entry_on, e.value FROM ws_target_entry e
        WHERE e.target_id IN (SELECT t.id FROM ws_target t JOIN (${scope}) s ON s.id = t.objective_id WHERE t.state = 'active')
        ORDER BY e.target_id, e.entry_on LIMIT 20000`,
      params as SqlParams,
    ),
  ];
}

/** The views that read the quarter before as well, for the tiles' change "vs last quarter" (the alignment tree is the `all` view). */
const HAS_PREVIOUS: readonly View[] = ['mine', 'team', 'department', 'company', 'all'];

/** A goal the detail names (its parent, or one above it), with what the caller may do with it, as its list row would say. */
function goalRef(row: Record<string, unknown>, cans: ReadonlyMap<string, WsOkrRowCan>): WsOkrGoalRef {
  const id = String(row.id);
  return {
    id,
    title: String(row.title),
    level: String(row.level) as WsOkrGoalRef['level'],
    can: cans.get(id) ?? { edit: false, submit: false, decide: false, changeState: false },
  };
}

/** The count and the average of the listed goals' whole percentages, by the one function Home and My team use (`meanOfPercents`); 0 over none. */
function figures(items: readonly WsOkrObjectiveSummary[]): { total: number; averageProgress: number } {
  return { total: items.length, averageProgress: meanOfPercents(items.map((item) => item.progress)) ?? 0 };
}

/** The quarter chart's series from the three weekly reads; empty where the view has none. */
function weeklyOf(
  rows: readonly (readonly WsRow[] | undefined)[] | undefined,
  period: { from: string; to: string } | null,
  today: string,
  listed: readonly { status: string; progress: number }[],
): WsOkrWeekly {
  const empty: WsOkrWeekly = { weeks: [], all: [], onTrack: [], atRisk: [], offTrack: [], waiting: [] };
  if (rows === undefined || period === null) return empty;
  const weeks = weeksOf(period, today);
  const goals = new Map<string, { id: string; status: WeeklyGoalStatus; createdAt: string }>();
  const krs: WeeklyKeyResult[] = [];
  for (const r of rows[0] ?? []) {
    goals.set(String(r.objective_id), { id: String(r.objective_id), status: r.status as WeeklyGoalStatus, createdAt: String(r.created_at) });
    krs.push({ id: String(r.kr_id), objectiveId: String(r.objective_id), metric: String(r.metric), start: Number(r.start_value), target: Number(r.target_value), weight: Number(r.kr_weight), createdAt: String(r.kr_created) });
  }
  const updates = new Map<string, WeeklyUpdate[]>();
  for (const r of [...(rows[1] ?? [])].reverse()) {
    const list = updates.get(String(r.key_result_id)) ?? [];
    list.push({ value: Number(r.value), createdAt: String(r.created_at) });
    updates.set(String(r.key_result_id), list);
  }
  // a goal that has only targets still has a line: it is among the scope's goals even with no key result
  for (const r of rows[3] ?? []) {
    if (!goals.has(String(r.objective_id))) goals.set(String(r.objective_id), { id: String(r.objective_id), status: r.status as WeeklyGoalStatus, createdAt: String(r.goal_created) });
  }
  const targetList: WeeklyTarget[] = (rows[3] ?? []).map((r) => ({
    id: String(r.id),
    objectiveId: String(r.objective_id),
    direction: String(r.direction) as WeeklyTarget['direction'],
    aggregation: String(r.aggregation) as WeeklyTarget['aggregation'],
    targetValue: Number(r.target_value),
    createdAt: String(r.created_at),
  }));
  const entries = new Map<string, DatedEntry[]>();
  for (const r of rows[4] ?? []) {
    const list = entries.get(String(r.target_id)) ?? [];
    list.push({ on: String(r.entry_on), value: Number(r.value) });
    entries.set(String(r.target_id), list);
  }
  const targets: WeeklyTargets = { list: targetList, entries };
  const all = [...goals.values()];
  const waiting = (rows[2] ?? []).map((r) => ({ submittedAt: String(r.submitted_at), decidedAt: r.decided_at === null ? null : String(r.decided_at) }));
  const series = {
    weeks,
    all: weeklyProgress(all, krs, updates, weeks, undefined, targets),
    onTrack: weeklyProgress(all, krs, updates, weeks, (g) => g.status === 'on_track', targets),
    atRisk: weeklyProgress(all, krs, updates, weeks, (g) => g.status === 'at_risk', targets),
    offTrack: weeklyProgress(all, krs, updates, weeks, (g) => g.status === 'off_track', targets),
    waiting: waitingByWeek(waiting, weeks),
  };
  settleLastWeek(series, weeks, today, listed);
  return series;
}

export const readEndpoints: readonly WsRoute[] = [
  endpoint(WS_OKR_ENDPOINTS['API-200'], async (ctx, { query }) => {
    const view = query.view;
    const periodKey = query.periodKey ?? periodOf(ctx.today).key;
    const filters: Filters = { level: query.level, orgUnitId: query.orgUnitId };
    const previousKey = HAS_PREVIOUS.includes(view) ? shiftPeriod(periodKey, -1)?.key : undefined;
    const ownDecisions = view === 'approvals' && (await maySelfDecide(ctx));
    const stmts: Stmt[] = [...universeStmts(ctx, periodKey), listStmt(ctx, view, periodKey, filters, ownDecisions)];
    if (previousKey !== undefined) stmts.push(...universeStmts(ctx, previousKey), listStmt(ctx, view, previousKey, filters));
    if (view === 'mine') {
      stmts.push(
        prepare(
          ctx.db,
          `SELECT COALESCE(SUM(o.weight), 0) AS total FROM ws_objective o
            WHERE o.owner_person_id = :me AND o.period_key = :period AND o.level = 'individual' AND o.state <> 'cancelled'`,
          { me: ctx.actor.personId, period: periodKey },
        ),
      );
    }
    const weeklyAt = HAS_WEEKLY.includes(view) ? stmts.length : null;
    if (weeklyAt !== null) stmts.push(...weeklyStmts(ctx, view, periodKey, filters));
    const results = await wsRead(ctx, stmts);
    const universe = toUniverse(results[0] ?? [], results[1] ?? [], results[2] ?? []);
    const rows = results[3] ?? [];
    const listed = rows.slice(0, LIST_LIMIT);
    const cans = await canOfRows(ctx, listed as unknown as readonly ObjectiveRow[]);
    // `can` is what the row's drawer holds its footer by while the goal is read (the same answers the goal's own read gives)
    const all = listed.map((row) => toRow(row, universe, cans.get(String(row.id)) as WsOkrRowCan));
    let previous: { total: number; averageProgress: number } | null = null;
    if (previousKey !== undefined) {
      const before = toUniverse(results[4] ?? [], results[5] ?? [], results[6] ?? []);
      previous = figures((results[7] ?? []).slice(0, LIST_LIMIT).map((row) => toSummary(row, before)));
    }
    const weightRows = view === 'mine' ? results[previousKey === undefined ? 4 : 8] : undefined;
    const weeklyRows = weeklyAt === null ? undefined : [0, 1, 2, 3, 4].map((i) => results[weeklyAt + i]);
    const now = figures(all);
    return {
      periodKey,
      items: query.status === undefined ? all : all.filter((item) => item.status === query.status),
      truncated: rows.length > LIST_LIMIT,
      summary: {
        total: now.total,
        onTrack: all.filter((item) => item.status === 'on_track').length,
        atRisk: all.filter((item) => item.status === 'at_risk').length,
        offTrack: all.filter((item) => item.status === 'off_track').length,
        averageProgress: now.averageProgress,
        weightTotal: weightRows === undefined ? null : Number(weightRows[0]?.total ?? 0),
      },
      previous,
      weekly: weeklyOf(weeklyRows, parsePeriod(periodKey), ctx.today, all),
    };
  }),

  endpoint(WS_OKR_ENDPOINTS['API-202'], async (ctx, { params }) => {
    const row = await loadObjective(ctx, params.id);
    if (row === null || !(await canRead(ctx, row))) throw notFound('objective_unknown');
    const me = ctx.actor.personId;
    const rel = await relationTo(ctx, row.owner_person_id);
    const [universeObjectives, universeKrs, universeTargets, krRows, childRows, parentRows, ancestorRows, weightRows] = await wsRead(ctx, [
      ...universeStmts(ctx, row.period_key),
      prepare(
        ctx.db,
        `SELECT k.id, k.objective_id, k.title, k.metric, k.unit, k.start_value, k.target_value, k.current_value, k.weight, k.owner_person_id,
                ow.display_name AS owner_name, k.due_on,
                (SELECT x.status FROM ws_kr_update x WHERE x.key_result_id = k.id ORDER BY x.created_at DESC, x.rowid DESC LIMIT 1) AS status,
                (SELECT MAX(x.created_at) FROM ws_kr_update x WHERE x.key_result_id = k.id) AS last_at
           FROM ws_key_result k JOIN person ow ON ow.id = k.owner_person_id
          WHERE k.objective_id = :id AND k.state = 'active' ORDER BY k.ordinal, k.created_at, k.id LIMIT 20`,
        { id: row.id },
      ),
      prepare(
        ctx.db,
        `SELECT ${OBJECTIVE_COLUMNS} FROM ${OBJECTIVE_FROM}
          WHERE o.parent_objective_id = :id AND o.state IN ('active','closed')
          ORDER BY CASE o.level WHEN 'company' THEN 0 WHEN 'department' THEN 1 ELSE 2 END, o.title COLLATE NOCASE, o.id LIMIT ${LIST_LIMIT}`,
        { id: row.id },
      ),
      prepare(ctx.db, `SELECT p.id, p.title, p.level, p.owner_person_id, p.org_unit_id, p.state, p.approval_state FROM ws_objective p WHERE p.id = :pid`, { pid: row.parent_objective_id ?? '' }),
      // what it is aligned to, from the top: the walk goes over every state and ends at the depth limit, and only what the caller may read is named
      prepare(
        ctx.db,
        `WITH RECURSIVE up (id, parent_id, depth) AS (
           SELECT p.id, p.parent_objective_id, 1 FROM ws_objective p WHERE p.id = :pid
           UNION ALL
           SELECT p.id, p.parent_objective_id, up.depth + 1 FROM ws_objective p JOIN up ON p.id = up.parent_id WHERE up.depth < :max
         )
         SELECT o.id, o.title, o.level, o.owner_person_id, o.org_unit_id, o.state, o.approval_state FROM up JOIN ws_objective o ON o.id = up.id WHERE ${READ_GATE_SQL} ORDER BY up.depth DESC LIMIT :max`,
        { pid: row.parent_objective_id ?? '', max: WS_OKR_LIMITS.depth, me, today: ctx.today, admin: ctx.actor.isAdmin ? 1 : 0 },
      ),
      prepare(
        ctx.db,
        `SELECT COALESCE(SUM(o.weight), 0) AS total FROM ws_objective o
          WHERE o.owner_person_id = :owner AND o.period_key = :period AND o.level = 'individual' AND o.state <> 'cancelled'`,
        { owner: row.owner_person_id, period: row.period_key },
      ),
    ]);
    const universe = toUniverse(universeObjectives ?? [], universeKrs ?? [], universeTargets ?? []);
    // the targets that count toward it: every active one counts in its progress, but only those the caller may read are listed (a person's own, their reports', an admin's)
    const attached = await targetRows(ctx, `t.objective_id = :goal AND t.state = 'active'`, 's.display_name, t.metric_name, t.id', { goal: row.id }, 200);
    const reach = ctx.actor.isAdmin ? null : new Set([me, ...(await allReports(ctx, me))]);
    const listed = await measureTargets(ctx, attached.filter((t) => reach === null || reach.has(t.subject_id)));
    const basis = await writeBasis(ctx, row);
    const can = rowCan(row, { me, basis, manager: rel.manager, selfDecide: row.owner_person_id === me && row.state === 'draft' && row.approval_state === 'submitted' && (await maySelfDecide(ctx)), admin: ctx.actor.isAdmin });
    // the aligned goals, the parent and the chain above it: one read of the caller's reach for all of them, so a hop to any holds its footer
    const cans = await canOfRows(ctx, [...(childRows ?? []), ...(parentRows ?? []), ...(ancestorRows ?? [])] as unknown as readonly ObjectiveRow[]);
    const editable = basis !== null && isEditable(row);
    const mayUpdateAll = row.state === 'active' && (rel.self || rel.manager || rel.admin);
    const parent = parentRows?.[0];
    const assigned = Number(weightRows?.[0]?.total ?? 0);
    // a goal may be cascaded from while it is active, whoever owns it and in whichever team (reading it is all aligning needs),
    // and while the chain has room for one more level
    const cascade = row.state === 'active' && (ancestorRows?.length ?? 0) + 1 < WS_OKR_LIMITS.depth;
    return {
      objective: {
        ...toSummary(row, universe),
        description: row.description,
        createdBy: { id: row.created_by_person_id, displayName: row.created_by_name },
        createdAt: row.created_at,
        submittedAt: row.submitted_at,
        decidedAt: row.decided_at,
        decidedBy: row.decided_by_person_id === null || row.decided_by_name === null ? null : { id: row.decided_by_person_id, displayName: row.decided_by_name },
      },
      keyResults: (krRows ?? []).map((k) => {
        const start = Number(k.start_value);
        const target = Number(k.target_value);
        const current = Number(k.current_value);
        return {
          id: String(k.id),
          objectiveId: String(k.objective_id),
          title: String(k.title),
          metric: String(k.metric) as 'number' | 'percent' | 'currency' | 'boolean',
          unit: k.unit === null ? null : String(k.unit),
          startValue: start,
          targetValue: target,
          currentValue: current,
          weight: Number(k.weight),
          owner: { id: String(k.owner_person_id), displayName: String(k.owner_name) },
          dueOn: k.due_on === null ? null : String(k.due_on),
          progress: wholePercent(keyResultProgress({ metric: String(k.metric), start, target, current })),
          status: k.status === null ? null : (String(k.status) as 'on_track' | 'at_risk' | 'off_track'),
          lastUpdatedAt: k.last_at === null ? null : String(k.last_at),
          canUpdate: row.state === 'active' && (mayUpdateAll || String(k.owner_person_id) === me),
        };
      }),
      targets: listed.map((t) => ({
        id: t.id,
        metricName: t.metricName,
        subject: { id: t.subject.id, displayName: t.subject.displayName },
        periodLabel: t.periodLabel,
        achievementPercent: t.achievementPercent,
        elapsedPercent: t.elapsedPercent,
        pace: t.pace,
      })),
      targetCount: attached.length,
      parent: parent === undefined ? null : goalRef(parent, cans),
      ancestors: (ancestorRows ?? []).map((a) => goalRef(a, cans)),
      children: (childRows ?? []).map((child) => toRow(child, universe, cans.get(String(child.id)) as WsOkrRowCan)),
      weight: row.level === 'individual' && (rel.any) ? { assigned, remaining: Math.max(0, 100 - assigned) } : null,
      can: {
        ...can,
        addKeyResult: editable && (krRows?.length ?? 0) < 20,
        alignChild: cascade,
      },
    };
  }),

  endpoint(WS_OKR_ENDPOINTS['API-211'], async (ctx, { params }) => {
    const row = await loadObjective(ctx, params.id);
    if (row === null || !(await canRead(ctx, row))) throw notFound('objective_unknown');
    const rows = await wsAll<Record<string, unknown>>(
      ctx,
      `SELECT u.id, u.key_result_id, k.title, k.metric, k.unit, u.value, u.status, u.note, u.author_person_id, p.display_name, u.created_at
         FROM ws_kr_update u JOIN ws_key_result k ON k.id = u.key_result_id JOIN person p ON p.id = u.author_person_id
        WHERE k.objective_id = :id ORDER BY u.created_at DESC, u.rowid DESC LIMIT 50`,
      { id: row.id },
    );
    return {
      items: rows.map((u) => ({
        id: String(u.id),
        keyResultId: String(u.key_result_id),
        keyResultTitle: String(u.title),
        metric: String(u.metric) as 'number' | 'percent' | 'currency' | 'boolean',
        unit: u.unit === null ? null : String(u.unit),
        value: Number(u.value),
        status: String(u.status) as 'on_track' | 'at_risk' | 'off_track',
        note: String(u.note),
        author: { id: String(u.author_person_id), displayName: String(u.display_name) },
        createdAt: String(u.created_at),
      })),
    };
  }),

  endpoint(WS_OKR_ENDPOINTS['API-212'], async (ctx, { params }) => {
    const row = await loadObjective(ctx, params.id);
    if (row === null || !(await canRead(ctx, row))) throw notFound('objective_unknown');
    const rows = await wsAll<Record<string, unknown>>(
      ctx,
      `SELECT c.id, c.author_person_id, p.display_name, c.body, c.created_at FROM ws_comment c JOIN person p ON p.id = c.author_person_id
        WHERE c.entity_kind = 'objective' AND c.entity_id = :id AND c.deleted_at IS NULL ORDER BY c.created_at, c.rowid LIMIT 200`,
      { id: row.id },
    );
    return {
      items: rows.map((c) => ({
        id: String(c.id),
        author: { id: String(c.author_person_id), displayName: String(c.display_name) },
        body: String(c.body),
        createdAt: String(c.created_at),
        canDelete: String(c.author_person_id) === ctx.actor.personId,
      })),
    };
  }),

  endpoint(WS_OKR_ENDPOINTS['API-215'], async (ctx, { params }) => {
    const row = await loadObjective(ctx, params.id);
    if (row === null || !(await canRead(ctx, row))) throw notFound('objective_unknown');
    const rows = await wsAll<Record<string, unknown>>(
      ctx,
      `SELECT a.id, a.actor_person_id, p.display_name, a.action, a.summary, a.created_at FROM ws_activity a JOIN person p ON p.id = a.actor_person_id
        WHERE a.entity_kind = 'objective' AND a.entity_id = :id ORDER BY a.created_at DESC, a.rowid DESC LIMIT 100`,
      { id: row.id },
    );
    return {
      items: rows.map((a) => ({
        id: String(a.id),
        actor: { id: String(a.actor_person_id), displayName: String(a.display_name) },
        action: String(a.action),
        summary: String(a.summary),
        createdAt: String(a.created_at),
      })),
    };
  }),

  endpoint(WS_OKR_ENDPOINTS['API-216'], async (ctx, { query }) => {
    const rel = await relationTo(ctx, query.personId);
    if (!rel.any) throw notFound('weight_unknown'); // another person's draft weights are not for a stranger
    if (parsePeriod(query.periodKey) === null) throw notFound('period_unknown');
    const assigned = await assignedWeight(ctx, query.personId, query.periodKey, query.exceptId ?? null);
    return { assigned, remaining: Math.max(0, 100 - assigned) };
  }),

  endpoint(WS_OKR_ENDPOINTS['API-217'], async (ctx) => {
    const current = periodOf(ctx.today);
    const unitParams = { me: ctx.actor.personId, today: ctx.today, admin: ctx.actor.isAdmin ? 1 : 0 };
    const [units, reports, home] = await wsRead(ctx, [
      prepare(
        ctx.db,
        `SELECT u.id, u.name FROM org_unit u
          WHERE u.kind = 'department' AND u.archived = 0 AND (:admin = 1
            OR u.id IN ${HEADED_UNITS_SQL}
            OR u.id IN (SELECT p.department_id FROM person p WHERE p.department_id IS NOT NULL AND p.id IN ${REPORTS_OF_ME_SQL}))
          ORDER BY u.name COLLATE NOCASE, u.id LIMIT 200`,
        unitParams,
      ),
      prepare(ctx.db, `SELECT 1 AS hit WHERE EXISTS (SELECT 1 FROM ${REPORTS_OF_ME_SQL} r)`, { me: ctx.actor.personId, today: ctx.today }),
      prepare(ctx.db, `SELECT p.department_id FROM person p WHERE p.id = :me`, { me: ctx.actor.personId }),
    ]);
    const managerIds = await managerChain(ctx, ctx.actor.personId);
    const homeUnit = home?.[0]?.department_id;
    const departments = (units ?? []).map((u) => ({ id: String(u.id), name: String(u.name) }));
    const periods = [-3, -2, -1, 0, 1].flatMap((by) => {
      const p = shiftPeriod(current.key, by);
      return p === null ? [] : [{ key: p.key, from: p.from, to: p.to }];
    });
    return {
      today: ctx.today,
      currentPeriodKey: current.key,
      periods,
      departments,
      me: { departmentId: homeUnit === null || homeUnit === undefined ? null : String(homeUnit), managerIds },
      can: { company: ctx.actor.isAdmin, department: departments.length > 0, assign: ctx.actor.isAdmin || (reports?.length ?? 0) > 0 },
    };
  }),
];
