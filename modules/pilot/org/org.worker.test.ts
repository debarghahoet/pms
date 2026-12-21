// Tests for pilot org tree, pods, configurable department-level positions, manual Keka overrides (D-P5),
// slash-and-reparent rule (D-P3), (the Keka webhook's tests are keka.worker.test.ts).
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PilotOrgPodDeleteResult, PilotOrgSlashResult, PilotOrgTreeResponse, PilotOrgUnitNode, PilotPosition } from '@pms/contracts/api';
import { addLine, addPerson, call, createTestOrg, rows, type TestOrg } from '../../workspace/core/testkit.ts';
import { pilotOrgEndpoints } from './endpoints.ts';

let org: TestOrg;
let deptId: string;

beforeAll(async () => {
  org = await createTestOrg();
  const [d] = await rows<{ id: string }>(`SELECT id FROM org_unit WHERE kind = 'department' ORDER BY created_at LIMIT 1`);
  deptId = d!.id;
  // Ensure org_ancestor has the base org's reporting lines seeded cleanly for depth checks
  await env.DB.prepare(
    `INSERT OR IGNORE INTO org_ancestor (ancestor_id, descendant_id, depth) VALUES (?1, ?1, 0), (?2, ?2, 0), (?3, ?3, 0)`,
  )
    .bind(org.head.id, org.managerA.id, org.reportA1.id)
    .run();
});

async function adminCtx() {
  return org.ctx(org.admin);
}

describe('pods & slash-and-reparent unit deletion', () => {
  it('creates, updates, and deletes a pod while shifting child pods and members up to parent', async () => {
    const ctx = await adminCtx();
    const { pod: parentPod } = await call<{ pod: PilotOrgUnitNode }>(pilotOrgEndpoints, 'API-391', ctx, {
      body: { departmentId: deptId, name: 'Platform Pod', headPersonId: org.managerA.id },
    });
    const { pod: childPod } = await call<{ pod: PilotOrgUnitNode }>(pilotOrgEndpoints, 'API-391', ctx, {
      body: { departmentId: deptId, name: 'Core API Sub-Pod', parentUnitId: parentPod.id },
    });

    // Assign reportA1 to childPod (also sets manual override for 'pod')
    const assigned = await call<{ ok: true; overriddenFields: string[] }>(pilotOrgEndpoints, 'API-397', ctx, {
      params: { personId: org.reportA1.id },
      body: { podId: childPod.id, departmentId: deptId },
    });
    expect(assigned.overriddenFields).toContain('pod');

    // Rename childPod
    const { pod: renamed } = await call<{ pod: PilotOrgUnitNode }>(pilotOrgEndpoints, 'API-392', ctx, {
      params: { id: childPod.id },
      body: { name: 'Core Services Sub-Pod' },
    });
    expect(renamed.name).toBe('Core Services Sub-Pod');

    // Delete parentPod -> childPod reparents up to department root
    const deleted = await call<PilotOrgPodDeleteResult>(pilotOrgEndpoints, 'API-393', ctx, {
      params: { id: parentPod.id },
    });
    expect(deleted.movedUnits).toBe(1);
    expect(deleted.targetParentId).toBe(deptId);

    const [moved] = await rows<{ parent_id: string }>(`SELECT parent_id FROM org_unit WHERE id = ?1`, childPod.id);
    expect(moved?.parent_id).toBe(deptId);
  });
});

describe('department-level configurable positions', () => {
  it('creates, updates with version check, rejects duplicate names and stale versions', async () => {
    const ctx = await adminCtx();
    const { position } = await call<{ position: PilotPosition }>(pilotOrgEndpoints, 'API-395', ctx, {
      body: {
        departmentId: deptId,
        name: 'Pod Lead',
        tier: 2,
        description: 'Leads a single delivery pod',
        metadata: { canRate: true, maxSpan: 8 },
      },
    });
    expect(position.name).toBe('Pod Lead');
    expect(position.tier).toBe(2);
    expect(position.metadata).toEqual({ canRate: true, maxSpan: 8 });

    // Duplicate name rejected
    await expect(
      call(pilotOrgEndpoints, 'API-395', ctx, { body: { departmentId: deptId, name: 'pod lead', tier: 3 } }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });

    // Update succeeds with right version
    const { position: updated } = await call<{ position: PilotPosition }>(pilotOrgEndpoints, 'API-396', ctx, {
      params: { id: position.id },
      body: { name: 'Pod Manager', tier: 2, version: 1 },
    });
    expect(updated.version).toBe(2);
    expect(updated.name).toBe('Pod Manager');

    // Stale version fails
    await expect(
      call(pilotOrgEndpoints, 'API-396', ctx, { params: { id: position.id }, body: { tier: 1, version: 1 } }),
    ).rejects.toMatchObject({ code: 'CONFLICT_STALE' });

    // List returns updated position
    const listed = await call<{ items: PilotPosition[] }>(pilotOrgEndpoints, 'API-394', ctx, {
      query: { departmentId: deptId },
    });
    expect(listed.items.some((p) => p.id === position.id && p.name === 'Pod Manager')).toBe(true);
  });
});

describe('slash-and-reparent rule (D-P3)', () => {
  it('shifts a mid-level manager reports up to their previous parent and decrements org_ancestor depth', async () => {
    const ctx = await adminCtx();
    const root = await addPerson('tree.root', { departmentId: deptId });
    const mid = await addPerson('tree.mid', { departmentId: deptId });
    const leaf = await addPerson('tree.leaf', { departmentId: deptId });

    // Build root -> mid -> leaf using API-397 so org_ancestor is populated accurately
    await call(pilotOrgEndpoints, 'API-397', ctx, { params: { personId: mid.id }, body: { managerId: root.id } });
    await call(pilotOrgEndpoints, 'API-397', ctx, { params: { personId: leaf.id }, body: { managerId: mid.id } });

    const beforeDepth = await rows<{ depth: number }>(
      `SELECT depth FROM org_ancestor WHERE ancestor_id = ?1 AND descendant_id = ?2`,
      root.id,
      leaf.id,
    );
    expect(beforeDepth[0]?.depth).toBe(2);

    const res = await call<PilotOrgSlashResult>(pilotOrgEndpoints, 'API-399', ctx, { params: { personId: mid.id } });
    expect(res.reparentedCount).toBe(1);
    expect(res.newManagerId).toBe(root.id);
    expect(res.becameUnassigned).toBe(false);

    const afterLine = await rows<{ manager_person_id: string }>(
      `SELECT manager_person_id FROM reporting_line WHERE person_id = ?1 AND voided_at IS NULL AND valid_to IS NULL`,
      leaf.id,
    );
    expect(afterLine[0]?.manager_person_id).toBe(root.id);

    const afterDepth = await rows<{ depth: number }>(
      `SELECT depth FROM org_ancestor WHERE ancestor_id = ?1 AND descendant_id = ?2`,
      root.id,
      leaf.id,
    );
    expect(afterDepth[0]?.depth).toBe(1);
  });

  it('sets direct reports to unassigned when a Department Head is slashed', async () => {
    const ctx = await adminCtx();
    const deptHead = await addPerson('dept.head.slash', { departmentId: deptId });
    const sub = await addPerson('dept.sub.slash', { departmentId: deptId });
    await env.DB.prepare(
      `INSERT INTO org_unit_head (id, org_unit_id, head_person_id, valid_from, valid_to, source, created_at)
       VALUES ('head-slash-row', ?1, ?2, '2026-01-01', NULL, 'hr', '2026-01-01T00:00:00.000Z')
       ON CONFLICT DO NOTHING`,
    )
      .bind(deptId, deptHead.id)
      .run();
    // Ensure deptHead is the open head for deptId
    await env.DB.prepare(`DELETE FROM org_unit_head WHERE org_unit_id = ?1 AND head_person_id <> ?2`).bind(deptId, deptHead.id).run();
    await addLine(sub.id, deptHead.id);
    await call(pilotOrgEndpoints, 'API-397', ctx, { params: { personId: sub.id }, body: { managerId: deptHead.id } });

    await env.DB.prepare(`UPDATE person SET department_id = ?1, version = version + 1 WHERE id = ?2`).bind(deptId, deptHead.id).run();
    await env.DB.prepare(`UPDATE person SET department_id = ?1, version = version + 1 WHERE id = ?2`).bind(deptId, sub.id).run();
    const res = await call<PilotOrgSlashResult>(pilotOrgEndpoints, 'API-399', await adminCtx(), { params: { personId: deptHead.id } });
    expect(res.newManagerId).toBeNull();
    expect(res.becameUnassigned).toBe(true);
    expect(res.headsCleared).toBeGreaterThanOrEqual(1);

    const tree = await call<PilotOrgTreeResponse>(pilotOrgEndpoints, 'API-390', await adminCtx(), { query: { departmentId: deptId } });
    expect(tree.unassignedIds).toContain(sub.id);
  });
});
