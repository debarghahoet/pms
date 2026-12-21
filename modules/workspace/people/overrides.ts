// The pilot's manual org overrides (D-P5), written from the workspace's People edits as well as from the org tree: an admin's
// change to a person's manager, department, pod, position or designation is stamped in `pilot_org_override`, and the Keka
// webhook then leaves that field alone. Only a Worker with PRODUCT = "pilot" does any of this; the full product has no such table in use.
import { prepare, type Stmt, type WsContext } from '../core/index.ts';

/** The five fields an admin can pin against Keka. Mirrors `PILOT_OVERRIDE_FIELDS` in the contracts. */
export type OrgOverrideField = 'manager' | 'department' | 'pod' | 'position' | 'designation';

/** True on the pilot site (PRODUCT = "pilot"). */
export const isPilot = (ctx: Pick<WsContext, 'env'>): boolean => ctx.env.PRODUCT === 'pilot';

/** Stamps (or re-stamps) the override of one field of one person, by the acting admin, from now. */
export function upsertOrgOverrideStmt(ctx: WsContext, personId: string, field: OrgOverrideField, reason: string | null): Stmt {
  return prepare(
    ctx.db,
    `INSERT INTO pilot_org_override (person_id, field, set_by, set_at, reason, keka_value, created_at, updated_at, version)
     VALUES (:p, :field, :by, :now, :reason, NULL, :now, :now, 1)
     ON CONFLICT (person_id, field) DO UPDATE SET
       set_by = excluded.set_by,
       set_at = excluded.set_at,
       reason = COALESCE(excluded.reason, pilot_org_override.reason),
       updated_at = excluded.updated_at,
       version = pilot_org_override.version + 1`,
    { p: personId, field, by: ctx.actor.personId, now: ctx.now, reason },
  );
}

/**
 * What a department change leaves behind: the person's pod belongs to the department they left, and so does their position.
 * End the pod membership (or remove it, if it began today) and drop the old department's position assignment.
 */
export function leaveDepartmentStmts(ctx: WsContext, personId: string, oldDepartmentId: string | null, keepPod = false): Stmt[] {
  const stmts: Stmt[] = [];
  if (!keepPod) {
    stmts.push(
      prepare(ctx.db, `UPDATE person_org_unit SET valid_to = :today WHERE person_id = :p AND kind = 'pod' AND valid_to IS NULL AND valid_from < :today`, { p: personId, today: ctx.today }),
      prepare(ctx.db, `DELETE FROM person_org_unit WHERE person_id = :p AND kind = 'pod' AND valid_to IS NULL AND valid_from >= :today`, { p: personId, today: ctx.today }),
    );
  }
  if (oldDepartmentId !== null) {
    stmts.push(prepare(ctx.db, `DELETE FROM pilot_position_assignment WHERE person_id = :p AND department_id = :d`, { p: personId, d: oldDepartmentId }));
  }
  return stmts;
}
