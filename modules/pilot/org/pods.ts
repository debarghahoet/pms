// Pod CRUD + slash-and-reparent deletion inside a department (API-391 to API-393). Admin only.
import type { PilotOrgPodDeleteResult, PilotOrgSlashPlan, PilotOrgUnitNode } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { uuid } from '@pms/platform/ids';
import {
  activePerson,
  audit,
  forbidden,
  invalid,
  isActivePerson,
  managerChain,
  noLoopGuard,
  noPinnedManagerGuard,
  notFound,
  pinnedManagerSql,
  podLineOverrideStmts,
  prepare,
  type Stmt,
  stillActiveGuard,
  wsAll,
  wsFirst,
  wsRead,
  wsWrite,
  type WsContext,
  type WsGuard,
} from '@pms/workspace';
import { primaryLine } from '@pms/policy';
import { managerUpdateStmts, planItems } from './assign.ts';
import { listActivePodsInDept } from './tree.ts';

const HEAD_IN_FORCE = `h.valid_from <= :today AND (h.valid_to IS NULL OR h.valid_to > :today)`;

function requireAdmin(ctx: WsContext): void {
  if (!ctx.actor.isAdmin) throw forbidden('pilot_org_admin_only');
}

function unitHeadStmts(ctx: WsContext, unitId: string, headId: string | null): Stmt[] {
  const stmts: Stmt[] = [
    prepare(ctx.db, `UPDATE org_unit_head SET valid_to = :today WHERE org_unit_id = :u AND valid_to IS NULL AND valid_from < :today`, { u: unitId, today: ctx.today }),
    prepare(ctx.db, `DELETE FROM org_unit_head WHERE org_unit_id = :u AND valid_to IS NULL AND valid_from >= :today`, { u: unitId, today: ctx.today }),
  ];
  if (headId !== null) {
    stmts.push(
      prepare(
        ctx.db,
        `INSERT INTO org_unit_head (id, org_unit_id, head_person_id, valid_from, valid_to, source, created_at)
         VALUES (:id, :u, :h, :today, NULL, 'hr', :now)`,
        { id: uuid(), u: unitId, h: headId, today: ctx.today, now: ctx.now },
      ),
    );
  }
  return stmts;
}

const stale = (reason: string): AppError => new AppError('CONFLICT_STALE', { reason });

/** The department a pod sits in, by walking up its parents; null if it hangs off nothing. */
async function departmentOfUnit(ctx: WsContext, unitId: string): Promise<string | null> {
  const row = await wsFirst<{ id: string }>(
    ctx,
    `WITH RECURSIVE up (id, parent_id, kind, depth) AS (
       SELECT id, parent_id, kind, 0 FROM org_unit WHERE id = :u
       UNION ALL
       SELECT p.id, p.parent_id, p.kind, up.depth + 1 FROM org_unit p JOIN up ON p.id = up.parent_id WHERE up.depth < 25
     ) SELECT id FROM up WHERE kind = 'department' LIMIT 1`,
    { u: unitId },
  );
  return row?.id ?? null;
}

/** True when `candidate` is `podId` itself or sits anywhere below it: making it the pod's parent would close a loop. */
async function isInsideUnit(ctx: WsContext, candidate: string, podId: string): Promise<boolean> {
  const row = await wsFirst(
    ctx,
    `WITH RECURSIVE up (id, depth) AS (
       SELECT :c, 0
       UNION ALL
       SELECT u.parent_id, up.depth + 1 FROM org_unit u JOIN up ON u.id = up.id WHERE u.parent_id IS NOT NULL AND up.depth < 25
     ) SELECT 1 AS hit FROM up WHERE id = :pod LIMIT 1`,
    { c: candidate, pod: podId },
  );
  return row !== null;
}

/** In the write's transaction: `parentId` does not lead up to the pod, so the move closes no loop. */
const podNoLoopGuard = (parentId: string, podId: string): WsGuard => ({
  ok: `NOT EXISTS (
    WITH RECURSIVE up (id, depth) AS (
      SELECT :gPodParent, 0
      UNION ALL
      SELECT u.parent_id, up.depth + 1 FROM org_unit u JOIN up ON u.id = up.id WHERE u.parent_id IS NOT NULL AND up.depth < 25
    ) SELECT 1 FROM up WHERE id = :gPod)`,
  params: { gPodParent: parentId, gPod: podId },
  error: () => stale('pod_parent_loop'),
});

/**
 * M8: the people of a pod report to the pod's head. Who moves when `headId` becomes the head: the pod's active members other than
 * the head, whose manager is somebody else, who have no manager pinned by hand, and who are not above the head (a loop).
 */
async function membersToHead(ctx: WsContext, podId: string, headId: string): Promise<{ move: string[]; follow: string[] }> {
  const rows = await wsAll<{ person_id: string; follows: number }>(
    ctx,
    `SELECT po.person_id,
            EXISTS (SELECT 1 FROM reporting_line rl WHERE rl.person_id = p.id AND rl.manager_person_id = :head AND ${primaryLine('rl')}) AS follows
       FROM person_org_unit po JOIN person p ON p.id = po.person_id
      WHERE po.org_unit_id = :pod AND po.kind = 'pod' AND po.valid_to IS NULL AND ${activePerson('p')} AND p.id <> :head
        AND NOT ${pinnedManagerSql('p.id')}
        AND p.id NOT IN (SELECT ancestor_id FROM org_ancestor WHERE descendant_id = :head)
      ORDER BY po.person_id`,
    { pod: podId, head: headId, today: ctx.today },
  );
  return { move: rows.filter((r) => Number(r.follows) === 0).map((r) => r.person_id), follow: rows.filter((r) => Number(r.follows) === 1).map((r) => r.person_id) };
}

function podReadStmt(ctx: WsContext, podId: string): Stmt {
  return prepare(
    ctx.db,
    `SELECT u.id, u.kind, u.name, u.parent_id, hp.id AS head_id, hp.display_name AS head_name,
            (SELECT COUNT(*) FROM person_org_unit po JOIN person p ON p.id = po.person_id
              WHERE po.org_unit_id = u.id AND po.kind = 'pod' AND po.valid_to IS NULL AND ${activePerson('p')}) AS member_count
       FROM org_unit u
       LEFT JOIN org_unit_head h ON h.org_unit_id = u.id AND ${HEAD_IN_FORCE}
       LEFT JOIN person hp ON hp.id = h.head_person_id
      WHERE u.id = :id AND u.kind = 'pod' AND u.archived = 0`,
    { id: podId, today: ctx.today },
  );
}

function toPodNode(row: Readonly<Record<string, unknown>>): PilotOrgUnitNode {
  return {
    id: String(row.id),
    kind: 'pod',
    name: String(row.name),
    parentId: row.parent_id === null || row.parent_id === undefined ? null : String(row.parent_id),
    head: row.head_id === null || row.head_id === undefined ? null : { id: String(row.head_id), displayName: String(row.head_name) },
    memberCount: Number(row.member_count ?? 0),
  };
}

export async function createPod(
  ctx: WsContext,
  body: { departmentId: string; name: string; parentUnitId?: string | undefined; headPersonId?: string | null | undefined },
): Promise<{ pod: PilotOrgUnitNode }> {
  requireAdmin(ctx);
  const dept = await wsFirst<{ id: string }>(ctx, `SELECT id FROM org_unit WHERE id = :id AND kind = 'department' AND archived = 0`, { id: body.departmentId });
  if (dept === null) throw notFound('department_unknown');

  const parentId = body.parentUnitId ?? body.departmentId;
  if (parentId !== body.departmentId) {
    // a pod under another pod must be in the same department
    if (!(await listActivePodsInDept(ctx, body.departmentId)).has(parentId)) throw invalid(['parentUnitId'], 'parent_not_found');
  }
  const headId = body.headPersonId ?? null;
  if (headId !== null && !(await isActivePerson(ctx, headId))) throw invalid(['headPersonId'], 'head_not_found');

  const id = uuid();
  const [read] = await wsWrite(
    ctx,
    [
      prepare(
        ctx.db,
        `INSERT INTO org_unit (id, kind, name, parent_id, source, created_at, updated_at)
         VALUES (:id, 'pod', :name, :parent, 'app', :now, :now)`,
        { id, name: body.name, parent: parentId, now: ctx.now },
      ),
      ...(headId === null ? [] : unitHeadStmts(ctx, id, headId)),
    ],
    {
      audit: audit(ctx, { action: 'pilot.org.pod.write', resource: 'org_unit', ids: [id], basis: 'admin', fields: ['create', 'name', ...(headId === null ? [] : ['head'])] }),
      reads: [podReadStmt(ctx, id)],
      guards: [
        ...(headId === null ? [] : [stillActiveGuard('Head', headId)]),
        { ok: `EXISTS (SELECT 1 FROM org_unit gu WHERE gu.id = :gParentUnit AND gu.archived = 0)`, params: { gParentUnit: parentId }, error: () => stale('parent_gone') },
      ],
    },
  );
  const row = read?.[0];
  if (row === undefined) throw notFound('pod_unknown');
  return { pod: toPodNode(row) };
}

export async function updatePod(
  ctx: WsContext,
  id: string,
  body: { name?: string | undefined; parentUnitId?: string | undefined; headPersonId?: string | null | undefined },
): Promise<{ pod: PilotOrgUnitNode }> {
  requireAdmin(ctx);
  const existing = await wsFirst<{ id: string; parent_id: string | null; head_id: string | null }>(
    ctx,
    `SELECT u.id, u.parent_id, h.head_person_id AS head_id
       FROM org_unit u
       LEFT JOIN org_unit_head h ON h.org_unit_id = u.id AND ${HEAD_IN_FORCE}
      WHERE u.id = :id AND u.kind = 'pod' AND u.archived = 0`,
    { id, today: ctx.today },
  );
  if (existing === null) throw notFound('pod_unknown');

  const sets: string[] = [];
  const binds: Record<string, string | null> = { id, now: ctx.now };
  const fields: string[] = [];
  const stmts: Stmt[] = [];
  const guards: WsGuard[] = [];

  if (body.name !== undefined) {
    sets.push('name = :name');
    binds.name = body.name;
    fields.push('name');
  }
  if (body.parentUnitId !== undefined && body.parentUnitId !== existing.parent_id) {
    // the new parent is the pod's own department or a pod of the same department, and not the pod or anything below it
    if (await isInsideUnit(ctx, body.parentUnitId, id)) throw invalid(['parentUnitId'], 'parent_cycle');
    const dept = await departmentOfUnit(ctx, id);
    if (dept === null) throw invalid(['parentUnitId'], 'parent_not_found');
    const sameDepartment = body.parentUnitId === dept || (await listActivePodsInDept(ctx, dept)).has(body.parentUnitId);
    if (!sameDepartment) throw invalid(['parentUnitId'], 'parent_not_found');
    guards.push(podNoLoopGuard(body.parentUnitId, id));
    sets.push('parent_id = :parent');
    binds.parent = body.parentUnitId;
    fields.push('parent');
  }
  const headChanged = body.headPersonId !== undefined && body.headPersonId !== existing.head_id;
  let movedToHead: string[] = [];
  let followHead: string[] = [];
  if (headChanged) {
    const newHead = body.headPersonId ?? null;
    if (newHead !== null) {
      if (!(await isActivePerson(ctx, newHead))) throw invalid(['headPersonId'], 'head_not_found');
      const members = await membersToHead(ctx, id, newHead);
      movedToHead = members.move;
      followHead = members.follow;
      guards.push(stillActiveGuard('Head', newHead));
      if (movedToHead.length > 0) guards.push(noLoopGuard(ctx, 'Head', newHead, movedToHead));
      // ORG-4: nobody to be moved has had a manager pinned by hand since the read
      if (movedToHead.length + followHead.length > 0) guards.push(noPinnedManagerGuard('Head', [...movedToHead, ...followHead]));
    }
    fields.push('head');
  }
  if (fields.length === 0) {
    const row = await wsFirst<Record<string, unknown>>(
      ctx,
      `SELECT u.id, u.kind, u.name, u.parent_id, hp.id AS head_id, hp.display_name AS head_name,
              (SELECT COUNT(*) FROM person_org_unit po JOIN person p ON p.id = po.person_id
                WHERE po.org_unit_id = u.id AND po.kind = 'pod' AND po.valid_to IS NULL AND ${activePerson('p')}) AS member_count
         FROM org_unit u LEFT JOIN org_unit_head h ON h.org_unit_id = u.id AND ${HEAD_IN_FORCE} LEFT JOIN person hp ON hp.id = h.head_person_id
        WHERE u.id = :id`,
      { id, today: ctx.today },
    );
    if (row === null) throw notFound('pod_unknown');
    return { pod: toPodNode(row) };
  }

  if (sets.length > 0) {
    stmts.push(prepare(ctx.db, `UPDATE org_unit SET ${sets.join(', ')}, updated_at = :now, version = version + 1 WHERE id = :id`, binds));
  }
  if (headChanged) {
    stmts.push(...unitHeadStmts(ctx, id, body.headPersonId ?? null));
    // M8: the pod's members now report to its head (manager pinned by hand excepted)
    const newHead = body.headPersonId ?? null;
    if (newHead !== null) {
      for (const personId of movedToHead) stmts.push(...managerUpdateStmts(ctx, personId, newHead));
      // K1/R1: a line that follows the pod head is the tree's doing, so Keka's manager no longer wins for these people
      stmts.push(...podLineOverrideStmts(ctx, [...movedToHead, ...followHead]));
    }
  }

  const [read] = await wsWrite(ctx, stmts, {
    audit: audit(ctx, { action: 'pilot.org.pod.write', resource: 'org_unit', ids: [id, ...movedToHead].slice(0, 100), basis: 'admin', fields: [...fields, ...(movedToHead.length > 0 ? ['reports'] : [])] }),
    reads: [podReadStmt(ctx, id)],
    guards,
  });
  const row = read?.[0];
  if (row === undefined) throw notFound('pod_unknown');
  return { pod: toPodNode(row) };
}

/** What removing a pod does, read once: the write and the dry run (API-402) both use it, so their counts match. */
interface PodRemovalPlan {
  readonly parentId: string;
  readonly parentKind: string | null;
  readonly childUnitCount: number;
  readonly memberIds: readonly string[];
  readonly headId: string | null;
  /** Reporting lines that move: those of members who report to the pod's head (unless pinned by hand). */
  readonly moveIds: readonly string[];
  readonly newManagerId: string | null;
}

async function planPodRemoval(ctx: WsContext, id: string): Promise<PodRemovalPlan> {
  const existing = await wsFirst<{ id: string; parent_id: string | null; parent_kind: string | null }>(
    ctx,
    `SELECT u.id, u.parent_id, p.kind AS parent_kind
       FROM org_unit u LEFT JOIN org_unit p ON p.id = u.parent_id
      WHERE u.id = :id AND u.kind = 'pod' AND u.archived = 0`,
    { id },
  );
  if (existing === null || existing.parent_id === null) throw notFound('pod_unknown');
  const parentId = existing.parent_id;
  const [childUnits, members, headRows, parentHeadRows] = await wsRead(ctx, [
    prepare(ctx.db, `SELECT id FROM org_unit WHERE parent_id = :id AND archived = 0`, { id }),
    prepare(
      ctx.db,
      `SELECT po.person_id FROM person_org_unit po JOIN person p ON p.id = po.person_id
        WHERE po.org_unit_id = :id AND po.kind = 'pod' AND po.valid_to IS NULL AND ${activePerson('p')} ORDER BY po.person_id`,
      { id },
    ),
    prepare(ctx.db, `SELECT h.head_person_id FROM org_unit_head h WHERE h.org_unit_id = :u AND ${HEAD_IN_FORCE} LIMIT 1`, { u: id, today: ctx.today }),
    prepare(ctx.db, `SELECT h.head_person_id FROM org_unit_head h WHERE h.org_unit_id = :u AND ${HEAD_IN_FORCE} LIMIT 1`, { u: parentId, today: ctx.today }),
  ]);
  const headId = headRows?.[0] === undefined ? null : String(headRows[0].head_person_id);
  const memberIds = (members ?? []).map((m) => String(m.person_id));
  let newManagerId: string | null = null;
  let moveIds: string[] = [];
  if (headId !== null) {
    // the members shift up with the pod: to the head of the unit above, else to the first active person above the pod head, else
    // nobody (unassigned). If the unit above has the pod's own head, they already report to the right person: nobody moves.
    const above = parentHeadRows?.[0] === undefined ? null : String(parentHeadRows[0].head_person_id);
    if (above === headId) {
      newManagerId = headId;
    } else {
      for (const candidate of [...(above === null ? [] : [above]), ...(await managerChain(ctx, headId))]) {
        if (candidate !== headId && (await isActivePerson(ctx, candidate))) {
          newManagerId = candidate;
          break;
        }
      }
      const reporting = await wsAll<{ person_id: string }>(
        ctx,
        `SELECT rl.person_id FROM reporting_line rl
          WHERE rl.manager_person_id = :h AND ${primaryLine('rl')} AND rl.person_id IN (SELECT value FROM json_each(:ids))
            AND NOT ${pinnedManagerSql('rl.person_id')}
          ORDER BY rl.person_id`,
        { h: headId, ids: JSON.stringify(memberIds), today: ctx.today },
      );
      moveIds = reporting.map((r) => r.person_id).filter((p) => p !== newManagerId);
    }
  }
  return { parentId, parentKind: existing.parent_kind, childUnitCount: (childUnits ?? []).length, memberIds, headId, moveIds, newManagerId };
}

/** API-402: what removing the pod would do. Writes nothing. */
export async function podRemovalPlan(ctx: WsContext, id: string): Promise<PilotOrgSlashPlan> {
  requireAdmin(ctx);
  const plan = await planPodRemoval(ctx, id);
  const items = await planItems(ctx, plan.moveIds, () => plan.newManagerId);
  return {
    kind: 'pod',
    subjectId: id,
    items,
    shiftedCount: plan.newManagerId === null ? 0 : items.length,
    unassignedCount: plan.newManagerId === null ? items.length : 0,
    headsCleared: plan.headId === null ? 0 : 1,
    movedUnits: plan.childUnitCount,
    movedMembers: plan.memberIds.length,
  };
}

/**
 * Slash/archive a pod in one atomic batch (never orphans anyone): child pods and active members shift up to the pod's parent
 * unit, the members who reported to the pod's head move to the head of the unit above (or the head's own manager, or become
 * unassigned), and positions pinned to the pod are unpinned.
 */
export async function deletePod(ctx: WsContext, id: string): Promise<PilotOrgPodDeleteResult> {
  requireAdmin(ctx);
  const plan = await planPodRemoval(ctx, id);
  const targetParentId = plan.parentId;
  const guards: WsGuard[] = [];

  const stmts: Stmt[] = [
    // Archive the pod and clear its head
    prepare(ctx.db, `UPDATE org_unit SET archived = 1, updated_at = :now, version = version + 1 WHERE id = :id`, { id, now: ctx.now }),
    ...unitHeadStmts(ctx, id, null),
    // Reparent all direct child units up to targetParentId
    prepare(ctx.db, `UPDATE org_unit SET parent_id = :parent, updated_at = :now, version = version + 1 WHERE parent_id = :id AND archived = 0`, {
      parent: targetParentId,
      id,
      now: ctx.now,
    }),
    // Close old pod membership rows
    prepare(ctx.db, `UPDATE person_org_unit SET valid_to = :today WHERE org_unit_id = :id AND kind = 'pod' AND valid_to IS NULL AND valid_from < :today`, {
      id,
      today: ctx.today,
    }),
    prepare(ctx.db, `DELETE FROM person_org_unit WHERE org_unit_id = :id AND kind = 'pod' AND valid_to IS NULL AND valid_from >= :today`, {
      id,
      today: ctx.today,
    }),
    // A position pinned to this pod is no longer pinned to anything
    prepare(ctx.db, `UPDATE pilot_position_assignment SET org_unit_id = NULL, updated_at = :now, version = version + 1 WHERE org_unit_id = :id`, { id, now: ctx.now }),
  ];

  // If the pod's parent is another pod, shift members into that parent pod; if parent is department root, they become direct department members.
  if (plan.parentKind === 'pod') {
    for (const personId of plan.memberIds) {
      stmts.push(
        prepare(
          ctx.db,
          `INSERT INTO person_org_unit (id, person_id, org_unit_id, kind, valid_from, valid_to, source, set_by_person_id, created_at)
           VALUES (:id, :p, :parent, 'pod', :today, NULL, 'app', :by, :now)`,
          { id: uuid(), p: personId, parent: targetParentId, today: ctx.today, by: ctx.actor.personId, now: ctx.now },
        ),
      );
    }
  }

  // The reporting lines of those who reported to the pod's head.
  if (plan.moveIds.length > 0) {
    for (const personId of plan.moveIds) stmts.push(...managerUpdateStmts(ctx, personId, plan.newManagerId));
    // K1/R1: the tree moved these lines, so Keka's manager no longer wins for them; and none was pinned by hand since the read (ORG-4)
    stmts.push(...podLineOverrideStmts(ctx, plan.moveIds));
    guards.push(noPinnedManagerGuard('Del', plan.moveIds));
    if (plan.newManagerId !== null) guards.push(stillActiveGuard('Mgr', plan.newManagerId), noLoopGuard(ctx, 'Mgr', plan.newManagerId, plan.moveIds));
  }
  guards.push({ ok: `EXISTS (SELECT 1 FROM org_unit gu WHERE gu.id = :gPodId AND gu.archived = 0)`, params: { gPodId: id }, error: () => stale('pod_gone') });

  await wsWrite(ctx, stmts, {
    audit: audit(ctx, { action: 'pilot.org.pod.write', resource: 'org_unit', ids: [id, ...plan.moveIds].slice(0, 100), basis: 'admin', fields: ['archive', 'reparent', ...(plan.moveIds.length > 0 ? ['reports'] : [])] }),
    guards,
  });

  return {
    deletedPodId: id,
    movedUnits: plan.childUnitCount,
    movedMembers: plan.memberIds.length,
    targetParentId,
  };
}
