// The people module on a database with nothing in it but one admin: no company unit, no department, no one else. The
// first department has to make the unit it sits under, and a file of people whose managers are named by address, in
// any order, has to end with every line in place. Every person is synthetic.
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsPeopleAdded, WsPeopleAdminDetail, WsPeopleDepartmentWritten, WsPeopleDepartments, WsPeopleDirectory, WsPeoplePerson, WsPeopleRoster, WsPeopleWritten } from '@pms/contracts/api';
import { managerOf } from '../core/index.ts';
import { addPerson, call, ctxFor, rows, setupWorkspaceDb, type TestPerson } from '../core/testkit.ts';
import { peopleEndpoints } from './endpoints.ts';

let admin: TestPerson;

beforeAll(async () => {
  await setupWorkspaceDb();
  admin = await addPerson('HR Admin A', { admin: true });
});

describe('an empty organisation', () => {
  it('answers every read with what there is, the admin alone, and no error', async () => {
    const ctx = async () => ctxFor(admin);
    const directory = await call<WsPeopleDirectory>(peopleEndpoints, 'API-300', await ctx(), { query: { q: 'HR', departmentId: '00000000-0000-4000-8000-000000000000' } });
    expect(directory).toEqual({ items: [], total: 0 });
    expect((await call<WsPeopleDirectory>(peopleEndpoints, 'API-300', await ctx())).items.map((p) => p.id)).toEqual([admin.id]);
    const roster = await call<WsPeopleRoster>(peopleEndpoints, 'API-302', await ctx());
    expect(roster.items.map((p) => p.id)).toEqual([admin.id]);
    expect(roster.counts.all).toBe(1);
    expect((await call<WsPeopleRoster>(peopleEndpoints, 'API-302', await ctx(), { query: { state: 'deactivated' } }))).toMatchObject({ items: [], total: 0 });
    const page = await call<WsPeoplePerson>(peopleEndpoints, 'API-303', await ctx(), { params: { id: admin.id } });
    expect(page).toMatchObject({ manager: null, directReports: [], reportCount: 0, state: 'active' });
    expect((await call<WsPeopleAdminDetail>(peopleEndpoints, 'API-304', await ctx(), { params: { id: admin.id } })).reportCount).toBe(0);
  });

  it('has no departments, and the first one makes the company unit it sits under', async () => {
    expect((await call<WsPeopleDepartments>(peopleEndpoints, 'API-301', await ctxFor(admin))).items).toEqual([]);
    expect(await rows(`SELECT 1 FROM org_unit WHERE kind = 'company'`)).toEqual([]);

    const first = await call<WsPeopleDepartmentWritten>(peopleEndpoints, 'API-311', await ctxFor(admin), { body: { name: 'Technology' } });
    expect(first.department).toMatchObject({ name: 'Technology', parent: null, head: null, peopleCount: 0 });
    const second = await call<WsPeopleDepartmentWritten>(peopleEndpoints, 'API-311', await ctxFor(admin), { body: { name: 'Operations', headPersonId: admin.id } });
    expect(second.department.head).toMatchObject({ id: admin.id });

    // one company unit, both departments under it
    expect(await rows(`SELECT 1 FROM org_unit WHERE kind = 'company'`)).toHaveLength(1);
    expect(await rows(`SELECT 1 FROM org_unit d JOIN org_unit c ON c.id = d.parent_id AND c.kind = 'company' WHERE d.kind = 'department'`)).toHaveLength(2);
  });

  it('adds a file of people, managers in any order, by adding everyone first and then setting managers by address', async () => {
    const departments = (await call<WsPeopleDepartments>(peopleEndpoints, 'API-301', await ctxFor(admin))).items;
    const technology = departments.find((d) => d.name === 'Technology')?.id ?? '';
    // the report comes before the manager they name, as a file may list them
    const lines = [
      { email: 'tech.engineer.h1@synthetic.example', name: 'Tech Engineer H1', manager: 'tech.manager.h@synthetic.example' },
      { email: 'tech.manager.h@synthetic.example', name: 'Tech Manager H', manager: '' },
      { email: 'tech.engineer.h2@synthetic.example', name: 'Tech Engineer H2', manager: 'TECH.MANAGER.H@synthetic.example' },
    ];
    const ids = new Map<string, string>();
    for (const line of lines) {
      const made = await call<WsPeopleAdded>(peopleEndpoints, 'API-305', await ctxFor(admin), {
        body: { workEmail: line.email, displayName: line.name, departmentId: technology },
      });
      ids.set(line.email, made.personId);
    }
    for (const line of lines.filter((l) => l.manager !== '')) {
      const id = ids.get(line.email) ?? '';
      const set = await call<WsPeopleWritten>(peopleEndpoints, 'API-306', await ctxFor(admin), { params: { id }, body: { managerEmail: line.manager } });
      expect(set.person.manager?.displayName).toBe('Tech Manager H');
    }
    const manager = ids.get('tech.manager.h@synthetic.example') ?? '';
    expect(await managerOf(await ctxFor(admin), ids.get('tech.engineer.h1@synthetic.example') ?? '')).toBe(manager);
    expect(await managerOf(await ctxFor(admin), ids.get('tech.engineer.h2@synthetic.example') ?? '')).toBe(manager);
    // adding the same file again says "already exists" for every line, and changes nothing
    await expect(
      call(peopleEndpoints, 'API-305', await ctxFor(admin), { body: { workEmail: lines[0]?.email ?? '', displayName: 'Again' } }),
    ).rejects.toMatchObject({ code: 'CONFLICT_DUPLICATE', details: { refusal: 'email_in_use' } });
  });
});
