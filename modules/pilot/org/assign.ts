// Member assignment (manager, department, pod, position, designation) with manual override tracking (D-P5),
// override reset, the slash dry run and the explicit slash-and-reparent action (D-P3) — API-397 to API-399, API-401.
//
// The Assign write takes only what CHANGED: each field is compared with the person's current value on the server, and only a
// changed field is written and stamped as a manual override. The manager rules are tested again inside the write's own
// transaction (the new manager still active, nobody made their own manager's manager), so a rival write between the read and
// the write fails this one with CONFLICT_STALE rather than closing a loop.
import type { PilotOrgSlashPlan, PilotOrgSlashResult, PilotOverrideField } from '@pms/contracts/api';
import { uuid } from '@pms/platform/ids';
import { primaryLine } from '@pms/policy';
import {
  activity,
  audit,
  conflict,
  deactivateWithPlan,
  forbidden,
  invalid,
  isActivePerson,
  leaveDepartmentStmts,
  noLoopGuard,
  noPinnedManagerGuard,
  notFound,
  podLineOverrideStmts,
  POD_LINE_REASON,
  prepare,
  buildSlashPlan,
  type Stmt,
  stillActiveGuard,
  upsertOrgOverrideStmt,
  withdrawStaleSelfFeedbackStmts,
  wsAll,
  wsFirst,
  wsRead,
  wsWrite,
  type WsContext,
  type WsGuard,
} from '@pms/workspace';
import { listActivePodsInDept } from './tree.ts';

const LINE = primaryLine('rl');
const HEAD_IN_FORCE = `h.valid_from <= :today AND (h.valid_to IS NULL OR h.valid_to > :today)`;

function requireAdmin(ctx: WsContext): void {
  if (!ctx.actor.isAdmin) throw forbidden('pilot_org_admin_only');
}

/**
 * The statements that make `managerId` (or nobody) the person's primary manager from today, and rebuild their subtree's closure.
 * The line's source is always 'succession': a 'load' line needs an import batch (CHECK reporting_line_load), which an admin's
 * edit and a Keka event never have.
 */
export function managerUpdateStmts(ctx: WsContext, personId: string, managerId: string | null): Stmt[] {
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
         VALUES (:id, :p, :m, 'primary', :today, NULL, 'succession', :now)`,
        { id: uuid(), p: personId, m: managerId, today: ctx.today, now: ctx.now },
      ),
    );
  }
  // an open self-feedback request from anyone but the new manager would block the new manager's own ask (R5)
  stmts.push(...withdrawStaleSelfFeedbackStmts(ctx, [personId], managerId));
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

/** Checks if making `managerId` the manager of `personId` would create a cycle in `org_ancestor`. */
async function wouldCycle(ctx: WsContext, personId: string, managerId: string): Promise<boolean> {
  if (personId === managerId) return true;
  const hit = await wsFirst(ctx, `SELECT 1 AS hit FROM org_ancestor WHERE ancestor_id = :p AND descendant_id = :m LIMIT 1`, { p: personId, m: managerId });
  return hit !== null;
}

/** A pod's head today, or null. */
export async function podHeadOf(ctx: WsContext, podId: string): Promise<string | null> {
  const row = await wsFirst<{ head_person_id: string }>(ctx, `SELECT h.head_person_id FROM org_unit_head h WHERE h.org_unit_id = :u AND ${HEAD_IN_FORCE} LIMIT 1`, {
    u: podId,
    today: ctx.today,
  });
  return row?.head_person_id ?? null;
}

interface Current {
  readonly departmentId: string | null;
  readonly designation: string | null;
  readonly managerId: string | null;
  readonly podId: string | null;
  /** The position held in the person's current department. */
  readonly positionId: string | null;
  readonly status: string;
  readonly overrides: ReadonlySet<string>;
  /** A manager pinned by hand: a 'manager' override the tree did not write itself for a pod. */
  readonly managerPinned: boolean;
}

async function readCurrent(ctx: WsContext, personId: string): Promise<Current | null> {
  const [personRows, lineRows, podRows, posRows, overrideRows] = await wsRead(ctx, [
    prepare(ctx.db, `SELECT status, department_id, designation FROM person WHERE id = :p`, { p: personId }),
    prepare(ctx.db, `SELECT rl.manager_person_id AS m FROM reporting_line rl WHERE rl.person_id = :p AND ${LINE} ORDER BY rl.valid_from DESC LIMIT 1`, {
      p: personId,
      today: ctx.today,
    }),
    prepare(ctx.db, `SELECT org_unit_id AS u FROM person_org_unit WHERE person_id = :p AND kind = 'pod' AND valid_to IS NULL ORDER BY valid_from DESC LIMIT 1`, { p: personId }),
    prepare(
      ctx.db,
      `SELECT pa.position_id AS pos FROM pilot_position_assignment pa JOIN person p ON p.id = pa.person_id AND p.department_id = pa.department_id WHERE pa.person_id = :p LIMIT 1`,
      { p: personId },
    ),
    prepare(ctx.db, `SELECT field, reason FROM pilot_org_override WHERE person_id = :p`, { p: personId }),
  ]);
  const person = personRows?.[0];
  if (person === undefined) return null;
  const str = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
  return {
    status: String(person.status),
    departmentId: str(person.department_id),
    designation: str(person.designation),
    managerId: str(lineRows?.[0]?.m),
    podId: str(podRows?.[0]?.u),
    positionId: str(posRows?.[0]?.pos),
    overrides: new Set((overrideRows ?? []).map((r) => String(r.field))),
    managerPinned: (overrideRows ?? []).some((r) => String(r.field) === 'manager' && r.reason !== POD_LINE_REASON),
  };
}

const normDesignation = (d: string | null | undefined): string | null => (d === undefined || d === null || d.trim() === '' ? null : d.trim());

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
  const cur = await readCurrent(ctx, personId);
  if (cur === null) throw notFound('person_unknown');
  if (cur.status === 'exited') throw conflict('person_deactivated');

  const stmts: Stmt[] = [];
  const guards: WsGuard[] = [];
  const overriddenFields: PilotOverrideField[] = [];
  const reason = body.overrideReason ?? null;
  const stamp = (field: PilotOverrideField): void => {
    stmts.push(upsertOrgOverrideStmt(ctx, personId, field, reason));
    overriddenFields.push(field);
  };

  // ---- department
  const departmentChanged = body.departmentId !== undefined && body.departmentId !== cur.departmentId;
  const targetDeptId = departmentChanged ? (body.departmentId ?? null) : cur.departmentId;
  if (departmentChanged) {
    if (targetDeptId !== null) {
      const dept = await wsFirst(ctx, `SELECT 1 AS hit FROM org_unit WHERE id = :id AND kind = 'department' AND archived = 0`, { id: targetDeptId });
      if (dept === null) throw invalid(['departmentId'], 'department_not_found');
    }
    stmts.push(
      prepare(ctx.db, `UPDATE person SET department_id = :dept, updated_at = :now, version = version + 1 WHERE id = :p`, { dept: targetDeptId, now: ctx.now, p: personId }),
      ...unitAssignStmts(ctx, personId, 'department', targetDeptId, 'hr'),
      // what the old department leaves behind: its position (its pod is ended below, as the pod change a department change is)
      ...leaveDepartmentStmts(ctx, personId, cur.departmentId, true),
    );
    stamp('department');
  }

  // ---- pod: the one asked for, else (after a department change) none, else unchanged
  const wantedPodId = body.podId !== undefined ? body.podId : departmentChanged ? null : cur.podId;
  const podChanged = wantedPodId !== cur.podId;
  if (podChanged || (departmentChanged && wantedPodId !== null)) {
    if (wantedPodId !== null) {
      if (targetDeptId === null) throw invalid(['podId'], 'department_required_for_pod');
      const allowedPods = await listActivePodsInDept(ctx, targetDeptId);
      if (!allowedPods.has(wantedPodId)) throw invalid(['podId'], 'pod_not_in_department');
    }
  }
  if (podChanged) {
    stmts.push(...unitAssignStmts(ctx, personId, 'pod', wantedPodId, 'app'));
    if (body.podId !== undefined) stamp('pod');
  }

  // ---- manager: the one asked for, else the new pod's head (unless a manager was pinned by hand)
  let newManagerId: string | null | undefined;
  let followsPodHead = false;
  const managerAsked = body.managerId !== undefined && body.managerId !== cur.managerId;
  if (managerAsked) {
    newManagerId = body.managerId ?? null;
    if (newManagerId !== null) {
      if (!(await isActivePerson(ctx, newManagerId))) throw invalid(['managerId'], 'manager_not_found');
      if (await wouldCycle(ctx, personId, newManagerId)) throw invalid(['managerId'], 'manager_cycle');
    }
  } else if (podChanged && wantedPodId !== null && !cur.managerPinned) {
    // (the dialog sends every field on every save, so "manager not changed" is the test, not "manager not sent")
    const head = await podHeadOf(ctx, wantedPodId);
    if (head !== null && head !== personId && (await isActivePerson(ctx, head)) && !(await wouldCycle(ctx, personId, head))) {
      followsPodHead = true;
      if (head !== cur.managerId) newManagerId = head;
    }
  }
  if (followsPodHead) {
    // K1/R1: a line that follows the pod's head is the admin's doing, so Keka's manager no longer wins; the next pod move still moves them
    stmts.push(...podLineOverrideStmts(ctx, [personId]));
    guards.push(noPinnedManagerGuard('Pod', [personId]));
  }
  if (newManagerId !== undefined) {
    stmts.push(...managerUpdateStmts(ctx, personId, newManagerId));
    if (newManagerId !== null) guards.push(stillActiveGuard('Mgr', newManagerId), noLoopGuard(ctx, 'Mgr', newManagerId, [personId]));
    if (managerAsked) stamp('manager');
  }

  // ---- position
  const positionAsked = body.positionId !== undefined && body.positionId !== (departmentChanged ? null : cur.positionId);
  if (positionAsked) {
    if (body.positionId === null || body.positionId === undefined) {
      stmts.push(
        targetDeptId !== null
          ? prepare(ctx.db, `DELETE FROM pilot_position_assignment WHERE person_id = :p AND department_id = :dept`, { p: personId, dept: targetDeptId })
          : prepare(ctx.db, `DELETE FROM pilot_position_assignment WHERE person_id = :p`, { p: personId }),
      );
    } else {
      const pos = await wsFirst<{ id: string; department_id: string }>(ctx, `SELECT id, department_id FROM pilot_position WHERE id = :id AND archived = 0`, { id: body.positionId });
      if (pos === null) throw invalid(['positionId'], 'position_not_found');
      if (targetDeptId !== null && pos.department_id !== targetDeptId) throw invalid(['positionId'], 'position_wrong_department');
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
          { id: uuid(), p: personId, dept: pos.department_id, unit: wantedPodId, pos: body.positionId, by: ctx.actor.personId, now: ctx.now },
        ),
      );
      // the position's own department must still exist and be the person's
      guards.push({
        ok: `EXISTS (SELECT 1 FROM pilot_position gp WHERE gp.id = :gPosition AND gp.archived = 0)`,
        params: { gPosition: body.positionId },
        error: () => invalid(['positionId'], 'position_not_found'),
      });
    }
    stamp('position');
  }

  // ---- designation
  const wantedDesignation = body.designation === undefined ? undefined : normDesignation(body.designation);
  if (wantedDesignation !== undefined && wantedDesignation !== normDesignation(cur.designation)) {
    stmts.push(
      prepare(ctx.db, `UPDATE person SET designation = :d, designation_key = :k, updated_at = :now, version = version + 1 WHERE id = :p`, {
        d: wantedDesignation,
        k: wantedDesignation === null ? null : wantedDesignation.toLowerCase(),
        now: ctx.now,
        p: personId,
      }),
    );
    stamp('designation');
  }

  if (stmts.length === 0) return { ok: true, overriddenFields: [] };

  const changedNames = [...overriddenFields, ...(newManagerId !== undefined && !overriddenFields.includes('manager') ? ['manager (from the pod head)'] : [])];
  stmts.push(activity(ctx, { entityKind: 'person', entityId: personId, action: 'org_assigned', summary: `Manual org assignment (${changedNames.join(', ')})` }));
  await wsWrite(ctx, stmts, {
    audit: audit(ctx, {
      action: 'pilot.org.member.assign',
      resource: 'person',
      ids: [personId],
      subjectPersonId: personId,
      basis: 'admin',
      fields: [...overriddenFields, ...(newManagerId !== undefined && !overriddenFields.includes('manager') ? ['manager'] : [])],
    }),
    guards,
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
  const guards: WsGuard[] = [];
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
      // Keka names a manager by its id for them or by work address
      const mgr = await wsFirst<{ id: string }>(ctx, `SELECT id FROM person WHERE hr_system_id = :k OR id = :k OR lower(work_email) = lower(:k) LIMIT 1`, { k: existing.keka_value });
      if (mgr !== null && (await isActivePerson(ctx, mgr.id)) && !(await wouldCycle(ctx, personId, mgr.id))) {
        stmts.push(...managerUpdateStmts(ctx, personId, mgr.id));
        guards.push(stillActiveGuard('Mgr', mgr.id), noLoopGuard(ctx, 'Mgr', mgr.id, [personId]));
        appliedKeka = true;
      }
    } else if (body.field === 'department') {
      const dept = await wsFirst<{ id: string }>(ctx, `SELECT id FROM org_unit WHERE kind = 'department' AND archived = 0 AND (hr_system_id = :k OR id = :k OR lower(name) = lower(:k)) LIMIT 1`, { k: existing.keka_value });
      if (dept !== null) {
        const person = await wsFirst<{ department_id: string | null }>(ctx, `SELECT department_id FROM person WHERE id = :p`, { p: personId });
        stmts.push(
          prepare(ctx.db, `UPDATE person SET department_id = :dept, updated_at = :now, version = version + 1 WHERE id = :p`, { dept: dept.id, now: ctx.now, p: personId }),
          ...unitAssignStmts(ctx, personId, 'department', dept.id, 'load'),
        );
        // ORG-2: leaving the department ends its pod membership and drops its position, as People edit and Assign do
        if (person !== null && person.department_id !== dept.id) stmts.push(...leaveDepartmentStmts(ctx, personId, person.department_id));
        appliedKeka = true;
      }
    }
  }

  if (body.field === 'position') {
    stmts.push(prepare(ctx.db, `UPDATE pilot_position_assignment SET is_override = 0, updated_at = :now, version = version + 1 WHERE person_id = :p`, { p: personId, now: ctx.now }));
  }

  await wsWrite(ctx, stmts, {
    audit: audit(ctx, { action: 'pilot.org.override.reset', resource: 'pilot_org_override', ids: [personId], subjectPersonId: personId, basis: 'admin', fields: [body.field] }),
    guards,
  });

  return { ok: true, appliedKeka };
}

/** The names of the people a plan moves, and of the manager they go to, in the order of the plan. */
export async function planItems(
  ctx: WsContext,
  movedIds: readonly string[],
  managerOf: (id: string) => string | null,
): Promise<PilotOrgSlashPlan['items']> {
  if (movedIds.length === 0) return [];
  const wanted = [...new Set([...movedIds, ...movedIds.map(managerOf).filter((m): m is string => m !== null)])];
  const names = new Map(
    (await wsAll<{ id: string; display_name: string }>(ctx, `SELECT id, display_name FROM person WHERE id IN (SELECT value FROM json_each(:ids))`, { ids: JSON.stringify(wanted) })).map((r) => [
      r.id,
      r.display_name,
    ]),
  );
  return movedIds
    .map((id) => {
      const m = managerOf(id);
      return { personId: id, displayName: names.get(id) ?? '', newManagerId: m, newManagerName: m === null ? null : (names.get(m) ?? null) };
    })
    .sort((a, b) => a.displayName.localeCompare(b.displayName) || a.personId.localeCompare(b.personId));
}

/** API-401: what slashing `personId` would do, from the same plan the write uses. Writes nothing. */
export async function slashPlan(ctx: WsContext, personId: string): Promise<PilotOrgSlashPlan> {
  requireAdmin(ctx);
  const person = await wsFirst<{ id: string; status: string }>(ctx, `SELECT id, status FROM person WHERE id = :id`, { id: personId });
  if (person === null) throw notFound('person_unknown');
  if (person.status === 'exited') throw conflict('person_deactivated');
  const plan = await buildSlashPlan(ctx, personId);
  const items = await planItems(ctx, plan.reportIds, () => plan.newManagerId);
  return {
    kind: 'person',
    subjectId: personId,
    items,
    shiftedCount: plan.newManagerId === null ? 0 : items.length,
    unassignedCount: plan.newManagerId === null ? items.length : 0,
    headsCleared: plan.headsCleared,
    movedUnits: 0,
    movedMembers: 0,
  };
}

/**
 * API-399: the same write as the People screen's Deactivate (a last-admin guard, the CHANGED-gated history and audit, the sessions
 * ended, the reports moved by the slash plan and its guards), here always as the pilot slashes: the pilot's endpoints exist only there.
 */
export async function slashMember(ctx: WsContext, personId: string): Promise<PilotOrgSlashResult> {
  requireAdmin(ctx);
  if (personId === ctx.actor.personId) throw conflict('cannot_slash_self');
  const person = await wsFirst<{ id: string; status: string }>(ctx, `SELECT id, status FROM person WHERE id = :id`, { id: personId });
  if (person === null) throw notFound('person_unknown');
  if (person.status === 'exited') throw conflict('person_deactivated');

  const { slash } = await deactivateWithPlan({ ...ctx, env: { ...ctx.env, PRODUCT: 'pilot' } }, personId);
  if (slash === null) throw conflict('slash_plan_missing');
  return {
    slashedPersonId: personId,
    reparentedCount: slash.reportIds.length,
    newManagerId: slash.newManagerId,
    becameUnassigned: slash.becameUnassigned,
    headsCleared: slash.headsCleared,
  };
}
