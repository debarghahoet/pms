// The org tree's backend rules, one by one (docs/dev/pilot.md): the owner's tree (a department head at the root, pods with a
// manager, employees under them), manual changes beating Keka, slash-and-shift-up, the dry runs that match the writes, and the
// races two admins can run. Each describe makes its own department so the tests do not share a head. Synthetic people only.
import { beforeAll, describe, expect, it } from 'vitest';
import type { PilotOrgPodDeleteResult, PilotOrgSlashPlan, PilotOrgSlashResult, PilotOrgTreeResponse, PilotOrgUnitNode, PilotPosition, WsPeopleAdded, WsPeopleDepartmentWritten } from '@pms/contracts/api';
import { call, createTestOrg, rows, type TestOrg, withRivalBeforeWrite } from '../../workspace/core/testkit.ts';
import { WORKSPACE_ENDPOINTS } from '@pms/workspace';
import { pilotOrgEndpoints } from './endpoints.ts';

let org: TestOrg;
const people = WORKSPACE_ENDPOINTS; // no mail settings in the tests, so no invitation is sent
const PILOT = { PRODUCT: 'pilot' } as const;

beforeAll(async () => {
  org = await createTestOrg();
});

const admin = () => org.ctx(org.admin, { env: PILOT });
const api = async <T = unknown>(id: string, input: { params?: Record<string, string>; query?: Record<string, string>; body?: unknown } = {}): Promise<T> =>
  call<T>(pilotOrgEndpoints, id, await admin(), input);
const peopleApi = async <T = unknown>(id: string, input: { params?: Record<string, string>; body?: unknown } = {}): Promise<T> =>
  call<T>(people, id, await admin(), input);

let n = 0;
async function addDept(name: string): Promise<string> {
  return (await peopleApi<WsPeopleDepartmentWritten>('API-311', { body: { name: `${name} ${(n += 1)}` } })).department.id;
}
async function add(label: string, extra: { managerId?: string; departmentId?: string; designation?: string } = {}): Promise<string> {
  n += 1;
  return (await peopleApi<WsPeopleAdded>('API-305', { body: { workEmail: `tree.${n}@synthetic.example`, displayName: label, ...extra } })).personId;
}
const managerOf = async (id: string): Promise<string | null> =>
  (await rows<{ m: string }>(`SELECT manager_person_id AS m FROM reporting_line WHERE person_id = ?1 AND kind = 'primary' AND voided_at IS NULL AND valid_to IS NULL`, id))[0]?.m ?? null;
const depth = async (anc: string, desc: string): Promise<number | null> =>
  (await rows<{ depth: number }>(`SELECT depth FROM org_ancestor WHERE ancestor_id = ?1 AND descendant_id = ?2`, anc, desc))[0]?.depth ?? null;
const lineRows = async (id: string): Promise<number> => (await rows(`SELECT 1 FROM reporting_line WHERE person_id = ?1`, id)).length;
const overrides = async (id: string): Promise<string[]> => (await rows<{ field: string }>(`SELECT field FROM pilot_org_override WHERE person_id = ?1 ORDER BY field`, id)).map((r) => r.field);
const tree = async (dept: string): Promise<PilotOrgTreeResponse> => api<PilotOrgTreeResponse>('API-390', { query: { departmentId: dept } });
const setHead = (dept: string, head: string | null) => peopleApi('API-312', { params: { id: dept }, body: { headPersonId: head } });
const mkPod = async (departmentId: string, name: string, extra: Record<string, unknown> = {}): Promise<PilotOrgUnitNode> =>
  (await api<{ pod: PilotOrgUnitNode }>('API-391', { body: { departmentId, name, ...extra } })).pod;
const assign = (personId: string, body: Record<string, unknown>) => api<{ ok: true; overriddenFields: string[] }>('API-397', { params: { personId }, body });


describe('B3: a manager change through the tree API', () => {
  it('writes a line the database accepts, keeps the closure right, and stamps the override', async () => {
    const dept = await addDept('B3');
    const m1 = await add('B3 Manager One', { departmentId: dept });
    const m2 = await add('B3 Manager Two', { departmentId: dept });
    const x = await add('B3 Person', { departmentId: dept, managerId: m1 });
    const y = await add('B3 Below', { departmentId: dept, managerId: x });

    const done = await assign(x, { managerId: m2 });
    expect(done.overriddenFields).toEqual(['manager']);
    expect(await managerOf(x)).toBe(m2);
    expect(await depth(m2, y)).toBe(2);
    expect(await depth(m1, y)).toBeNull();
    expect((await rows<{ source: string }>(`SELECT source FROM reporting_line WHERE person_id = ?1 AND valid_to IS NULL AND voided_at IS NULL`, x))[0]?.source).toBe('succession');
    expect(await overrides(x)).toEqual(['manager']);
  });

  it('Reset to Keka for a manager applies Keka’s manager, by its id or by its address', async () => {
    const dept = await addDept('B3 reset');
    const m1 = await add('B3r Manager One', { departmentId: dept });
    const m2 = await add('B3r Manager Two', { departmentId: dept });
    const m3 = await add('B3r Manager Three', { departmentId: dept });
    const x = await add('B3r Person', { departmentId: dept, managerId: m1 });
    await rows(`UPDATE person SET hr_system_id = 'K-B3R-2', version = version + 1 WHERE id = ?1`, m2);
    const [m3row] = await rows<{ work_email: string }>(`SELECT work_email FROM person WHERE id = ?1`, m3);

    await assign(x, { managerId: m3 });
    await rows(`UPDATE pilot_org_override SET keka_value = 'K-B3R-2', version = version + 1 WHERE person_id = ?1 AND field = 'manager'`, x);
    expect((await api<{ appliedKeka: boolean }>('API-398', { params: { personId: x }, body: { field: 'manager', applyKeka: true } })).appliedKeka).toBe(true);
    expect(await managerOf(x)).toBe(m2);
    expect(await overrides(x)).toEqual([]);

    await assign(x, { managerId: m1 });
    await rows(`UPDATE pilot_org_override SET keka_value = ?2, version = version + 1 WHERE person_id = ?1 AND field = 'manager'`, x, m3row!.work_email.toUpperCase());
    expect((await api<{ appliedKeka: boolean }>('API-398', { params: { personId: x }, body: { field: 'manager', applyKeka: true } })).appliedKeka).toBe(true);
    expect(await managerOf(x)).toBe(m3);
  });
});

describe('M1: Assign writes and stamps only what changed', () => {
  it('saving the values a person already has writes nothing and pins nothing', async () => {
    const dept = await addDept('M1');
    const m = await add('M1 Manager', { departmentId: dept });
    const x = await add('M1 Person', { departmentId: dept, managerId: m, designation: 'Engineer' });
    const before = await lineRows(x);

    const same = await assign(x, { departmentId: dept, podId: null, managerId: m, positionId: null, designation: 'Engineer' });
    expect(same.overriddenFields).toEqual([]);
    expect(await lineRows(x)).toBe(before);
    expect(await overrides(x)).toEqual([]);

    const one = await assign(x, { departmentId: dept, podId: null, managerId: m, positionId: null, designation: 'Lead' });
    expect(one.overriddenFields).toEqual(['designation']);
    expect(await lineRows(x)).toBe(before);
    expect(await overrides(x)).toEqual(['designation']);
  });

  it('a department change leaves the old pod and position behind, and does not pin what the admin did not touch', async () => {
    const d1 = await addDept('M1 from');
    const d2 = await addDept('M1 to');
    const pod = await mkPod(d1, 'Old Pod');
    const pos = (await api<{ position: PilotPosition }>('API-395', { body: { departmentId: d1, name: 'Old Role', tier: 2 } })).position;
    const x = await add('M1 Mover', { departmentId: d1 });
    await assign(x, { podId: pod.id, positionId: pos.id });
    expect(await overrides(x)).toEqual(['pod', 'position']);

    const moved = await assign(x, { departmentId: d2 });
    expect(moved.overriddenFields).toEqual(['department']);
    expect(await rows(`SELECT 1 FROM person_org_unit WHERE person_id = ?1 AND kind = 'pod' AND valid_to IS NULL`, x)).toEqual([]);
    expect(await rows(`SELECT 1 FROM pilot_position_assignment WHERE person_id = ?1`, x)).toEqual([]);
  });
});

describe('M8: the pod’s head is its members’ manager', () => {
  it('moves the members to a new head, spares a manager pinned by hand, flags the mismatch, and adds newcomers under the head', async () => {
    const dept = await addDept('M8');
    const head = await add('M8 Pod Manager', { departmentId: dept });
    const pod = await mkPod(dept, 'Pod One');
    const m1 = await add('M8 Member One', { departmentId: dept });
    const m2 = await add('M8 Member Two', { departmentId: dept });
    const pinned = await add('M8 Pinned', { departmentId: dept });
    const other = await add('M8 Other Boss', { departmentId: dept });
    for (const id of [m1, m2, pinned]) await assign(id, { podId: pod.id });
    await assign(pinned, { managerId: other });

    const updated = await api<{ pod: PilotOrgUnitNode }>('API-392', { params: { id: pod.id }, body: { headPersonId: head } });
    expect(updated.pod.head?.id).toBe(head);
    expect(await managerOf(m1)).toBe(head);
    expect(await managerOf(m2)).toBe(head);
    expect(await managerOf(pinned)).toBe(other);
    const t = await tree(dept);
    expect(t.members.find((m) => m.personId === pinned)?.podHeadMismatch).toBe(true);
    expect(t.members.find((m) => m.personId === m1)?.podHeadMismatch).toBe(false);

    const newcomer = await add('M8 Newcomer', { departmentId: dept });
    const joined = await assign(newcomer, { podId: pod.id });
    expect(joined.overriddenFields).toEqual(['pod']);
    expect(await managerOf(newcomer)).toBe(head);
    expect(await overrides(newcomer)).toEqual(['pod']);

    // the dialog sends every field on every save: the manager it sends is the current one, so the pod's head still wins
    const sends = await add('M8 Sends All', { departmentId: dept, managerId: other });
    const all = await assign(sends, { departmentId: dept, podId: pod.id, managerId: other, positionId: null, designation: null });
    expect(all.overriddenFields).toEqual(['pod']);
    expect(await managerOf(sends)).toBe(head);

    const head2 = await add('M8 Second Manager', { departmentId: dept });
    await api('API-392', { params: { id: pod.id }, body: { headPersonId: head2 } });
    expect(await managerOf(m1)).toBe(head2);
    expect(await managerOf(newcomer)).toBe(head2);
    expect(await managerOf(pinned)).toBe(other);
  });

  it('does not put a member above the new head onto the head (no loop)', async () => {
    const dept = await addDept('M8 loop');
    const pod = await mkPod(dept, 'Loop Pod');
    const boss = await add('M8L Boss', { departmentId: dept });
    const below = await add('M8L Below', { departmentId: dept, managerId: boss });
    await assign(boss, { podId: pod.id });
    await assign(below, { podId: pod.id });
    await api('API-392', { params: { id: pod.id }, body: { headPersonId: below } });
    expect(await managerOf(boss)).toBeNull();
    expect(await managerOf(below)).toBe(boss);
  });
});

describe('pods: parents', () => {
  it('keeps a pod inside its department and out of a loop', async () => {
    const d1 = await addDept('Pods one');
    const d2 = await addDept('Pods two');
    const a = await mkPod(d1, 'Pod A');
    const b = await mkPod(d1, 'Pod B', { parentUnitId: a.id });
    const foreign = await mkPod(d2, 'Pod F');

    await expect(api('API-391', { body: { departmentId: d1, name: 'Cross', parentUnitId: foreign.id } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(api('API-392', { params: { id: b.id }, body: { parentUnitId: foreign.id } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(api('API-392', { params: { id: a.id }, body: { parentUnitId: b.id } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(api('API-392', { params: { id: a.id }, body: { parentUnitId: a.id } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    expect((await api<{ pod: PilotOrgUnitNode }>('API-392', { params: { id: b.id }, body: { parentUnitId: d1 } })).pod.parentId).toBe(d1);
  });
});

describe('the dry runs match the writes', () => {
  it('a mid-level slash: the plan names who moves and where, and the write moves exactly them', async () => {
    const dept = await addDept('Plan mid');
    const top = await add('Plan Top', { departmentId: dept });
    const mid = await add('Plan Mid', { departmentId: dept, managerId: top });
    const r1 = await add('Plan R1', { departmentId: dept, managerId: mid });
    const r2 = await add('Plan R2', { departmentId: dept, managerId: mid });
    const plan = await api<PilotOrgSlashPlan>('API-401', { params: { personId: mid } });
    expect(plan.items.map((i) => i.personId).sort()).toEqual([r1, r2].sort());
    expect(plan.items.every((i) => i.newManagerId === top)).toBe(true);
    expect([plan.shiftedCount, plan.unassignedCount]).toEqual([2, 0]);
    expect(await managerOf(r1)).toBe(mid); // a dry run writes nothing

    const done = await api<PilotOrgSlashResult>('API-399', { params: { personId: mid } });
    expect(done.reparentedCount).toBe(plan.items.length);
    expect(await managerOf(r1)).toBe(top);
    expect(await managerOf(r2)).toBe(top);
  });

  it('a department head’s slash: everyone under them is unassigned, and a new head picks them up', async () => {
    const dept = await addDept('Plan head');
    const head = await add('Plan Head', { departmentId: dept });
    await setHead(dept, head);
    const a = await add('Plan HA', { departmentId: dept, managerId: head });
    const b = await add('Plan HB', { departmentId: dept, managerId: head });
    const c = await add('Plan HC', { departmentId: dept, managerId: a });
    const plan = await api<PilotOrgSlashPlan>('API-401', { params: { personId: head } });
    expect([plan.shiftedCount, plan.unassignedCount, plan.headsCleared]).toEqual([0, 2, 1]);
    expect(plan.items.every((i) => i.newManagerId === null && i.newManagerName === null)).toBe(true);

    await api('API-399', { params: { personId: head } });
    expect((await tree(dept)).unassignedIds.sort()).toEqual([a, b].sort());
    expect(await managerOf(c)).toBe(a);
    expect(await depth(a, c)).toBe(1);

    // minor 2: naming a new head attaches the unassigned, and only them
    const next = await add('Plan Next Head', { departmentId: dept });
    await setHead(dept, next);
    expect(await managerOf(a)).toBe(next);
    expect(await managerOf(b)).toBe(next);
    expect(await managerOf(c)).toBe(a);
    expect(await depth(next, c)).toBe(2);
    expect((await tree(dept)).unassignedIds).toEqual([]);
  });

  it('a pod removal: members who reported to the pod’s head move to the head above, and the plan says so', async () => {
    const dept = await addDept('Plan pod');
    const deptHead = await add('Plan PD Head', { departmentId: dept });
    await setHead(dept, deptHead);
    const podHead = await add('Plan Pod Head', { departmentId: dept, managerId: deptHead });
    const pod = await mkPod(dept, 'Doomed Pod', { headPersonId: podHead });
    const m1 = await add('Plan PM1', { departmentId: dept });
    const m2 = await add('Plan PM2', { departmentId: dept });
    const pinned = await add('Plan PM3', { departmentId: dept });
    const gone = await add('Plan PM4', { departmentId: dept });
    for (const id of [m1, m2, pinned, gone]) await assign(id, { podId: pod.id });
    await assign(pinned, { managerId: deptHead });
    await rows(`UPDATE person SET status = 'exited', exited_on = '2026-06-30', version = version + 1 WHERE id = ?1`, gone);
    expect([await managerOf(m1), await managerOf(pinned)]).toEqual([podHead, deptHead]);

    const plan = await api<PilotOrgSlashPlan>('API-402', { params: { id: pod.id } });
    expect(plan.kind).toBe('pod');
    expect(plan.items.map((i) => i.personId).sort()).toEqual([m1, m2].sort());
    expect(plan.items.every((i) => i.newManagerId === deptHead)).toBe(true);
    expect([plan.movedMembers, plan.headsCleared]).toEqual([3, 1]); // the member who left is not counted

    const done = await api<PilotOrgPodDeleteResult>('API-393', { params: { id: pod.id } });
    expect(done.movedMembers).toBe(plan.movedMembers);
    expect(await managerOf(m1)).toBe(deptHead);
    expect(await managerOf(m2)).toBe(deptHead);
    expect(await managerOf(podHead)).toBe(deptHead);
    expect(await rows(`SELECT 1 FROM org_unit_head WHERE org_unit_id = ?1 AND valid_to IS NULL`, pod.id)).toEqual([]);
  });
});

describe('M5: nobody is moved onto someone who has left', () => {
  it('walks up to the first active person above', async () => {
    const dept = await addDept('M5');
    const top = await add('M5 Top', { departmentId: dept });
    const gone = await add('M5 Gone', { departmentId: dept, managerId: top });
    const mid = await add('M5 Mid', { departmentId: dept, managerId: gone });
    const leaf = await add('M5 Leaf', { departmentId: dept, managerId: mid });
    // the full product left this person exited with the line still in place
    await rows(`UPDATE person SET status = 'exited', exited_on = '2026-06-30', version = version + 1 WHERE id = ?1`, gone);

    const res = await api<PilotOrgSlashResult>('API-399', { params: { personId: mid } });
    expect(res.newManagerId).toBe(top);
    expect(await managerOf(leaf)).toBe(top);
    expect(await depth(top, leaf)).toBe(1);
  });

  it('leaves them unassigned when nobody above is active', async () => {
    const dept = await addDept('M5 none');
    const gone = await add('M5N Gone', { departmentId: dept });
    const mid = await add('M5N Mid', { departmentId: dept, managerId: gone });
    const leaf = await add('M5N Leaf', { departmentId: dept, managerId: mid });
    await rows(`UPDATE person SET status = 'exited', exited_on = '2026-06-30', version = version + 1 WHERE id = ?1`, gone);
    const res = await api<PilotOrgSlashResult>('API-399', { params: { personId: mid } });
    expect([res.newManagerId, res.becameUnassigned]).toEqual([null, true]);
    expect(await managerOf(leaf)).toBeNull();
  });
});

describe('API-399 is the same write as Deactivate', () => {
  it('ends the sessions, writes history and audit once, and keeps the last admin', async () => {
    const dept = await addDept('Slash write');
    const other = await add('SW Other Admin', { departmentId: dept });
    await peopleApi('API-307', { params: { id: other }, body: { admin: true } });
    await rows(
      `INSERT INTO session (id_hash, person_id, created_at, last_activity_at, absolute_expires_at, idle_limit_s, privileged, ip_prefix, ua_hash)
       VALUES ('sw-session-hash', ?1, '2026-12-09T05:00:00.000Z', '2026-12-09T05:00:00.000Z', '2027-01-01T00:00:00.000Z', 900, 0, 'x', 'x')`,
      other,
    );
    expect((await rows(`SELECT 1 FROM session WHERE person_id = ?1`, other)).length).toBe(1);
    await api('API-399', { params: { personId: other } });
    expect((await rows(`SELECT 1 FROM session WHERE person_id = ?1`, other)).length).toBe(0);
    expect((await rows(`SELECT 1 FROM audit_event WHERE action = 'people.update' AND resource_ids_json LIKE ?1`, `%${other}%`)).length).toBe(1);
    expect((await rows(`SELECT 1 FROM ws_activity WHERE entity_id = ?1 AND action = 'deactivated'`, other)).length).toBe(1);
    await expect(api('API-399', { params: { personId: other } })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
    await expect(api('API-399', { params: { personId: org.admin.id } })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
  });
});

describe('the last admin', () => {
  it('cannot be slashed away by two admins at the same moment', async () => {
    const dept = await addDept('Last admin');
    const other = await add('LA Other Admin', { departmentId: dept });
    await peopleApi('API-307', { params: { id: other }, body: { admin: true } });
    // keep exactly two admins: the test admin and the other one
    const ctxOther = await org.ctx(other, { env: PILOT });
    const rival = withRivalBeforeWrite(await admin(), () => call(pilotOrgEndpoints, 'API-399', ctxOther, { params: { personId: org.admin.id } }));
    await expect(call(pilotOrgEndpoints, 'API-399', rival, { params: { personId: other } })).rejects.toMatchObject({ details: { refusal: 'last_admin' } });
    expect((await rows<{ status: string }>(`SELECT status FROM person WHERE id = ?1`, org.admin.id))[0]?.status).toBe('exited');
    await rows(`UPDATE person SET status = 'active', exited_on = NULL, version = version + 1 WHERE id = ?1`, org.admin.id);
  });
});

describe('positions', () => {
  it('rename, archive and bring back, with the name kept unique among the live ones', async () => {
    const dept = await addDept('Positions');
    const a = (await api<{ position: PilotPosition }>('API-395', { body: { departmentId: dept, name: 'Squad Lead', tier: 2 } })).position;
    const b = (await api<{ position: PilotPosition }>('API-395', { body: { departmentId: dept, name: 'Engineer', tier: 3 } })).position;

    const renamed = (await api<{ position: PilotPosition }>('API-396', { params: { id: a.id }, body: { name: 'Pod Lead', version: a.version } })).position;
    expect(renamed.name).toBe('Pod Lead');
    const archived = (await api<{ position: PilotPosition }>('API-396', { params: { id: a.id }, body: { archived: true, version: renamed.version } })).position;
    expect(archived.archived).toBe(true);
    expect((await api<{ items: PilotPosition[] }>('API-394', { query: { departmentId: dept } })).items.map((p) => p.id)).toEqual([b.id]);
    expect((await api<{ items: PilotPosition[] }>('API-394', { query: { departmentId: dept, includeArchived: 'true' } })).items.map((p) => p.id).sort()).toEqual([a.id, b.id].sort());

    // the name is free while archived, and then it is not
    const taker = (await api<{ position: PilotPosition }>('API-395', { body: { departmentId: dept, name: 'Pod Lead', tier: 2 } })).position;
    await expect(api('API-396', { params: { id: a.id }, body: { archived: false, version: archived.version } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(taker.archived).toBe(false);
    const back = (await api<{ position: PilotPosition }>('API-396', { params: { id: a.id }, body: { archived: false, name: 'Pod Lead Two', version: archived.version } })).position;
    expect([back.archived, back.name]).toEqual([false, 'Pod Lead Two']);
  });
});

describe('races: a rival writes between the read and the write', () => {
  it('M3: two managers assigned under each other at the same moment close no loop', async () => {
    const dept = await addDept('Race loop');
    const x = await add('RL X', { departmentId: dept });
    const y = await add('RL Y', { departmentId: dept });
    const victim = withRivalBeforeWrite(await admin(), () => assign(y, { managerId: x }));
    await expect(call(pilotOrgEndpoints, 'API-397', victim, { params: { personId: x }, body: { managerId: y } })).rejects.toMatchObject({ code: 'CONFLICT_STALE' });
    expect(await managerOf(y)).toBe(x);
    expect(await managerOf(x)).toBeNull();
  });

  it('M4: a report who arrives after the plan was read stops the slash, and nothing is half done', async () => {
    const dept = await addDept('Race arrive');
    const top = await add('RA Top', { departmentId: dept });
    const mid = await add('RA Mid', { departmentId: dept, managerId: top });
    const r = await add('RA Report', { departmentId: dept, managerId: mid });
    const late = await add('RA Late', { departmentId: dept, managerId: top });
    const victim = withRivalBeforeWrite(await admin(), () => assign(late, { managerId: mid }));
    await expect(call(pilotOrgEndpoints, 'API-399', victim, { params: { personId: mid } })).rejects.toMatchObject({ code: 'CONFLICT_STALE' });
    expect((await rows<{ status: string }>(`SELECT status FROM person WHERE id = ?1`, mid))[0]?.status).toBe('active');
    expect(await managerOf(r)).toBe(mid);
    // and a retry sees both reports
    const retry = await api<PilotOrgSlashResult>('API-399', { params: { personId: mid } });
    expect(retry.reparentedCount).toBe(2);
    expect(await managerOf(late)).toBe(top);
  });

  it('M4: a head and their report leaving at the same moment move nobody onto the one who left', async () => {
    const dept = await addDept('Race exit');
    const head = await add('RE Head', { departmentId: dept });
    await setHead(dept, head);
    const report = await add('RE Report', { departmentId: dept, managerId: head });
    const below = await add('RE Below', { departmentId: dept, managerId: report });
    const victim = withRivalBeforeWrite(await admin(), () => api('API-399', { params: { personId: head } }));
    await expect(call(pilotOrgEndpoints, 'API-399', victim, { params: { personId: report } })).rejects.toMatchObject({ code: 'CONFLICT_STALE' });
    expect(await managerOf(report)).toBeNull(); // the head's slash made them unassigned
    expect(await managerOf(below)).toBe(report);
    expect((await rows<{ status: string }>(`SELECT status FROM person WHERE id = ?1`, report))[0]?.status).toBe('active');
  });

  it('a Deactivate racing a slash of the same person’s report is refused the same way', async () => {
    const dept = await addDept('Race deact');
    const top = await add('RD Top', { departmentId: dept });
    const mid = await add('RD Mid', { departmentId: dept, managerId: top });
    const leaf = await add('RD Leaf', { departmentId: dept, managerId: mid });
    const victim = withRivalBeforeWrite(await org.ctx(org.admin, { env: PILOT }), async () => call(people, 'API-308', await admin(), { params: { id: top } }));
    await expect(call(people, 'API-308', victim, { params: { id: mid } })).rejects.toMatchObject({ code: 'CONFLICT_STALE' });
    expect(await managerOf(leaf)).toBe(mid);
  });

  it('positions: a save on a version a rival has moved on is stale, and a name taken meanwhile is refused', async () => {
    const dept = await addDept('Race pos');
    const p = (await api<{ position: PilotPosition }>('API-395', { body: { departmentId: dept, name: 'Race Role', tier: 2 } })).position;
    const stale = withRivalBeforeWrite(await admin(), () => api('API-396', { params: { id: p.id }, body: { tier: 3, version: p.version } }));
    await expect(call(pilotOrgEndpoints, 'API-396', stale, { params: { id: p.id }, body: { description: 'late', version: p.version } })).rejects.toMatchObject({ code: 'CONFLICT_STALE' });

    const [now] = (await api<{ items: PilotPosition[] }>('API-394', { query: { departmentId: dept } })).items;
    const dup = withRivalBeforeWrite(await admin(), () => api('API-395', { body: { departmentId: dept, name: 'Taken Meanwhile', tier: 2 } }));
    await expect(call(pilotOrgEndpoints, 'API-396', dup, { params: { id: p.id }, body: { name: 'taken meanwhile', version: now!.version } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('pods: two moves under each other at the same moment close no loop', async () => {
    const dept = await addDept('Race pods');
    const a = await mkPod(dept, 'RP A');
    const b = await mkPod(dept, 'RP B');
    const victim = withRivalBeforeWrite(await admin(), () => api('API-392', { params: { id: b.id }, body: { parentUnitId: a.id } }));
    await expect(call(pilotOrgEndpoints, 'API-392', victim, { params: { id: a.id }, body: { parentUnitId: b.id } })).rejects.toMatchObject({ code: 'CONFLICT_STALE' });
  });
});

describe('only an admin writes or plans', () => {
  it('refuses everyone else, on every read, write and both dry runs', async () => {
    const dept = await addDept('Forbidden');
    const pod = await mkPod(dept, 'FB Pod');
    const pos = (await api<{ position: PilotPosition }>('API-395', { body: { departmentId: dept, name: 'FB Role', tier: 2 } })).position;
    const x = await add('FB Person', { departmentId: dept });
    const asManager = async () => org.ctx(org.managerA, { env: PILOT });
    const cases: [string, { params?: Record<string, string>; body?: unknown; query?: Record<string, string> }][] = [
      ['API-390', { query: { departmentId: dept } }],
      ['API-394', { query: { departmentId: dept, includeArchived: 'true' } }],
      ['API-391', { body: { departmentId: dept, name: 'Nope' } }],
      ['API-392', { params: { id: pod.id }, body: { name: 'Nope' } }],
      ['API-393', { params: { id: pod.id } }],
      ['API-395', { body: { departmentId: dept, name: 'Nope', tier: 2 } }],
      ['API-396', { params: { id: pos.id }, body: { name: 'Nope', version: pos.version } }],
      ['API-397', { params: { personId: x }, body: { designation: 'Nope' } }],
      ['API-398', { params: { personId: x }, body: { field: 'designation' } }],
      ['API-399', { params: { personId: x } }],
      ['API-401', { params: { personId: x } }],
      ['API-402', { params: { id: pod.id } }],
    ];
    for (const [id, input] of cases) await expect(call(pilotOrgEndpoints, id, await asManager(), input), id).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
