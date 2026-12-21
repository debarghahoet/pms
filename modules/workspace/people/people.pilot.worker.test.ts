// Deactivating someone on the pilot (PRODUCT = "pilot") slashes them out of the tree: their reports shift up to the previous
// parent, or become unassigned when a department head goes. The full product leaves the lines as they were, so a
// deactivate-then-reactivate round trip there changes nobody. Every person is synthetic.
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsPeopleAdded, WsPeopleDepartmentWritten, WsPeopleWritten } from '@pms/contracts/api';
import { call, createTestOrg, rows, type TestOrg } from '../core/testkit.ts';
import { peopleEndpointsWith } from './endpoints.ts';

let org: TestOrg;
const table = peopleEndpointsWith({ mailer: () => null });
const PILOT = { PRODUCT: 'pilot' } as const;

beforeAll(async () => {
  org = await createTestOrg();
});

const as = (who: Parameters<TestOrg['ctx']>[0], pilot: boolean) => org.ctx(who, pilot ? { env: PILOT } : {});
let n = 0;
async function add(label: string, extra: Record<string, unknown> = {}): Promise<string> {
  n += 1;
  const made = await call<WsPeopleAdded>(table, 'API-305', await as(org.admin, false), {
    body: { workEmail: `pilot.slash.${n}@synthetic.example`, displayName: label, departmentId: org.departments.a, ...extra },
  });
  return made.personId;
}
const managerOf = async (id: string): Promise<string | null> =>
  (await rows<{ m: string }>(`SELECT manager_person_id AS m FROM reporting_line WHERE person_id = ?1 AND kind = 'primary' AND voided_at IS NULL AND valid_to IS NULL`, id))[0]?.m ?? null;
const depth = async (anc: string, desc: string): Promise<number | null> =>
  (await rows<{ depth: number }>(`SELECT depth FROM org_ancestor WHERE ancestor_id = ?1 AND descendant_id = ?2`, anc, desc))[0]?.depth ?? null;
const deactivate = async (id: string, pilot: boolean) => call<WsPeopleWritten>(table, 'API-308', await as(org.admin, pilot), { params: { id } });

describe('deactivating on the pilot', () => {
  it('shifts the reports of a middle manager up, at any depth, and keeps the closure right', async () => {
    const root = await add('Slash Root');
    const mid = await add('Slash Mid', { managerId: root });
    const a = await add('Slash A', { managerId: mid });
    const b = await add('Slash B', { managerId: a });
    const c = await add('Slash C', { managerId: b });
    expect(await depth(root, c)).toBe(4);

    await deactivate(mid, true);
    expect(await managerOf(a)).toBe(root);
    expect(await depth(root, a)).toBe(1);
    expect(await depth(root, b)).toBe(2);
    expect(await depth(root, c)).toBe(3);
    expect(await depth(a, c)).toBe(2);
    expect(await rows(`SELECT 1 FROM org_ancestor WHERE (ancestor_id = ?1 OR descendant_id = ?1) AND ancestor_id <> descendant_id`, mid)).toEqual([]);

    // and again, one level further down
    await deactivate(a, true);
    expect(await managerOf(b)).toBe(root);
    expect(await depth(root, c)).toBe(2);
    expect(await depth(b, c)).toBe(1);
  });

  it('makes the reports of a department head unassigned, and clears the head', async () => {
    const dept = (await call<WsPeopleDepartmentWritten>(table, 'API-311', await as(org.admin, true), { body: { name: 'Slash Dept' } })).department.id;
    const head = await add('Slash Head', { departmentId: dept });
    await call(table, 'API-312', await as(org.admin, true), { params: { id: dept }, body: { headPersonId: head } });
    const sub = await add('Slash Sub', { departmentId: dept, managerId: head });
    const leaf = await add('Slash Leaf', { departmentId: dept, managerId: sub });

    await deactivate(head, true);
    expect(await managerOf(sub)).toBeNull();
    expect(await managerOf(leaf)).toBe(sub);
    expect(await depth(sub, leaf)).toBe(1);
    expect(await rows(`SELECT 1 FROM org_ancestor WHERE (ancestor_id = ?1 OR descendant_id = ?1) AND ancestor_id <> descendant_id`, head)).toEqual([]);
    expect(await rows(`SELECT 1 FROM org_unit_head WHERE head_person_id = ?1 AND valid_to IS NULL`, head)).toEqual([]);
  });

  it('moves a suspended report too, so nobody is left pointing at the person who left', async () => {
    const root = await add('Slash Root S');
    const mid = await add('Slash Mid S', { managerId: root });
    const away = await add('Slash Away S', { managerId: mid });
    await rows(`UPDATE person SET suspended = 1, version = version + 1 WHERE id = ?1`, away);
    await deactivate(mid, true);
    expect(await managerOf(away)).toBe(root);
    expect(await rows(`SELECT 1 FROM reporting_line WHERE manager_person_id = ?1 AND valid_to IS NULL AND voided_at IS NULL`, mid)).toEqual([]);
  });

  it('says so in the audit, once', async () => {
    const root = await add('Slash Root A');
    const mid = await add('Slash Mid A', { managerId: root });
    await add('Slash Rep A', { managerId: mid });
    await deactivate(mid, true);
    const events = await rows<{ details: string }>(`SELECT details_json AS details FROM audit_event WHERE action = 'people.update' AND resource_ids_json LIKE ?1`, `%${mid}%`);
    expect(events).toHaveLength(1);
    expect(events[0]?.details).toContain('manager');
  });
});

describe('deactivating in the full product', () => {
  it('leaves every line as it was, so a round trip changes nobody', async () => {
    const root = await add('Full Root');
    const mid = await add('Full Mid', { managerId: root });
    const rep = await add('Full Rep', { managerId: mid });

    await deactivate(mid, false);
    expect(await managerOf(rep)).toBe(mid);
    expect(await depth(mid, rep)).toBe(1);

    await call(table, 'API-309', await as(org.admin, false), { params: { id: mid } });
    expect(await managerOf(rep)).toBe(mid);
    expect(await managerOf(mid)).toBe(root);
  });
});

describe('M2: People edits pin what an admin sets by hand', () => {
  const overrides = async (id: string): Promise<string[]> => (await rows<{ field: string }>(`SELECT field FROM pilot_org_override WHERE person_id = ?1 ORDER BY field`, id)).map((r) => r.field);
  const edit = async (id: string, body: Record<string, unknown>, pilot: boolean) => call<WsPeopleWritten>(table, 'API-306', await as(org.admin, pilot), { params: { id }, body });

  it('stamps each changed manager, department and designation on the pilot, and only those', async () => {
    const boss = await add('M2 Boss');
    const x = await add('M2 Person', { designation: 'Engineer' });
    const other = (await call<WsPeopleDepartmentWritten>(table, 'API-311', await as(org.admin, true), { body: { name: 'M2 Dept' } })).department.id;

    await edit(x, { displayName: 'M2 Renamed' }, true);
    expect(await overrides(x)).toEqual([]);
    await edit(x, { managerId: boss, designation: 'Engineer' }, true);
    expect(await overrides(x)).toEqual(['manager']);
    await edit(x, { departmentId: other, designation: 'Lead' }, true);
    expect(await overrides(x)).toEqual(['department', 'designation', 'manager']);
  });

  it('stamps nothing in the full product', async () => {
    const boss = await add('M2 Full Boss');
    const x = await add('M2 Full Person');
    await edit(x, { managerId: boss, designation: 'Lead' }, false);
    expect(await overrides(x)).toEqual([]);
  });

  it('a department change on the pilot leaves the old pod and position behind', async () => {
    const x = await add('M2 Leaver');
    const dept = org.departments.a;
    const pod = 'pod-m2-leaver';
    await rows(`INSERT INTO org_unit (id, kind, name, parent_id, source, created_at, updated_at) VALUES (?1, 'pod', 'M2 Pod', ?2, 'app', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`, pod, dept);
    await rows(
      `INSERT INTO person_org_unit (id, person_id, org_unit_id, kind, valid_from, valid_to, source, created_at) VALUES ('pou-m2-leaver', ?1, ?2, 'pod', '2026-01-01', NULL, 'app', '2026-01-01T00:00:00.000Z')`,
      x,
      pod,
    );
    await edit(x, { departmentId: org.departments.b }, true);
    expect(await rows(`SELECT 1 FROM person_org_unit WHERE person_id = ?1 AND kind = 'pod' AND valid_to IS NULL`, x)).toEqual([]);
  });
});
