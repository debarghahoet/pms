// The goal a target counts toward (docs: a target is attached to a goal so the goal's progress includes its achievement). One
// rule, written once as SQL, answers both "which goals may this target count toward" (the form's list, API-228) and "may it
// count toward this one" (the write): a goal the people it is set for work toward, active, in a quarter that overlaps the target's
// period, and readable by the caller under the goals module's own rule (`canRead`). A goal that is not readable, or does not exist,
// gets one answer, so the refusal never tells a caller a goal they may not see is there.
import type { WsTargetGoalChoice } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { canRead, loadObjective, type ObjectiveRow, PRIVATE_SQL } from '../okr/data.ts';
import { type WsContext, wsAll, wsFirst } from '../core/index.ts';

/** The reasons a goal is refused, sent as `details.code` and logged as the reason: the screen has a sentence for each. */
export type GoalRefusal = 'goal_unknown' | 'goal_not_active' | 'goal_period' | 'goal_not_theirs';

export const goalRefusal = (code: GoalRefusal): AppError => new AppError('VALIDATION_FAILED', { details: { fields: ['objectiveId'], code }, reason: code });

/**
 * SQL: goal `o` is one every person in `:subjects` (a JSON array of ids) works toward: a company goal, a goal of the department
 * they are all in, or their own (so a personal goal suits one person only). Binds `:subjects`.
 */
export const WORKS_TOWARD_SQL = `(o.level = 'company'
  OR (o.level = 'department' AND o.org_unit_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM person s WHERE s.id IN (SELECT value FROM json_each(:subjects)) AND s.department_id IS NOT o.org_unit_id))
  OR (o.level = 'individual'
      AND NOT EXISTS (SELECT 1 FROM person s WHERE s.id IN (SELECT value FROM json_each(:subjects)) AND s.id <> o.owner_person_id)))`;

/** SQL: goal `o` is active and its quarter overlaps the period (`:from`, `:to`). */
const LIVE_IN_PERIOD_SQL = `o.state = 'active' AND NOT ${PRIVATE_SQL} AND o.period_from <= :to AND o.period_to >= :from`;

const LIMIT = 200;

/** The goals a target for these people may count toward in this period, company goals first, then by title (at most 200). */
export async function eligibleGoals(ctx: WsContext, subjects: readonly string[], from: string, to: string): Promise<WsTargetGoalChoice[]> {
  const rows = await wsAll<{ id: string; title: string; level: WsTargetGoalChoice['level']; department_name: string | null; period_key: string }>(
    ctx,
    `SELECT o.id, o.title, o.level, u.name AS department_name, o.period_key
       FROM ws_objective o LEFT JOIN org_unit u ON u.id = o.org_unit_id AND o.level = 'department'
      WHERE ${LIVE_IN_PERIOD_SQL} AND ${WORKS_TOWARD_SQL}
      ORDER BY CASE o.level WHEN 'company' THEN 0 WHEN 'department' THEN 1 ELSE 2 END, u.name COLLATE NOCASE, o.title COLLATE NOCASE, o.id LIMIT ${LIMIT}`,
    { subjects: JSON.stringify(subjects), from, to },
  );
  return rows.map((r) => ({ id: r.id, title: r.title, level: r.level, departmentName: r.department_name, periodKey: r.period_key }));
}

/**
 * Whether goal `id` may be the goal of a target for `subjects` over `from` to `to`, or the reason it may not. Asked in the order
 * that tells a caller nothing they may not know: whether the goal is there for them, then its state, its quarter, its people.
 * `lenient` is for a link the target already holds, which stays when something else about the target changes: only its quarter is checked
 * again (the period may have moved), never whether the goal is still active.
 */
export async function checkGoal(ctx: WsContext, id: string, subjects: readonly string[], from: string, to: string, lenient = false): Promise<ObjectiveRow> {
  const row = await loadObjective(ctx, id);
  if (row === null || !(await canRead(ctx, row))) throw goalRefusal('goal_unknown');
  if (!lenient && row.state !== 'active') throw goalRefusal('goal_not_active');
  if (row.period_from > to || row.period_to < from) throw goalRefusal('goal_period');
  if (!lenient) {
    const theirs = await wsFirst<{ hit: number }>(ctx, `SELECT 1 AS hit FROM ws_objective o WHERE o.id = :id AND ${WORKS_TOWARD_SQL}`, { id, subjects: JSON.stringify(subjects) });
    if (theirs === null) throw goalRefusal('goal_not_theirs');
  }
  return row;
}
