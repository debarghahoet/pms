// Shared Slash-and-Reparent helper (D-P3, pilot branch):
// When a person node is slashed/deactivated:
//   - If they are a Department Head (or root with no manager), their active direct reports become UNASSIGNED (manager = null).
//   - Otherwise, all direct reports shift up to the slashed person's previous primary manager.
//   - Open `org_unit_head` rows pointing to the slashed person are closed/removed so no unit points to an exited head.
//   - `org_ancestor` closure depths are updated atomically in the same D1 batch.
import { uuid } from '@pms/platform/ids';
import { primaryLine } from '@pms/policy';
import { activePerson, prepare, type Stmt, wsAll, wsFirst, type WsContext } from '../core/index.ts';

const LINE = primaryLine('rl');
const HEAD_IN_FORCE = `valid_from <= :today AND (valid_to IS NULL OR valid_to > :today)`;

export interface SlashPlan {
  readonly reportIds: readonly string[];
  readonly newManagerId: string | null;
  readonly becameUnassigned: boolean;
  readonly headsCleared: number;
  readonly stmts: readonly Stmt[];
}

export async function buildSlashPlan(ctx: WsContext, personId: string): Promise<SlashPlan> {
  const [managerRow, reports, headRows] = await Promise.all([
    wsFirst<{ manager_person_id: string }>(
      ctx,
      `SELECT rl.manager_person_id FROM reporting_line rl WHERE rl.person_id = :p AND ${LINE} ORDER BY rl.valid_from DESC LIMIT 1`,
      { p: personId, today: ctx.today },
    ),
    wsAll<{ person_id: string }>(
      ctx,
      `SELECT rl.person_id FROM reporting_line rl JOIN person p ON p.id = rl.person_id
        WHERE rl.manager_person_id = :p AND ${LINE} AND ${activePerson('p')}`,
      { p: personId, today: ctx.today },
    ),
    wsAll<{ id: string; kind: string }>(
      ctx,
      `SELECT h.id, u.kind FROM org_unit_head h JOIN org_unit u ON u.id = h.org_unit_id
        WHERE h.head_person_id = :p AND h.${HEAD_IN_FORCE}`,
      { p: personId, today: ctx.today },
    ),
  ]);

  const reportIds = reports.map((r) => r.person_id);
  const currentManagerId = managerRow?.manager_person_id ?? null;
  const isDeptHead = headRows.some((h) => h.kind === 'department');
  // D-P3: Department Head (or root with no manager) -> reports become unassigned; otherwise shift up to previous parent.
  const newManagerId = isDeptHead || currentManagerId === null ? null : currentManagerId;
  const becameUnassigned = newManagerId === null && reportIds.length > 0;

  const stmts: Stmt[] = [];

  // 1. Clear open org_unit_head rows for the slashed person.
  if (headRows.length > 0) {
    stmts.push(
      prepare(
        ctx.db,
        `UPDATE org_unit_head SET valid_to = :today WHERE head_person_id = :p AND valid_to IS NULL AND valid_from < :today`,
        { p: personId, today: ctx.today },
      ),
      prepare(
        ctx.db,
        `DELETE FROM org_unit_head WHERE head_person_id = :p AND valid_to IS NULL AND valid_from >= :today`,
        { p: personId, today: ctx.today },
      ),
    );
  }

  // 2. End incoming reporting lines (reports -> slashed person) and slashed person's outgoing line.
  stmts.push(
    prepare(
      ctx.db,
      `UPDATE reporting_line SET valid_to = :today WHERE (manager_person_id = :p OR person_id = :p)
          AND kind = 'primary' AND voided_at IS NULL AND valid_from < :today AND (valid_to IS NULL OR valid_to > :today)`,
      { p: personId, today: ctx.today },
    ),
    prepare(
      ctx.db,
      `UPDATE reporting_line SET voided_at = :now WHERE (manager_person_id = :p OR person_id = :p)
          AND kind = 'primary' AND voided_at IS NULL AND valid_from >= :today`,
      { p: personId, now: ctx.now, today: ctx.today },
    ),
  );

  // 3. If mid-level node with a parent manager, reconnect each direct report to newManagerId.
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

  // 4. Maintain org_ancestor closure table BEFORE severing personId's own ancestor/descendant rows.
  if (newManagerId !== null) {
    stmts.push(
      prepare(
        ctx.db,
        `UPDATE org_ancestor SET depth = depth - 1
          WHERE ancestor_id IN (SELECT ancestor_id FROM org_ancestor WHERE descendant_id = :p AND ancestor_id <> :p)
            AND descendant_id IN (SELECT descendant_id FROM org_ancestor WHERE ancestor_id = :p AND descendant_id <> :p)
            AND depth > 1`,
        { p: personId },
      ),
    );
  } else {
    stmts.push(
      prepare(
        ctx.db,
        `DELETE FROM org_ancestor
          WHERE ancestor_id IN (SELECT ancestor_id FROM org_ancestor WHERE descendant_id = :p)
            AND descendant_id IN (SELECT descendant_id FROM org_ancestor WHERE ancestor_id = :p AND descendant_id <> :p)`,
        { p: personId },
      ),
    );
  }
  stmts.push(
    prepare(
      ctx.db,
      `DELETE FROM org_ancestor WHERE (ancestor_id = :p AND descendant_id <> :p) OR (descendant_id = :p AND ancestor_id <> :p)`,
      { p: personId },
    ),
  );

  return {
    reportIds,
    newManagerId,
    becameUnassigned,
    headsCleared: headRows.length,
    stmts,
  };
}
