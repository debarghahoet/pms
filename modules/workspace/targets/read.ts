// Reading targets: the one SELECT every list and detail starts from, the entries' statistics for a set of targets, and
// the contract's `WsTarget` made from the two. A list is two queries however long it is.
import type { WsTarget, WsTargetScope } from '@pms/contracts/api';
import { prepare, type WsContext, wsAll, wsFirst, wsRead } from '../core/index.ts';
import { achievementOf, actualOf, elapsedOf, type EntryStats, entryDueOf, NO_ENTRIES, paceOf } from './measure.ts';

export const TARGET_FROM = `ws_target t
  JOIN person s ON s.id = t.subject_person_id
  LEFT JOIN org_unit u ON u.id = s.department_id
  JOIN person sb ON sb.id = t.set_by_person_id
  LEFT JOIN ws_objective g ON g.id = t.objective_id AND NOT (g.state = 'draft' OR (g.state = 'cancelled' AND g.approval_state IN ('draft','submitted','returned')))`;

export const TARGET_COLUMNS = `t.id, t.metric_name, t.unit, t.direction, t.aggregation, t.cadence, t.period_label, t.period_from, t.period_to,
  t.target_value, t.state, t.objective_id, t.set_by_person_id, sb.display_name AS set_by_name,
  s.id AS subject_id, s.display_name AS subject_name, s.designation AS subject_designation, u.id AS department_id, u.name AS department_name,
  g.id AS goal_id, g.title AS goal_title, g.level AS goal_level`;

export interface TargetRow {
  readonly id: string;
  readonly metric_name: string;
  readonly unit: WsTarget['unit'];
  readonly direction: WsTarget['direction'];
  readonly aggregation: WsTarget['aggregation'];
  readonly cadence: WsTarget['cadence'];
  readonly period_label: string;
  readonly period_from: string;
  readonly period_to: string;
  readonly target_value: number;
  readonly state: WsTarget['state'];
  /** The goal it counts toward, whether or not the caller may read that goal. */
  readonly objective_id: string | null;
  readonly set_by_person_id: string;
  readonly set_by_name: string;
  readonly subject_id: string;
  readonly subject_name: string;
  readonly subject_designation: string | null;
  readonly department_id: string | null;
  readonly department_name: string | null;
  /** The goal it counts toward, where the goal is not a private one (a draft, or a cancelled one never approved): null otherwise. */
  readonly goal_id: string | null;
  readonly goal_title: string | null;
  readonly goal_level: 'company' | 'department' | 'individual' | null;
}

/** The SQL condition for a scope and the parameters it binds (a statement refuses parameters it does not name). */
export function scopeFilter(scope: WsTargetScope, today: string): { sql: string; params: Record<string, string> } {
  if (scope === 'archived') return { sql: `t.state = 'archived'`, params: {} };
  return { sql: `t.state = 'active' AND t.period_to ${scope === 'current' ? '>=' : '<'} :today`, params: { today } };
}

/** One target's row, or null. */
export function targetRow(ctx: WsContext, id: string): Promise<TargetRow | null> {
  return wsFirst<TargetRow>(ctx, `SELECT ${TARGET_COLUMNS} FROM ${TARGET_FROM} WHERE t.id = :id`, { id });
}

/** Rows of a list: `where` and `order` are fixed SQL of this module's, every value is bound. */
export function targetRows(ctx: WsContext, where: string, order: string, params: Record<string, string | number>, limit: number): Promise<TargetRow[]> {
  return wsAll<TargetRow>(ctx, `SELECT ${TARGET_COLUMNS} FROM ${TARGET_FROM} WHERE ${where} ORDER BY ${order} LIMIT :limit`, { ...params, limit });
}

/** The targets as the contract has them, with each one's entries counted, aggregated and trended (one read for all). */
export async function measureTargets(ctx: WsContext, rows: readonly TargetRow[]): Promise<WsTarget[]> {
  if (rows.length === 0) return [];
  const ids = JSON.stringify(rows.map((row) => row.id));
  const [statRows, trendRows] = await wsRead(ctx, [
    prepare(
      ctx.db,
      `SELECT e.target_id, COUNT(*) AS n, SUM(e.value) AS total, MAX(e.entry_on) AS last_on,
              (SELECT e2.value FROM ws_target_entry e2 WHERE e2.target_id = e.target_id ORDER BY e2.entry_on DESC LIMIT 1) AS latest
         FROM ws_target_entry e WHERE e.target_id IN (SELECT value FROM json_each(:ids)) GROUP BY e.target_id`,
      { ids },
    ),
    prepare(
      ctx.db,
      `SELECT target_id, value FROM (
         SELECT e.target_id, e.entry_on, e.value, ROW_NUMBER() OVER (PARTITION BY e.target_id ORDER BY e.entry_on DESC) AS rn
           FROM ws_target_entry e WHERE e.target_id IN (SELECT value FROM json_each(:ids))
       ) WHERE rn <= 12 ORDER BY target_id, entry_on`,
      { ids },
    ),
  ]);
  const stats = new Map<string, EntryStats>();
  for (const r of statRows ?? []) {
    stats.set(String(r.target_id), { count: Number(r.n), total: Number(r.total), latest: r.latest === null ? null : Number(r.latest), lastOn: r.last_on === null ? null : String(r.last_on) });
  }
  const trends = new Map<string, number[]>();
  for (const r of trendRows ?? []) {
    const key = String(r.target_id);
    trends.set(key, [...(trends.get(key) ?? []), Number(r.value)]);
  }
  return rows.map((row) => toTarget(ctx, row, stats.get(row.id) ?? NO_ENTRIES, trends.get(row.id) ?? []));
}

function toTarget(ctx: WsContext, row: TargetRow, stats: EntryStats, trend: number[]): WsTarget {
  const definition = {
    direction: row.direction,
    aggregation: row.aggregation,
    cadence: row.cadence,
    periodFrom: row.period_from,
    periodTo: row.period_to,
    targetValue: row.target_value,
    state: row.state,
  };
  const actual = actualOf(row.aggregation, stats);
  const achievement = achievementOf(row.direction, row.target_value, actual);
  const elapsed = elapsedOf(row.period_from, row.period_to, ctx.today);
  return {
    id: row.id,
    subject: {
      id: row.subject_id,
      displayName: row.subject_name,
      designation: row.subject_designation,
      department: row.department_id === null || row.department_name === null ? null : { id: row.department_id, name: row.department_name },
    },
    setBy: { id: row.set_by_person_id, displayName: row.set_by_name },
    metricName: row.metric_name,
    unit: row.unit,
    direction: row.direction,
    aggregation: row.aggregation,
    cadence: row.cadence,
    periodLabel: row.period_label,
    periodFrom: row.period_from,
    periodTo: row.period_to,
    targetValue: row.target_value,
    state: row.state,
    goal: row.goal_id === null || row.goal_title === null || row.goal_level === null ? null : { id: row.goal_id, title: row.goal_title, level: row.goal_level },
    actualValue: actual,
    achievementPercent: achievement,
    elapsedPercent: elapsed,
    pace: paceOf(definition, actual, achievement, elapsed, ctx.today),
    entryCount: stats.count,
    lastEntryOn: stats.lastOn,
    entryDue: entryDueOf(definition, stats.lastOn, ctx.today),
    trend,
  };
}
