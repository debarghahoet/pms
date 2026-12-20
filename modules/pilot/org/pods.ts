// Pod CRUD + slash-and-reparent deletion inside a department (API-391 to API-393). Admin only.
import type { PilotOrgPodDeleteResult, PilotOrgUnitNode } from '@pms/contracts/api';
import { uuid } from '@pms/platform/ids';
import { activePerson, audit, forbidden, invalid, isActivePerson, notFound, prepare, type Stmt, wsAll, wsFirst, wsWrite, type WsContext } from '@pms/workspace';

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
    const parent = await wsFirst<{ id: string }>(ctx, `SELECT id FROM org_unit WHERE id = :id AND kind = 'pod' AND archived = 0`, { id: parentId });
    if (parent === null) throw invalid(['parentUnitId'], 'parent_not_found');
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

  if (body.name !== undefined) {
    sets.push('name = :name');
    binds.name = body.name;
    fields.push('name');
  }
  if (body.parentUnitId !== undefined && body.parentUnitId !== existing.parent_id) {
    if (body.parentUnitId === id) throw invalid(['parentUnitId'], 'parent_cycle');
    const validParent = await wsFirst<{ id: string }>(ctx, `SELECT id FROM org_unit WHERE id = :p AND kind IN ('department','pod') AND archived = 0`, { p: body.parentUnitId });
    if (validParent === null) throw invalid(['parentUnitId'], 'parent_not_found');
    sets.push('parent_id = :parent');
    binds.parent = body.parentUnitId;
    fields.push('parent');
  }
  const headChanged = body.headPersonId !== undefined && body.headPersonId !== existing.head_id;
  if (headChanged) {
    if (body.headPersonId !== null && body.headPersonId !== undefined && !(await isActivePerson(ctx, body.headPersonId))) {
      throw invalid(['headPersonId'], 'head_not_found');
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
  if (headChanged) stmts.push(...unitHeadStmts(ctx, id, body.headPersonId ?? null));

  const [read] = await wsWrite(ctx, stmts, {
    audit: audit(ctx, { action: 'pilot.org.pod.write', resource: 'org_unit', ids: [id], basis: 'admin', fields }),
    reads: [podReadStmt(ctx, id)],
  });
  const row = read?.[0];
  if (row === undefined) throw notFound('pod_unknown');
  return { pod: toPodNode(row) };
}

/**
 * Slash/archive a pod: shifts all direct child pods and active pod members up to the pod's parent unit
 * in one atomic batch (never orphans children).
 */
export async function deletePod(ctx: WsContext, id: string): Promise<PilotOrgPodDeleteResult> {
  requireAdmin(ctx);
  const existing = await wsFirst<{ id: string; parent_id: string | null; parent_kind: string | null }>(
    ctx,
    `SELECT u.id, u.parent_id, p.kind AS parent_kind
       FROM org_unit u LEFT JOIN org_unit p ON p.id = u.parent_id
      WHERE u.id = :id AND u.kind = 'pod' AND u.archived = 0`,
    { id },
  );
  if (existing === null || existing.parent_id === null) throw notFound('pod_unknown');
  const targetParentId = existing.parent_id;

  const [childUnits, members] = await Promise.all([
    wsAll<{ id: string }>(ctx, `SELECT id FROM org_unit WHERE parent_id = :id AND archived = 0`, { id }),
    wsAll<{ person_id: string }>(ctx, `SELECT person_id FROM person_org_unit WHERE org_unit_id = :id AND kind = 'pod' AND valid_to IS NULL`, { id }),
  ]);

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
  ];

  // If the pod's parent is another pod, shift members into that parent pod; if parent is department root, they become direct department members.
  if (existing.parent_kind === 'pod') {
    for (const m of members) {
      stmts.push(
        prepare(
          ctx.db,
          `INSERT INTO person_org_unit (id, person_id, org_unit_id, kind, valid_from, valid_to, source, set_by_person_id, created_at)
           VALUES (:id, :p, :parent, 'pod', :today, NULL, 'app', :by, :now)`,
          { id: uuid(), p: m.person_id, parent: targetParentId, today: ctx.today, by: ctx.actor.personId, now: ctx.now },
        ),
      );
    }
  }

  await wsWrite(ctx, stmts, {
    audit: audit(ctx, { action: 'pilot.org.pod.write', resource: 'org_unit', ids: [id], basis: 'admin', fields: ['archive', 'reparent'] }),
  });

  return {
    deletedPodId: id,
    movedUnits: childUnits.length,
    movedMembers: members.length,
    targetParentId,
  };
}
