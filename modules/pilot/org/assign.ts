// Member assignment (manager, department, pod, position, designation) with manual override tracking (D-P5),
// override reset, and explicit slash-and-reparent action (D-P3) — API-397 to API-399.
import { endSessionsStmt } from '@pms/access';
import type { PilotOrgSlashResult, PilotOverrideField } from '@pms/contracts/api';
import { uuid } from '@pms/platform/ids';
import {
  activity,
  audit,
  buildSlashPlan,
  conflict,
  forbidden,
  invalid,
  isActivePerson,
  notFound,
  prepare,
  type Stmt,
  wsFirst,
  wsWrite,
  type WsContext,
} from '@pms/workspace';
import { listActivePodsInDept } from './tree.ts';

function requireAdmin(ctx: WsContext): void {
  if (!ctx.actor.isAdmin) throw forbidden('pilot_org_admin_only');
}

export function managerUpdateStmts(ctx: WsContext, personId: string, managerId: string | null, source: 'succession' | 'load'): Stmt[] {
  const stmts: Stmt[] = [
    prepare(
      ctx.db,
      `UPDATE reporting_line SET valid_to = :today WHERE person_id = :p AND kind = 'primary' AND voided_at IS NULL
          AND valid_from < :today AND (valid_to IS NULL OR valid_to > :today)`,
      { p: personId, today: ctx.today },
    ),
    prepare(ctx.db, `UPDATE reporting_line SET voided_at = :now WHERE person_id = :p AND kind = 'primary' AND voided_at IS NULL AND valid_from >= :today`, {
      p: personId,
      now: ctx.now,
      today: ctx.today,
    }),
  ];
  if (managerId !== null) {
    stmts.push(
      prepare(
        ctx.db,
        `INSERT INTO reporting_line (id, person_id, manager_person_id, kind, valid_from, valid_to, source, created_at)
         VALUES (:id, :p, :m, 'primary', :today, NULL, :source, :now)`,
        { id: uuid(), p: personId, m: managerId, today: ctx.today, source, now: ctx.now },
      ),
    );
  }
  stmts.push(
    prepare(ctx.db, 'INSERT OR IGNORE INTO org_ancestor (ancestor_id, descendant_id, depth) VALUES (:p, :p, 0)', { p: personId }),
    prepare(
      ctx.db,
      `DELETE FROM org_ancestor WHERE descendant_id IN (SELECT descendant_id FROM org_ancestor WHERE ancestor_id = :p)
          AND ancestor_id NOT IN (SELECT descendant_id FROM org_ancestor WHERE ancestor_id = :p)`,
      { p: personId },
    ),
  );
  if (managerId !== null) {
    stmts.push(
      prepare(ctx.db, 'INSERT OR IGNORE INTO org_ancestor (ancestor_id, descendant_id, depth) VALUES (:m, :m, 0)', { m: managerId }),
      prepare(
        ctx.db,
        `INSERT OR IGNORE INTO org_ancestor (ancestor_id, descendant_id, depth)
         SELECT sup.ancestor_id, sub.descendant_id, sup.depth + 1 + sub.depth
           FROM org_ancestor sup JOIN org_ancestor sub ON sub.ancestor_id = :p WHERE sup.descendant_id = :m`,
        { p: personId, m: managerId },
      ),
    );
  }
  return stmts;
}

export function unitAssignStmts(
  ctx: WsContext,
  personId: string,
  kind: 'department' | 'pod',
  unitId: string | null,
  source: 'hr' | 'app' | 'load',
): Stmt[] {
  const stmts: Stmt[] = [
    prepare(ctx.db, `UPDATE person_org_unit SET valid_to = :today WHERE person_id = :p AND kind = :k AND valid_to IS NULL AND valid_from < :today`, {
      p: personId,
      k: kind,
      today: ctx.today,
    }),
    prepare(ctx.db, `DELETE FROM person_org_unit WHERE person_id = :p AND kind = :k AND valid_to IS NULL AND valid_from >= :today`, {
      p: personId,
      k: kind,
      today: ctx.today,
    }),
  ];
  if (unitId !== null) {
    const setBy = ctx.actor.personId === 'system-keka' ? null : ctx.actor.personId;
    stmts.push(
      prepare(
        ctx.db,
        `INSERT INTO person_org_unit (id, person_id, org_unit_id, kind, valid_from, valid_to, source, set_by_person_id, created_at)
         VALUES (:id, :p, :u, :k, :today, NULL, :source, :by, :now)`,
        { id: uuid(), p: personId, u: unitId, k: kind, today: ctx.today, source: kind === 'pod' ? 'app' : source, by: setBy, now: ctx.now },
      ),
    );
  }
  return stmts;
}

function upsertOverrideStmt(ctx: WsContext, personId: string, field: PilotOverrideField, reason: string | null): Stmt {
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
 * Checks if making `managerId` the manager of `personId` would create a cycle in `org_ancestor`.
 */
async function wouldCycle(ctx: WsContext, personId: string, managerId: string): Promise<boolean> {
  if (personId === managerId) return true;
  const hit = await wsFirst(ctx, `SELECT 1 AS hit FROM org_ancestor WHERE ancestor_id = :p AND descendant_id = :m LIMIT 1`, { p: personId, m: managerId });
  return hit !== null;
}

export async function assignMember(
  ctx: WsContext,
  personId: string,
  body: {
    departmentId?: string | null | undefined;
    podId?: string | null | undefined;
    managerId?: string | null | undefined;
    positionId?: string | null | undefined;
    designation?: string | null | undefined;
    overrideReason?: string | undefined;
  },
): Promise<{ ok: true; overriddenFields: PilotOverrideField[] }> {
  requireAdmin(ctx);
  const person = await wsFirst<{ id: string; status: string; department_id: string | null }>(
    ctx,
    `SELECT id, status, department_id FROM person WHERE id = :id`,
    { id: personId },
  );
  if (person === null) throw notFound('person_unknown');
  if (person.status === 'exited') throw conflict('person_deactivated');

  const stmts: Stmt[] = [];
  const overriddenFields: PilotOverrideField[] = [];
  const reason = body.overrideReason ?? null;
  const targetDeptId = body.departmentId !== undefined ? body.departmentId : person.department_id;

  if (body.departmentId !== undefined) {
    if (body.departmentId !== null) {
      const dept = await wsFirst(ctx, `SELECT 1 AS hit FROM org_unit WHERE id = :id AND kind = 'department' AND archived = 0`, { id: body.departmentId });
      if (dept === null) throw invalid(['departmentId'], 'department_not_found');
    }
    stmts.push(
      prepare(ctx.db, `UPDATE person SET department_id = :dept, updated_at = :now, version = version + 1 WHERE id = :p`, {
        dept: body.departmentId,
        now: ctx.now,
        p: personId,
      }),
      ...unitAssignStmts(ctx, personId, 'department', body.departmentId, 'hr'),
      upsertOverrideStmt(ctx, personId, 'department', reason),
    );
    overriddenFields.push('department');
  }

  if (body.podId !== undefined) {
    if (body.podId !== null) {
      if (targetDeptId === null) throw invalid(['podId'], 'department_required_for_pod');
      const allowedPods = await listActivePodsInDept(ctx, targetDeptId);
      if (!allowedPods.has(body.podId)) throw invalid(['podId'], 'pod_not_in_department');
    }
    stmts.push(...unitAssignStmts(ctx, personId, 'pod', body.podId, 'app'), upsertOverrideStmt(ctx, personId, 'pod', reason));
    overriddenFields.push('pod');
  }

  if (body.managerId !== undefined) {
    if (body.managerId !== null) {
      if (!(await isActivePerson(ctx, body.managerId))) throw invalid(['managerId'], 'manager_not_found');
      if (await wouldCycle(ctx, personId, body.managerId)) throw invalid(['managerId'], 'manager_cycle');
    }
    stmts.push(...managerUpdateStmts(ctx, personId, body.managerId, 'succession'), upsertOverrideStmt(ctx, personId, 'manager', reason));
    overriddenFields.push('manager');
  }

  if (body.positionId !== undefined) {
    if (body.positionId === null) {
      if (targetDeptId !== null) {
        stmts.push(prepare(ctx.db, `DELETE FROM pilot_position_assignment WHERE person_id = :p AND department_id = :dept`, { p: personId, dept: targetDeptId }));
      } else {
        stmts.push(prepare(ctx.db, `DELETE FROM pilot_position_assignment WHERE person_id = :p`, { p: personId }));
      }
    } else {
      const pos = await wsFirst<{ id: string; department_id: string }>(
        ctx,
        `SELECT id, department_id FROM pilot_position WHERE id = :id AND archived = 0`,
        { id: body.positionId },
      );
      if (pos === null) throw invalid(['positionId'], 'position_not_found');
      if (targetDeptId !== null && pos.department_id !== targetDeptId) throw invalid(['positionId'], 'position_wrong_department');
      const effectiveDept = pos.department_id;
      const orgUnitId = body.podId !== undefined ? body.podId : null;
      stmts.push(
        prepare(
          ctx.db,
          `INSERT INTO pilot_position_assignment (id, person_id, department_id, org_unit_id, position_id, source, is_override, override_by, override_at, created_at, updated_at, version)
           VALUES (:id, :p, :dept, :unit, :pos, 'app', 1, :by, :now, :now, :now, 1)
           ON CONFLICT (person_id, department_id) DO UPDATE SET
             org_unit_id = COALESCE(excluded.org_unit_id, pilot_position_assignment.org_unit_id),
             position_id = excluded.position_id,
             source = 'app',
             is_override = 1,
             override_by = excluded.override_by,
             override_at = excluded.override_at,
             updated_at = excluded.updated_at,
             version = pilot_position_assignment.version + 1`,
          { id: uuid(), p: personId, dept: effectiveDept, unit: orgUnitId, pos: body.positionId, by: ctx.actor.personId, now: ctx.now },
        ),
      );
    }
    stmts.push(upsertOverrideStmt(ctx, personId, 'position', reason));
    overriddenFields.push('position');
  }

  if (body.designation !== undefined) {
    const key = body.designation === null || body.designation === '' ? null : body.designation.trim().toLowerCase();
    stmts.push(
      prepare(ctx.db, `UPDATE person SET designation = :d, designation_key = :k, updated_at = :now, version = version + 1 WHERE id = :p`, {
        d: body.designation === '' ? null : body.designation,
        k: key,
        now: ctx.now,
        p: personId,
      }),
      upsertOverrideStmt(ctx, personId, 'designation', reason),
    );
    overriddenFields.push('designation');
  }

  if (stmts.length === 0) return { ok: true, overriddenFields: [] };

  stmts.push(activity(ctx, { entityKind: 'person', entityId: personId, action: 'org_assigned', summary: `Manual org assignment (${overriddenFields.join(', ')})` }));
  await wsWrite(ctx, stmts, {
    audit: audit(ctx, { action: 'pilot.org.member.assign', resource: 'person', ids: [personId], subjectPersonId: personId, basis: 'admin', fields: overriddenFields }),
  });

  return { ok: true, overriddenFields };
}

export async function resetOverride(
  ctx: WsContext,
  personId: string,
  body: { field: PilotOverrideField; applyKeka?: boolean | undefined },
): Promise<{ ok: true; appliedKeka: boolean }> {
  requireAdmin(ctx);
  const existing = await wsFirst<{ keka_value: string | null }>(
    ctx,
    `SELECT keka_value FROM pilot_org_override WHERE person_id = :p AND field = :field`,
    { p: personId, field: body.field },
  );
  if (existing === null) throw notFound('override_not_found');

  const stmts: Stmt[] = [prepare(ctx.db, `DELETE FROM pilot_org_override WHERE person_id = :p AND field = :field`, { p: personId, field: body.field })];
  let appliedKeka = false;

  if (body.applyKeka && existing.keka_value !== null) {
    if (body.field === 'designation') {
      const val = existing.keka_value.trim();
      stmts.push(
        prepare(ctx.db, `UPDATE person SET designation = :d, designation_key = :k, updated_at = :now, version = version + 1 WHERE id = :p`, {
          d: val || null,
          k: val ? val.toLowerCase() : null,
          now: ctx.now,
          p: personId,
        }),
      );
      appliedKeka = true;
    } else if (body.field === 'manager') {
      const mgr = await wsFirst<{ id: string }>(ctx, `SELECT id FROM person WHERE hr_system_id = :k OR id = :k LIMIT 1`, { k: existing.keka_value });
      if (mgr !== null && (await isActivePerson(ctx, mgr.id)) && !(await wouldCycle(ctx, personId, mgr.id))) {
        stmts.push(...managerUpdateStmts(ctx, personId, mgr.id, 'load'));
        appliedKeka = true;
      }
    } else if (body.field === 'department') {
      const dept = await wsFirst<{ id: string }>(ctx, `SELECT id FROM org_unit WHERE kind = 'department' AND archived = 0 AND (hr_system_id = :k OR id = :k OR lower(name) = lower(:k)) LIMIT 1`, { k: existing.keka_value });
      if (dept !== null) {
        stmts.push(
          prepare(ctx.db, `UPDATE person SET department_id = :dept, updated_at = :now, version = version + 1 WHERE id = :p`, { dept: dept.id, now: ctx.now, p: personId }),
          ...unitAssignStmts(ctx, personId, 'department', dept.id, 'load'),
        );
        appliedKeka = true;
      }
    }
  }

  if (body.field === 'position') {
    stmts.push(prepare(ctx.db, `UPDATE pilot_position_assignment SET is_override = 0, updated_at = :now, version = version + 1 WHERE person_id = :p`, { p: personId, now: ctx.now }));
  }

  await wsWrite(ctx, stmts, {
    audit: audit(ctx, { action: 'pilot.org.override.reset', resource: 'pilot_org_override', ids: [personId], subjectPersonId: personId, basis: 'admin', fields: [body.field] }),
  });

  return { ok: true, appliedKeka };
}

export async function slashMember(ctx: WsContext, personId: string): Promise<PilotOrgSlashResult> {
  requireAdmin(ctx);
  if (personId === ctx.actor.personId) throw conflict('cannot_slash_self');
  const person = await wsFirst<{ id: string; status: string }>(ctx, `SELECT id, status FROM person WHERE id = :id`, { id: personId });
  if (person === null) throw notFound('person_unknown');
  if (person.status === 'exited') throw conflict('person_deactivated');

  const plan = await buildSlashPlan(ctx, personId);
  await wsWrite(
    ctx,
    [
      prepare(ctx.db, `UPDATE person SET status = 'exited', exited_on = :today, updated_at = :now, version = version + 1 WHERE id = :id AND status <> 'exited'`, {
        id: personId,
        today: ctx.today,
        now: ctx.now,
      }),
      prepare(
        ctx.db,
        `UPDATE employment_period SET exited_on = CASE WHEN joined_on > :today THEN joined_on ELSE :today END WHERE person_id = :id AND exited_on IS NULL`,
        { id: personId, today: ctx.today },
      ),
      ...plan.stmts,
      endSessionsStmt(ctx.db, personId),
      activity(ctx, {
        entityKind: 'person',
        entityId: personId,
        action: 'slashed',
        summary: plan.becameUnassigned
          ? `Removed from tree; ${plan.reportIds.length} report(s) became unassigned`
          : `Removed from tree; ${plan.reportIds.length} report(s) shifted up`,
      }),
    ],
    {
      audit: audit(ctx, {
        action: 'pilot.org.slash',
        resource: 'person',
        ids: [personId],
        subjectPersonId: personId,
        basis: 'admin',
        fields: ['status', 'reparent'],
      }),
    },
  );

  return {
    slashedPersonId: personId,
    reparentedCount: plan.reportIds.length,
    newManagerId: plan.newManagerId,
    becameUnassigned: plan.becameUnassigned,
    headsCleared: plan.headsCleared,
  };
}
