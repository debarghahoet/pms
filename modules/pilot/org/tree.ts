// Read model for a single department's org tree (API-390).
// Returns: optional companyRoot, department meta + head, pods inside the department,
// department-level configurable positions, active members with manager/pod/position/overrides, and unassignedIds.
import type { PilotOrgMemberNode, PilotOrgTreeResponse, PilotOrgUnitNode, PilotOverrideEntry, PilotPosition, PilotPositionMetadata } from '@pms/contracts/api';
import { primaryLine } from '@pms/policy';
import { activePerson, forbidden, notFound, prepare, wsAll, wsFirst, wsRead, type WsContext, type WsRow } from '@pms/workspace';

const LINE = primaryLine('rl');
const HEAD_IN_FORCE = `h.valid_from <= :today AND (h.valid_to IS NULL OR h.valid_to > :today)`;

export function parseMetadata(raw: unknown): PilotPositionMetadata {
  if (typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as PilotPositionMetadata;
  } catch {
    // ignore malformed json fallback
  }
  return {};
}

export function mapPositionRow(row: WsRow): PilotPosition {
  const r = row as Record<string, unknown>;
  return {
    id: String(r.id),
    departmentId: String(r.department_id),
    name: String(r.name),
    tier: Number(r.tier),
    description: r.description === null || r.description === undefined ? null : String(r.description),
    metadata: parseMetadata(r.metadata_json),
    archived: r.archived === 1 || r.archived === true,
    assignedCount: Number(r.assigned_count ?? 0),
    version: Number(r.version),
  };
}

function mapUnitNode(row: WsRow): PilotOrgUnitNode {
  const r = row as Record<string, unknown>;
  return {
    id: String(r.id),
    kind: r.kind as 'company' | 'department' | 'pod',
    name: String(r.name),
    parentId: r.parent_id === null || r.parent_id === undefined ? null : String(r.parent_id),
    head: r.head_id === null || r.head_id === undefined ? null : { id: String(r.head_id), displayName: String(r.head_name) },
    memberCount: Number(r.member_count ?? 0),
  };
}

export async function readOrgTree(ctx: WsContext, departmentId: string): Promise<PilotOrgTreeResponse> {
  // Admin only, like every other org endpoint: the tree shows heads, pods, tiers and Keka links that the directory hides.
  if (!ctx.actor.isAdmin) throw forbidden('pilot_org_admin_only');
  const deptRow = await wsFirst<WsRow>(
    ctx,
    `SELECT u.id, u.kind, u.name, u.parent_id, hp.id AS head_id, hp.display_name AS head_name,
            (SELECT COUNT(*) FROM person p WHERE p.department_id = u.id AND ${activePerson('p')}) AS member_count
       FROM org_unit u
       LEFT JOIN org_unit_head h ON h.org_unit_id = u.id AND ${HEAD_IN_FORCE}
       LEFT JOIN person hp ON hp.id = h.head_person_id
      WHERE u.id = :dept AND u.kind = 'department' AND u.archived = 0`,
    { dept: departmentId, today: ctx.today },
  );
  if (deptRow === null) throw notFound('department_unknown');

  const [companyRows, podRows, posRows, memberRows, overrideRows] = await wsRead(ctx, [
    prepare(
      ctx.db,
      `SELECT u.id, u.kind, u.name, u.parent_id, hp.id AS head_id, hp.display_name AS head_name,
              (SELECT COUNT(*) FROM org_unit d WHERE d.kind = 'department' AND d.archived = 0) AS member_count
         FROM org_unit u
         LEFT JOIN org_unit_head h ON h.org_unit_id = u.id AND ${HEAD_IN_FORCE}
         LEFT JOIN person hp ON hp.id = h.head_person_id
        WHERE u.kind = 'company' AND u.archived = 0 ORDER BY u.created_at LIMIT 1`,
      { today: ctx.today },
    ),
    prepare(
      ctx.db,
      `WITH RECURSIVE sub (id, depth) AS (
         SELECT id, 0 FROM org_unit WHERE id = :dept
         UNION ALL
         SELECT u.id, sub.depth + 1 FROM org_unit u JOIN sub ON u.parent_id = sub.id
          WHERE u.kind = 'pod' AND u.archived = 0 AND sub.depth < 12
       )
       SELECT u.id, u.kind, u.name, u.parent_id, hp.id AS head_id, hp.display_name AS head_name,
              (SELECT COUNT(*) FROM person_org_unit po JOIN person p ON p.id = po.person_id
                WHERE po.org_unit_id = u.id AND po.kind = 'pod' AND po.valid_to IS NULL AND ${activePerson('p')}) AS member_count
         FROM org_unit u
         JOIN sub ON sub.id = u.id
         LEFT JOIN org_unit_head h ON h.org_unit_id = u.id AND ${HEAD_IN_FORCE}
         LEFT JOIN person hp ON hp.id = h.head_person_id
        WHERE u.kind = 'pod' AND u.archived = 0
        ORDER BY sub.depth, u.name, u.id`,
      { dept: departmentId, today: ctx.today },
    ),
    prepare(
      ctx.db,
      `SELECT pp.id, pp.department_id, pp.name, pp.tier, pp.description, pp.metadata_json, pp.archived, pp.version,
              (SELECT COUNT(*) FROM pilot_position_assignment pa JOIN person p ON p.id = pa.person_id
                WHERE pa.position_id = pp.id AND ${activePerson('p')}) AS assigned_count
         FROM pilot_position pp
        WHERE pp.department_id = :dept AND pp.archived = 0
        ORDER BY pp.tier, pp.name, pp.id`,
      { dept: departmentId },
    ),
    prepare(
      ctx.db,
      `SELECT p.id, p.display_name, p.work_email, p.designation, p.hr_system_id,
              rl.manager_person_id AS manager_id,
              po.org_unit_id AS pod_id,
              pos.id AS position_id, pos.name AS position_name, pos.tier AS position_tier
         FROM person p
         LEFT JOIN reporting_line rl ON rl.person_id = p.id AND ${LINE}
         LEFT JOIN person_org_unit po ON po.person_id = p.id AND po.kind = 'pod' AND po.valid_to IS NULL
           AND po.org_unit_id IN (
             WITH RECURSIVE sub (id, depth) AS (
               SELECT id, 0 FROM org_unit WHERE id = :dept
               UNION ALL
               SELECT u.id, sub.depth + 1 FROM org_unit u JOIN sub ON u.parent_id = sub.id
                WHERE u.kind = 'pod' AND u.archived = 0 AND sub.depth < 12
             ) SELECT id FROM sub WHERE id <> :dept
           )
         LEFT JOIN pilot_position_assignment pa ON pa.person_id = p.id AND pa.department_id = :dept
         LEFT JOIN pilot_position pos ON pos.id = pa.position_id AND pos.archived = 0
        WHERE p.department_id = :dept AND ${activePerson('p')}
        ORDER BY p.display_name, p.id`,
      { dept: departmentId, today: ctx.today },
    ),
    ctx.actor.isAdmin
      ? prepare(
          ctx.db,
          `SELECT o.person_id, o.field, sp.display_name AS set_by_name, o.set_at, o.reason, o.keka_value
             FROM pilot_org_override o
             JOIN person p ON p.id = o.person_id
             JOIN person sp ON sp.id = o.set_by
            WHERE p.department_id = :dept AND ${activePerson('p')}`,
          { dept: departmentId },
        )
      : prepare(ctx.db, `SELECT 1 WHERE 0`, {}),
  ]);

  const deptHeadId = deptRow.head_id === null || deptRow.head_id === undefined ? null : String(deptRow.head_id);
  const memberIds = new Set((memberRows ?? []).map((r) => String(r.id)));
  const overridesByPerson = new Map<string, PilotOverrideEntry[]>();

  if (ctx.actor.isAdmin) {
    for (const r of overrideRows ?? []) {
      const pid = String(r.person_id);
      const list = overridesByPerson.get(pid) ?? [];
      list.push({
        field: r.field as PilotOverrideEntry['field'],
        setByName: String(r.set_by_name),
        setAt: String(r.set_at),
        reason: r.reason === null || r.reason === undefined ? null : String(r.reason),
        kekaValue: r.keka_value === null || r.keka_value === undefined ? null : String(r.keka_value),
      });
      overridesByPerson.set(pid, list);
    }
  }

  // Direct report counts inside this department
  const directCounts = new Map<string, number>();
  for (const r of memberRows ?? []) {
    const mid = r.manager_id === null || r.manager_id === undefined ? null : String(r.manager_id);
    if (mid !== null && memberIds.has(mid)) {
      directCounts.set(mid, (directCounts.get(mid) ?? 0) + 1);
    }
  }

  const podHeads = new Map<string, string>();
  for (const pod of podRows ?? []) if (pod.head_id !== null && pod.head_id !== undefined) podHeads.set(String(pod.id), String(pod.head_id));

  const members: PilotOrgMemberNode[] = [];
  const unassignedIds: string[] = [];

  for (const r of memberRows ?? []) {
    const pid = String(r.id);
    const managerId = r.manager_id === null || r.manager_id === undefined ? null : String(r.manager_id);
    const isDeptHead = deptHeadId !== null && pid === deptHeadId;
    if (!isDeptHead && (managerId === null || !memberIds.has(managerId))) {
      unassignedIds.push(pid);
    }
    const podId = r.pod_id === null || r.pod_id === undefined ? null : String(r.pod_id);
    const podHead = podId === null ? undefined : podHeads.get(podId);
    members.push({
      personId: pid,
      displayName: String(r.display_name),
      ...(ctx.actor.isAdmin ? { workEmail: String(r.work_email) } : {}),
      designation: r.designation === null || r.designation === undefined ? null : String(r.designation),
      managerId,
      podId,
      // the owner's model: a pod's manager is the reporting manager of its members; anything left over is shown, not hidden
      podHeadMismatch: podHead !== undefined && podHead !== pid && managerId !== podHead,
      isDepartmentHead: isDeptHead,
      position:
        r.position_id === null || r.position_id === undefined
          ? null
          : { id: String(r.position_id), name: String(r.position_name), tier: Number(r.position_tier) },
      overrides: overridesByPerson.get(pid) ?? [],
      directReportCount: directCounts.get(pid) ?? 0,
      hasKekaLink: r.hr_system_id !== null && r.hr_system_id !== undefined,
    });
  }

  const companyRow = companyRows?.[0];
  return {
    companyRoot: companyRow === undefined ? null : mapUnitNode(companyRow),
    department: mapUnitNode(deptRow),
    pods: (podRows ?? []).map(mapUnitNode),
    positions: (posRows ?? []).map(mapPositionRow),
    members,
    unassignedIds,
    canManage: ctx.actor.isAdmin,
  };
}

export async function listActivePodsInDept(ctx: WsContext, departmentId: string): Promise<Set<string>> {
  const rows = await wsAll<{ id: string }>(
    ctx,
    `WITH RECURSIVE sub (id, depth) AS (
       SELECT id, 0 FROM org_unit WHERE id = :dept
       UNION ALL
       SELECT u.id, sub.depth + 1 FROM org_unit u JOIN sub ON u.parent_id = sub.id
        WHERE u.kind = 'pod' AND u.archived = 0 AND sub.depth < 12
     ) SELECT id FROM sub WHERE id <> :dept`,
    { dept: departmentId },
  );
  return new Set(rows.map((r) => r.id));
}
