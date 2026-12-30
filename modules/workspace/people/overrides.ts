// The pilot's manual org overrides (D-P5), written from the workspace's People edits as well as from the org tree: an admin's
// change to a person's manager, department, pod, position or designation is stamped in `pilot_org_override`, and the Keka
// webhook then leaves that field alone. Only a Worker with PRODUCT = "pilot" does any of this; the full product has no such table in use.
import { AppError } from '@pms/platform/errors';
import { prepare, type Stmt, type WsContext, type WsGuard } from '../core/index.ts';

/** The five fields an admin can pin against Keka. Mirrors `PILOT_OVERRIDE_FIELDS` in the contracts. */
export type OrgOverrideField = 'manager' | 'department' | 'pod' | 'position' | 'designation';

/** True on the pilot site (PRODUCT = "pilot"). */
export const isPilot = (ctx: Pick<WsContext, 'env'>): boolean => ctx.env.PRODUCT === 'pilot';

/**
 * The reason on a 'manager' override that the org tree wrote itself, because the tree moved someone's line (joining a pod, a new pod
 * head, a pod removed, a new department head picking up the unassigned). It keeps Keka's manager out, exactly as a line set by hand
 * does, but it is not a pin: the next pod change still moves that person. A line an admin sets by hand has any other reason (or none).
 */
export const POD_LINE_REASON = 'Placed by the org tree';

/** SQL: `personExpr` has a manager pinned by hand, one the pod's moves must leave alone (a pod-written override is not a pin). */
export const pinnedManagerSql = (personExpr: string): string =>
  `EXISTS (SELECT 1 FROM pilot_org_override pin WHERE pin.person_id = ${personExpr} AND pin.field = 'manager' AND pin.reason IS NOT '${POD_LINE_REASON}')`;

/** Stamps (or re-stamps) the override of one field of one person, by the acting admin, from now. */
export function upsertOrgOverrideStmt(ctx: WsContext, personId: string, field: OrgOverrideField, reason: string | null): Stmt {
  return prepare(
    ctx.db,
    `INSERT INTO pilot_org_override (person_id, field, set_by, set_at, reason, keka_value, created_at, updated_at, version)
     VALUES (:p, :field, :by, :now, :reason, NULL, :now, :now, 1)
     ON CONFLICT (person_id, field) DO UPDATE SET
       set_by = excluded.set_by,
       set_at = excluded.set_at,
       reason = CASE WHEN excluded.reason IS NOT NULL THEN excluded.reason
                     WHEN pilot_org_override.reason IS '${POD_LINE_REASON}' THEN NULL
                     ELSE pilot_org_override.reason END,
       updated_at = excluded.updated_at,
       version = pilot_org_override.version + 1`,
    { p: personId, field, by: ctx.actor.personId, now: ctx.now, reason },
  );
}

/**
 * The org tree moved these people's reporting line (a pod's doing): Keka's manager no longer wins for them (K1/R1), but the next
 * pod move still may move them. Never touches a line pinned by hand, which keeps its own reason.
 */
export function podLineOverrideStmts(ctx: WsContext, personIds: readonly string[]): Stmt[] {
  return personIds.map((personId) =>
    prepare(
      ctx.db,
      `INSERT INTO pilot_org_override (person_id, field, set_by, set_at, reason, keka_value, created_at, updated_at, version)
       VALUES (:p, 'manager', :by, :now, :reason, NULL, :now, :now, 1)
       ON CONFLICT (person_id, field) DO UPDATE SET set_by = excluded.set_by, set_at = excluded.set_at, updated_at = excluded.updated_at,
         version = pilot_org_override.version + 1
         WHERE pilot_org_override.reason IS excluded.reason`,
      { p: personId, by: ctx.actor.personId, now: ctx.now, reason: POD_LINE_REASON },
    ),
  );
}

/**
 * A guard for a batch that moves `personIds` because of a pod: none of them has had a manager pinned by hand since the read.
 * Tested in the write's own transaction; the refusal is CONFLICT_STALE, the answer to losing a race.
 */
export function noPinnedManagerGuard(tag: string, personIds: readonly string[]): WsGuard {
  return {
    ok: `NOT EXISTS (SELECT 1 FROM json_each(:g${tag}Ids) j WHERE ${pinnedManagerSql('j.value')})`,
    params: { [`g${tag}Ids`]: JSON.stringify(personIds) },
    error: () => new AppError('CONFLICT_STALE', { reason: 'manager_pinned' }),
  };
}

/** SQL: the open self-feedback requests of `:ids` asked by anyone but `:m`, the ones a moved reporting line withdraws. */
const STALE_REQUESTS = `SELECT id FROM pilot_self_feedback WHERE state = 'requested' AND requested_by IS NOT :m AND person_id IN (SELECT value FROM json_each(:ids))`;

/**
 * A reporting line moved: an open self-feedback request asked by anyone but the new manager is withdrawn in the same batch, so it
 * cannot block the new manager's own ask (only the asker could withdraw it, and the asker has often lost sight of the person).
 * Before the request is cancelled (both select it while it is still open), its inbox item is settled and its email, if not sent yet, is
 * suppressed (P12 review P12-ACC-1): the person is no longer asked. The item's dedupe key and the outbox's natural key and template are
 * modules/pilot/notify's (`sf_asked:<id>`, `pilot-sf-asked:<id>`, PLT-02), written out here because this module never imports the pilot's.
 */
export function withdrawStaleSelfFeedbackStmts(ctx: WsContext, personIds: readonly string[], newManagerId: string | null): Stmt[] {
  const params = { now: ctx.now, m: newManagerId, ids: JSON.stringify(personIds) };
  return [
    prepare(
      ctx.db,
      `UPDATE pilot_notification SET done_at = :now, updated_at = :now, version = version + 1
        WHERE kind = 'self_feedback_asked' AND done_at IS NULL AND dedupe_key IN (SELECT 'sf_asked:' || id FROM (${STALE_REQUESTS}))`,
      params,
    ),
    prepare(
      ctx.db,
      `UPDATE notification SET status = 'suppressed'
        WHERE template_key = 'PLT-02' AND status = 'pending' AND natural_key IN (SELECT 'pilot-sf-asked:' || id FROM (${STALE_REQUESTS}))`,
      { m: newManagerId, ids: params.ids },
    ),
    prepare(ctx.db, `UPDATE pilot_self_feedback SET state = 'cancelled', updated_at = :now, version = version + 1 WHERE id IN (${STALE_REQUESTS})`, params),
  ];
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

/**
 * An admin set a person's company code from `before` to `after`: the Keka mismatches that this puts right are cleared now, without
 * waiting for the next import. Those it does not put right stay.
 */
export function clearCodeMismatchStmts(ctx: WsContext, personId: string, before: string | null, after: string | null): Stmt[] {
  return [
    // their code now is what Keka has
    prepare(ctx.db, `DELETE FROM pilot_keka_mismatch WHERE person_id = :p AND kind IN ('company_code_differs', 'email_matches_code_differs') AND keka_code = :code`, { p: personId, code: after }),
    // they no longer hold the code someone else has in Keka
    prepare(ctx.db, `DELETE FROM pilot_keka_mismatch WHERE person_id = :p AND kind = 'code_matches_email_differs' AND keka_code IS NOT :code`, { p: personId, code: after }),
    prepare(ctx.db, `DELETE FROM pilot_keka_mismatch WHERE kind = 'company_code_taken' AND keka_code = :before AND keka_code IS NOT :code`, { before, code: after }),
  ];
}

/**
 * An admin changed a person's work address before their first sign-in: what that puts right in the Keka list is cleared now.
 * `company` is whether the new address is on a company domain.
 */
export function clearAddressMismatchStmts(ctx: WsContext, personId: string, email: string, company: boolean): Stmt[] {
  return [
    prepare(ctx.db, `DELETE FROM pilot_keka_mismatch WHERE person_id = :p AND kind = 'email_differs' AND lower(keka_email) = :email`, { p: personId, email }),
    ...(company ? [prepare(ctx.db, `DELETE FROM pilot_keka_mismatch WHERE person_id = :p AND kind = 'no_company_address'`, { p: personId })] : []),
  ];
}
