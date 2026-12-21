// Shared Slash-and-Reparent helper (D-P3, pilot branch). When a person node is slashed/deactivated:
//   - If they are a Department Head (or root with no manager), their reports become UNASSIGNED (manager = null).
//   - Otherwise all their reports shift up to the first ACTIVE person above them (their manager, or the nearest active
//     ancestor when the manager has left already), so nobody is moved onto someone who has exited.
//   - A "report" is anyone not exited who has the slashed person as primary manager (active, on notice, suspended, not yet
//     joined): the same set is ended and re-inserted, so nobody is left pointing at the person who left.
//   - Open `org_unit_head` rows of the slashed person are closed/removed, so no unit points to an exited head.
//   - `org_ancestor` closure rows are rebuilt in the same batch (set-based: three statements however many reports).
//
// The plan is read first and written in ONE batch. The batch must carry `plan.guards`: they re-test, inside the write's
// transaction, what the plan was read from (the slashed person's manager and department-headship, the chosen new manager still
// active, the open incoming lines exactly the planned ones), so a rival write between the read and the write makes this one
// fail with CONFLICT_STALE instead of moving someone onto a person who has just left or missing someone who just arrived.
import { uuid } from '@pms/platform/ids';
import { AppError } from '@pms/platform/errors';
import { primaryLine } from '@pms/policy';
import { activePerson, CHAIN_UP_SQL, prepare, type Stmt, wsAll, wsRead, type WsContext, type WsGuard } from '../core/index.ts';
import { withdrawStaleSelfFeedbackStmts } from './overrides.ts';

const LINE = primaryLine('rl');
const HEAD_IN_FORCE = `valid_from <= :today AND (valid_to IS NULL OR valid_to > :today)`;

const stale = (reason: string): AppError => new AppError('CONFLICT_STALE', { reason });

export interface SlashPlan {
  /** Everyone not exited with the slashed person as primary manager, in the order they are moved. */
  readonly reportIds: readonly string[];
  /** Where they go: the first active person above, or null (unassigned). */
  readonly newManagerId: string | null;
  readonly becameUnassigned: boolean;
  readonly headsCleared: number;
  readonly stmts: readonly Stmt[];
  /** Pass to `wsWrite`'s `guards` with `stmts`; each fails as CONFLICT_STALE. */
  readonly guards: readonly WsGuard[];
}

/** The ids as one JSON array parameter, for `json_each`. */
export const idsParam = (ids: readonly string[]): string => JSON.stringify(ids);

/** The people who report to `personId` now and have not exited: the one set the plan reads, ends, moves and guards. */
export async function reportsToMove(ctx: WsContext, personId: string): Promise<string[]> {
  const rows = await wsAll<{ person_id: string }>(
    ctx,
    `SELECT rl.person_id FROM reporting_line rl JOIN person p ON p.id = rl.person_id
      WHERE rl.manager_person_id = :p AND ${LINE} AND p.status <> 'exited' ORDER BY rl.person_id`,
    { p: personId, today: ctx.today },
  );
  return rows.map((r) => r.person_id);
}

/**
 * The statements that re-attach each of `personIds` (and everyone below them) under `managerId`, or under nobody: the closure
 * rows from their old ancestors go and the new manager's chain is copied in. Set-based, so it costs the same however many people.
 * The lines themselves are the caller's. `personIds` must be siblings' subtrees (none below another), as a manager's direct reports are.
 */
export function reattachClosureStmts(ctx: WsContext, personIds: readonly string[], managerId: string | null): Stmt[] {
  if (personIds.length === 0) return [];
  const ids = { ids: idsParam(personIds) };
  const stmts: Stmt[] = [
    // a person whose closure was never seeded still gets their own row, so the moves below see their subtree
    prepare(ctx.db, `INSERT OR IGNORE INTO org_ancestor (ancestor_id, descendant_id, depth) SELECT value, value, 0 FROM json_each(:ids)`, ids),
    prepare(
      ctx.db,
      `DELETE FROM org_ancestor
        WHERE descendant_id IN (SELECT descendant_id FROM org_ancestor WHERE ancestor_id IN (SELECT value FROM json_each(:ids)))
          AND ancestor_id NOT IN (SELECT descendant_id FROM org_ancestor WHERE ancestor_id IN (SELECT value FROM json_each(:ids)))`,
      ids,
    ),
  ];
  if (managerId !== null) {
    stmts.push(
      prepare(ctx.db, `INSERT OR IGNORE INTO org_ancestor (ancestor_id, descendant_id, depth) VALUES (:m, :m, 0)`, { m: managerId }),
      prepare(
        ctx.db,
        `INSERT OR IGNORE INTO org_ancestor (ancestor_id, descendant_id, depth)
         SELECT sup.ancestor_id, sub.descendant_id, sup.depth + 1 + sub.depth
           FROM org_ancestor sup JOIN org_ancestor sub ON sub.ancestor_id IN (SELECT value FROM json_each(:ids))
          WHERE sup.descendant_id = :m`,
        { ...ids, m: managerId },
      ),
    );
  }
  return stmts;
}

/**
 * A guard for a batch that makes `managerId` the manager of each of `movedIds`: nobody in the list may be above the manager
 * (that would make a loop). Tested in the write's own transaction; the refusal is CONFLICT_STALE, the answer to losing a race.
 * `tag` keeps parameter names apart when one write carries several.
 */
export function noLoopGuard(ctx: WsContext, tag: string, managerId: string, movedIds: readonly string[]): WsGuard {
  const up = CHAIN_UP_SQL.replaceAll(':p', `:g${tag}Up`);
  const moved = `SELECT value FROM json_each(:g${tag}Moved)`;
  return {
    ok: `NOT EXISTS (SELECT 1 FROM (${moved}) WHERE value = :g${tag}Up) AND NOT EXISTS (SELECT 1 FROM (${up}) WHERE manager_id IN (${moved}))`,
    params: { [`g${tag}Up`]: managerId, [`g${tag}Moved`]: idsParam(movedIds), today: ctx.today },
    error: () => stale('manager_loop'),
  };
}

/** A guard that `personId` is still active (has not left, is not suspended). */
export function stillActiveGuard(tag: string, personId: string): WsGuard {
  return {
    ok: `EXISTS (SELECT 1 FROM person g${tag} WHERE g${tag}.id = :g${tag}Id AND ${activePerson(`g${tag}`)})`,
    params: { [`g${tag}Id`]: personId },
    error: () => stale('manager_gone'),
  };
}

export async function buildSlashPlan(ctx: WsContext, personId: string): Promise<SlashPlan> {
  const [chainRows, reportRows, headRowsRaw, managerRows] = await wsRead(ctx, [
    // everyone above, nearest first, with whether they are active: the new manager is the first who is
    prepare(
      ctx.db,
      `SELECT c.manager_id, CASE WHEN ${activePerson('m')} THEN 1 ELSE 0 END AS active
         FROM (${CHAIN_UP_SQL}) c JOIN person m ON m.id = c.manager_id ORDER BY c.depth, c.manager_id`,
      { p: personId, today: ctx.today },
    ),
    prepare(
      ctx.db,
      `SELECT rl.person_id FROM reporting_line rl JOIN person p ON p.id = rl.person_id
        WHERE rl.manager_person_id = :p AND ${LINE} AND p.status <> 'exited' ORDER BY rl.person_id`,
      { p: personId, today: ctx.today },
    ),
    prepare(
      ctx.db,
      `SELECT h.id, u.kind FROM org_unit_head h JOIN org_unit u ON u.id = h.org_unit_id
        WHERE h.head_person_id = :p AND h.${HEAD_IN_FORCE}`,
      { p: personId, today: ctx.today },
    ),
    prepare(ctx.db, `SELECT rl.manager_person_id FROM reporting_line rl WHERE rl.person_id = :p AND ${LINE} ORDER BY rl.valid_from DESC LIMIT 1`, { p: personId, today: ctx.today }),
  ]);
  const chain = (chainRows ?? []).map((r) => ({ manager_id: String(r.manager_id), active: Number(r.active) }));
  const reportIds = (reportRows ?? []).map((r) => String(r.person_id));
  const headRows = (headRowsRaw ?? []).map((r) => ({ id: String(r.id), kind: String(r.kind) }));
  const currentManager = managerRows?.[0] === undefined ? null : { manager_person_id: String(managerRows[0].manager_person_id) };
  const currentManagerId = currentManager?.manager_person_id ?? null;
  const deptHeads = headRows.filter((h) => h.kind === 'department').length;
  // D-P3: a Department Head (or someone with nobody above) -> reports become unassigned; otherwise they shift up to the first active person above.
  const newManagerId = deptHeads > 0 || currentManagerId === null ? null : (chain.find((c) => c.active === 1)?.manager_id ?? null);
  const becameUnassigned = newManagerId === null && reportIds.length > 0;

  const stmts: Stmt[] = [];

  // 1. Clear open org_unit_head rows for the slashed person. Always, not only for the rows the read found: the statements match
  //    by head and do nothing when there are none, and a rival who names the person a head between the read and the write
  //    must not leave an exited person as the open head of a unit.
  stmts.push(
    prepare(ctx.db, `UPDATE org_unit_head SET valid_to = :today WHERE head_person_id = :p AND valid_to IS NULL AND valid_from < :today`, { p: personId, today: ctx.today }),
    prepare(ctx.db, `DELETE FROM org_unit_head WHERE head_person_id = :p AND valid_to IS NULL AND valid_from >= :today`, { p: personId, today: ctx.today }),
  );

  // 2. End the slashed person's own line and the lines of exactly the reports that are moved.
  const ended = `kind = 'primary' AND voided_at IS NULL`;
  const moved = `manager_person_id = :p AND person_id IN (SELECT value FROM json_each(:ids))`;
  const ids = idsParam(reportIds);
  stmts.push(
    prepare(
      ctx.db,
      `UPDATE reporting_line SET valid_to = :today WHERE (person_id = :p OR (${moved})) AND ${ended}
          AND valid_from < :today AND (valid_to IS NULL OR valid_to > :today)`,
      { p: personId, ids, today: ctx.today },
    ),
    prepare(ctx.db, `UPDATE reporting_line SET voided_at = :now WHERE (person_id = :p OR (${moved})) AND ${ended} AND valid_from >= :today`, {
      p: personId,
      ids,
      now: ctx.now,
      today: ctx.today,
    }),
  );

  // 3. Reconnect each moved report to the new manager.
  if (newManagerId !== null) {
    for (const reportId of reportIds) {
      stmts.push(
        prepare(
          ctx.db,
          `INSERT INTO reporting_line (id, person_id, manager_person_id, kind, valid_from, valid_to, source, created_at)
           VALUES (:id, :r, :m, 'primary', :today, NULL, 'succession', :now)`,
          { id: uuid(), r: reportId, m: newManagerId, today: ctx.today, now: ctx.now },
        ),
      );
    }
  }

  // 3a. Their open self-feedback requests from the person who left (or anyone but the new manager) no longer block the new manager.
  if (reportIds.length > 0) stmts.push(...withdrawStaleSelfFeedbackStmts(ctx, reportIds, newManagerId));

  // 3b. A manager pinned by hand to the person who left no longer pins anything (the pilot's override table; absent elsewhere is harmless).
  if (reportIds.length > 0) {
    stmts.push(prepare(ctx.db, `DELETE FROM pilot_org_override WHERE field = 'manager' AND person_id IN (SELECT value FROM json_each(:ids))`, { ids }));
  }

  // 4. The closure: the reports' subtrees leave the slashed person (and everything above) and take the new manager's chain;
  //    then the slashed person's own rows go, but their self-row stays.
  stmts.push(...reattachClosureStmts(ctx, reportIds, newManagerId));
  stmts.push(
    prepare(ctx.db, `DELETE FROM org_ancestor WHERE (ancestor_id = :p AND descendant_id <> :p) OR (descendant_id = :p AND ancestor_id <> :p)`, { p: personId }),
  );

  const guards: WsGuard[] = [
    // what the plan was read from: who is above the slashed person...
    {
      ok: `(SELECT rl.manager_person_id FROM reporting_line rl WHERE rl.person_id = :gSlashed AND ${LINE} ORDER BY rl.valid_from DESC LIMIT 1) IS :gSlashedManager`,
      params: { gSlashed: personId, gSlashedManager: currentManagerId, today: ctx.today },
      error: () => stale('manager_changed'),
    },
    // ...whether they head a department...
    {
      ok: `(SELECT COUNT(*) FROM org_unit_head h JOIN org_unit u ON u.id = h.org_unit_id
           WHERE h.head_person_id = :gSlashed AND u.kind = 'department' AND h.${HEAD_IN_FORCE}) = :gDeptHeads`,
      params: { gSlashed: personId, gDeptHeads: deptHeads, today: ctx.today },
      error: () => stale('headship_changed'),
    },
    // ...and exactly who reports to them: nobody arrived or left (or was moved by a rival slash) since the read.
    {
      ok: `(SELECT COUNT(*) FROM reporting_line rl JOIN person x ON x.id = rl.person_id WHERE rl.manager_person_id = :gSlashed AND ${LINE} AND x.status <> 'exited') = :gCount
           AND NOT EXISTS (SELECT 1 FROM reporting_line rl JOIN person x ON x.id = rl.person_id
                            WHERE rl.manager_person_id = :gSlashed AND ${LINE} AND x.status <> 'exited' AND rl.person_id NOT IN (SELECT value FROM json_each(:gIds)))`,
      params: { gSlashed: personId, gCount: reportIds.length, gIds: ids, today: ctx.today },
      error: () => stale('reports_changed'),
    },
  ];
  // the chosen new manager is still active (a head and their report leaving at the same moment must not move the report onto the head)
  if (newManagerId !== null) guards.push(stillActiveGuard('Mgr', newManagerId));

  return { reportIds, newManagerId, becameUnassigned, headsCleared: headRows.length, stmts, guards };
}
