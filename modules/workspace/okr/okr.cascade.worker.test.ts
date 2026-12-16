// Goals cascade down the organisation, to any depth: a goal may be aligned to any readable active goal of its quarter, at any
// level and in any team, as long as that makes no loop and no chain deeper than 8. Department goals stay with their own
// department. Each test runs on a database as production starts (migrations only, no seed). Every person is synthetic.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsOkrContext, WsOkrList, WsOkrObjectiveDetail, WsOkrWritten } from '@pms/contracts/api';
import { addPerson, call, createTestOrg, type TestOrg } from '../core/testkit.ts';
import { okrEndpoints } from './endpoints.ts';

let org: TestOrg;
const PERIOD = '2026-Q4';

beforeAll(async () => {
  org = await createTestOrg();
});

type Who = Parameters<TestOrg['ctx']>[0];
type Input = { params?: Record<string, string>; query?: Record<string, string>; body?: unknown };
const api = async <T>(who: Who, id: string, input: Input = {}): Promise<T> => call<T>(okrEndpoints, id, await org.ctx(who), input);
const refused = (who: Who, id: string, code: string, input: Input = {}) => expect(api(who, id, input)).rejects.toMatchObject({ code });
const detail = (who: Who, id: string) => api<WsOkrObjectiveDetail>(who, 'API-202', { params: { id } });
const all = (who: Who, period: string) => api<WsOkrList>(who, 'API-200', { query: { view: 'all', periodKey: period } });
const make = async (who: Who, body: Record<string, unknown>): Promise<string> => (await api<WsOkrWritten>(who, 'API-201', { body })).id;
const reparent = (who: Who, id: string, parent: string | null) => api(who, 'API-203', { params: { id }, body: { parentObjectiveId: parent } });
const invalidParent = async (run: Promise<unknown>) => {
  const error = await run.then(
    () => null,
    (e: unknown) => e as { code: string; fields?: unknown; details?: unknown },
  );
  expect(error).toMatchObject({ code: 'VALIDATION_FAILED' });
  expect(JSON.stringify(error)).toContain('parentObjectiveId');
};

let company = '';
let deptA = '';
let deptB = '';
let managerGoal = '';
let reportGoal = '';

describe('department goals belong to their own department', () => {
  it('lets a manager set goals for their own department only, and an admin set them for any', async () => {
    company = await make(org.admin, { level: 'company', periodKey: PERIOD, title: 'Grow the business' });
    const body = (unit: string, title: string) => ({ level: 'department', periodKey: PERIOD, title, orgUnitId: unit, parentObjectiveId: company });
    await refused(org.managerA, 'API-201', 'FORBIDDEN', { body: body(org.departments.b, 'Not A’s to set') });
    await refused(org.managerB, 'API-201', 'FORBIDDEN', { body: body(org.departments.a, 'Not B’s to set') });
    await refused(org.reportA1, 'API-201', 'FORBIDDEN', { body: body(org.departments.a, 'A report sets none') });
    deptA = await make(org.managerA, body(org.departments.a, 'Faster delivery'));
    deptB = await make(org.managerB, body(org.departments.b, 'Better support'));
    await make(org.admin, body(org.departments.a, 'Admin sets A'));
    await make(org.admin, body(org.departments.b, 'Admin sets B'));
    expect((await detail(org.reportB1, deptA)).objective).toMatchObject({ team: { id: org.departments.a }, orgUnit: { id: org.departments.a } });
  });

  it('refuses a manager an edit of another department’s goal, and lets an admin edit both', async () => {
    await refused(org.managerA, 'API-203', 'FORBIDDEN', { params: { id: deptB }, body: { title: 'Taken over' } });
    await refused(org.managerB, 'API-203', 'FORBIDDEN', { params: { id: deptA }, body: { title: 'Taken over' } });
    await api(org.managerA, 'API-203', { params: { id: deptA }, body: { title: 'Faster delivery to customers' } });
    await api(org.admin, 'API-203', { params: { id: deptA }, body: { description: 'Edited by an admin' } });
    await api(org.admin, 'API-203', { params: { id: deptB }, body: { description: 'Edited by an admin' } });
  });

  it('lets whoever heads a unit above a department set its goals, and nobody else’s', async () => {
    const sub = crypto.randomUUID();
    const unitHead = await addPerson('Unit Head A');
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO org_unit (id, kind, name, parent_id, source, created_at, updated_at) VALUES (?1, 'department', 'Department A1', ?2, 'app', ?3, ?3)`).bind(
        sub,
        org.departments.a,
        '2026-01-01T00:00:00.000Z',
      ),
      env.DB.prepare(
        `INSERT INTO org_unit_head (id, org_unit_id, head_person_id, valid_from, valid_to, source, created_at) VALUES (?1, ?2, ?3, '2025-01-01', NULL, 'hr', ?4)`,
      ).bind(crypto.randomUUID(), org.departments.a, unitHead.id, '2026-01-01T00:00:00.000Z'),
    ]);
    const body = (unit: string) => ({ level: 'department', periodKey: PERIOD, title: 'Set by a unit head', orgUnitId: unit });
    await make(unitHead, body(org.departments.a));
    await make(unitHead, body(sub)); // under the unit they head
    await refused(unitHead, 'API-201', 'FORBIDDEN', { body: body(org.departments.b) });
    // a head who has reports in another department (the head of A manages Manager B) may set that department's goals too: managing within it
    await make(org.head, body(org.departments.b));
    const context = await api<WsOkrContext>(unitHead, 'API-217');
    expect(context.departments.map((d) => d.name)).toEqual(['Department A', 'Department A1']);
    expect((await api<WsOkrContext>(org.managerA, 'API-217')).departments.map((d) => d.id)).toEqual([org.departments.a]);
    expect((await api<WsOkrContext>(org.managerB, 'API-217')).departments.map((d) => d.id)).toEqual([org.departments.b]);
  });

  it('tells the screens where the caller sits: their department, and the people above them nearest first', async () => {
    const mine = await api<WsOkrContext>(org.reportA1, 'API-217');
    expect(mine.me).toEqual({ departmentId: org.departments.a, managerIds: [org.managerA.id, org.head.id] });
    expect((await api<WsOkrContext>(org.admin, 'API-217')).me).toEqual({ departmentId: null, managerIds: [] });
  });
});

describe('goals cascade from a manager’s own goal', () => {
  it('accepts a department goal aligned to another department goal, and a goal of any level under any other', async () => {
    const sub = await make(org.managerA, { level: 'department', periodKey: PERIOD, title: 'Billing team', orgUnitId: org.departments.a, parentObjectiveId: deptA });
    expect((await detail(org.reportB1, sub)).ancestors.map((a) => a.id)).toEqual([company, deptA]);
    await reparent(org.managerA, sub, company); // moved up a level
    await reparent(org.managerA, sub, deptA);
    await api(org.managerA, 'API-206', { params: { id: sub }, body: { state: 'cancelled' } });
  });

  it('accepts a report’s goal aligned to their manager’s own individual goal, down a chain of four', async () => {
    // the head hands a goal to Manager A: it is live at once, so it can be a parent
    managerGoal = await make(org.head, { level: 'individual', periodKey: PERIOD, title: 'Raise delivery quality', ownerPersonId: org.managerA.id, parentObjectiveId: deptA });
    reportGoal = await make(org.managerA, { level: 'individual', periodKey: PERIOD, title: 'Cut the build time', ownerPersonId: org.reportA1.id, parentObjectiveId: managerGoal });
    const got = await detail(org.reportA1, reportGoal);
    expect(got.objective).toMatchObject({ state: 'active', parentId: managerGoal, owner: { id: org.reportA1.id }, team: { id: org.departments.a } });
    expect(got.parent).toMatchObject({ id: managerGoal, level: 'individual' });
    expect(got.ancestors.map((a) => [a.id, a.level])).toEqual([
      [company, 'company'],
      [deptA, 'department'],
      [managerGoal, 'individual'],
    ]);
    // the parent and every goal above it say what the caller may do with each, as that goal's own read does: a drawer's hop up holds its footer
    for (const who of [org.reportA1, org.managerA, org.head, org.admin]) {
      const read = await detail(who, reportGoal);
      for (const ref of [...read.ancestors, ...(read.parent === null ? [] : [read.parent])]) {
        const { edit, submit, decide, changeState } = (await detail(who, ref.id)).can;
        expect(ref.can, `${ref.title} for ${who.id}`).toEqual({ edit, submit, decide, changeState });
      }
    }
    expect((await detail(org.reportA1, managerGoal)).children.map((c) => c.id)).toEqual([reportGoal]);
  });

  it('offers "Add aligned goal" on an active goal of any level to anyone who reads it, in any team, and never on a closed one', async () => {
    for (const who of [org.managerA, org.head, org.admin, org.reportA1, org.reportB1]) expect((await detail(who, managerGoal)).can.alignChild, 'cascades from it').toBe(true);
    expect((await detail(org.reportB1, deptA)).can.alignChild).toBe(true);
    const closed = await make(org.admin, { level: 'individual', periodKey: PERIOD, title: 'A finished goal', ownerPersonId: org.reportA2.id });
    await api(org.admin, 'API-206', { params: { id: closed }, body: { state: 'closed' } });
    expect((await detail(org.admin, closed)).can.alignChild).toBe(false);
  });

  it('accepts a goal aligned to another team’s goal, and lists it among that goal’s aligned goals', async () => {
    const productGoal = await make(org.managerB, { level: 'individual', periodKey: PERIOD, title: 'Support the new billing service', ownerPersonId: org.reportB1.id, parentObjectiveId: reportGoal });
    const tech = await detail(org.reportA2, reportGoal);
    expect(tech.children.map((c) => [c.id, c.team?.id])).toEqual([[productGoal, org.departments.b]]);
    const other = await make(org.managerA, { level: 'department', periodKey: PERIOD, title: 'Billing support', orgUnitId: org.departments.a, parentObjectiveId: deptB }); // and the reverse
    expect((await detail(org.reportB1, deptB)).children.map((c) => c.id)).toContain(other);
    expect((await all(org.reportA2, PERIOD)).items.find((i) => i.id === productGoal)?.team).toMatchObject({ name: 'Department B' });
  });
});

describe('what a goal may not be aligned to', () => {
  it('refuses a loop when a goal is aligned to itself or to one of its own aligned goals', async () => {
    await invalidParent(reparent(org.managerA, managerGoal, managerGoal));
    await invalidParent(reparent(org.managerA, managerGoal, reportGoal)); // a child
    await invalidParent(reparent(org.admin, deptA, reportGoal)); // a grandchild of a goal two levels up
    await invalidParent(reparent(org.admin, company, reportGoal)); // the top of the chain, under its own bottom
    expect((await detail(org.managerA, managerGoal)).parent?.id).toBe(deptA); // nothing moved
  });

  it('refuses a new goal aligned to a goal whose chain already loops, and ends', async () => {
    const x = await make(org.admin, { level: 'individual', periodKey: '2027-Q2', title: 'X', ownerPersonId: org.reportA2.id });
    const y = await make(org.admin, { level: 'individual', periodKey: '2027-Q2', title: 'Y', ownerPersonId: org.reportA2.id, parentObjectiveId: x });
    await env.DB.prepare('UPDATE ws_objective SET parent_objective_id = ?1 WHERE id = ?2').bind(y, x).run(); // data no write of ours makes
    await invalidParent(api(org.admin, 'API-201', { body: { level: 'individual', periodKey: '2027-Q2', title: 'Z', ownerPersonId: org.reportA2.id, parentObjectiveId: y } }));
    const loose = await make(org.admin, { level: 'individual', periodKey: '2027-Q2', title: 'Loose', ownerPersonId: org.reportA2.id });
    await invalidParent(reparent(org.admin, loose, x));
  });

  it('refuses a parent from another quarter, an inactive one, one the caller can not read, and one that does not exist', async () => {
    const later = await make(org.admin, { level: 'individual', periodKey: '2027-Q1', title: 'Next quarter', ownerPersonId: org.reportA2.id });
    const body = (parent: string) => ({ level: 'individual', periodKey: PERIOD, title: 'Child', ownerPersonId: org.reportA2.id, parentObjectiveId: parent });
    await invalidParent(api(org.admin, 'API-201', { body: body(later) }));
    const closed = await make(org.admin, { level: 'individual', periodKey: PERIOD, title: 'Closed for now', ownerPersonId: org.reportA2.id });
    await api(org.admin, 'API-206', { params: { id: closed }, body: { state: 'closed' } });
    await invalidParent(api(org.admin, 'API-201', { body: body(closed) }));
    const cancelled = await make(org.admin, { level: 'individual', periodKey: PERIOD, title: 'Dropped', ownerPersonId: org.reportA2.id });
    await api(org.admin, 'API-206', { params: { id: cancelled }, body: { state: 'cancelled' } });
    await invalidParent(api(org.admin, 'API-201', { body: body(cancelled) }));
    const draft = await make(org.reportB1, { level: 'individual', periodKey: PERIOD, title: 'My own draft' }); // waits for approval, private to its owner
    await invalidParent(api(org.reportA1, 'API-201', { body: { level: 'individual', periodKey: PERIOD, title: 'Under a stranger’s draft', parentObjectiveId: draft } }));
    await invalidParent(api(org.admin, 'API-201', { body: body(draft) })); // not submitted yet: not even an admin reads it
    await invalidParent(api(org.admin, 'API-201', { body: body('0f1e2d3c-4b5a-4968-8776-655443322110') }));
    await invalidParent(reparent(org.admin, reportGoal, later));
    await invalidParent(reparent(org.admin, reportGoal, closed));
  });
});

describe('the depth limit of 8', () => {
  const individual = (title: string, parent?: string) => ({ level: 'individual', periodKey: '2027-Q1', title, ownerPersonId: org.reportA2.id, ...(parent === undefined ? {} : { parentObjectiveId: parent }) });
  const chain: string[] = [];

  it('takes a chain of 8 and refuses a 9th level', async () => {
    chain.push(await make(org.admin, { level: 'company', periodKey: '2027-Q1', title: 'Level 1' }));
    for (let level = 2; level <= 8; level += 1) chain.push(await make(org.admin, individual(`Level ${level}`, chain[level - 2])));
    expect(chain).toHaveLength(8);
    expect((await detail(org.admin, chain[7] as string)).ancestors).toHaveLength(7);
    expect((await detail(org.admin, chain[7] as string)).can.alignChild).toBe(false); // no room under the 8th level
    expect((await detail(org.admin, chain[6] as string)).can.alignChild).toBe(true);
    await invalidParent(api(org.admin, 'API-201', { body: individual('Level 9', chain[7]) }));
  });

  it('counts the goals under a goal that is moved: 8 levels is the limit for the whole subtree, not only its top', async () => {
    const top = await make(org.admin, individual('Moved top'));
    const middle = await make(org.admin, individual('Moved middle', top));
    await make(org.admin, individual('Moved bottom', middle)); // a subtree of three levels
    await invalidParent(reparent(org.admin, top, chain[5] as string)); // 6 + 3 = 9
    await reparent(org.admin, top, chain[4] as string); // 5 + 3 = 8
    expect((await detail(org.admin, middle)).ancestors).toHaveLength(6);
    await invalidParent(reparent(org.admin, chain[4] as string, top)); // and a loop is still a loop
  });
});

describe('progress down a chain of four', () => {
  it('rolls up from the goals at the bottom through the manager’s goal, the department and the company', async () => {
    const period = '2027-Q3';
    const p1 = await make(org.admin, { level: 'company', periodKey: period, title: 'Company goal' });
    const p2 = await make(org.admin, { level: 'department', periodKey: period, title: 'Department goal', orgUnitId: org.departments.a, parentObjectiveId: p1 });
    const p3 = await make(org.head, { level: 'individual', periodKey: period, title: 'Manager goal', ownerPersonId: org.managerA.id, parentObjectiveId: p2 });
    const leaf = async (title: string, value: number): Promise<void> => {
      const id = await make(org.managerA, { level: 'individual', periodKey: period, title, ownerPersonId: org.reportA1.id, parentObjectiveId: p3 });
      const kr = await api<WsOkrWritten>(org.managerA, 'API-207', { params: { id }, body: { title: `${title} target`, metric: 'number', startValue: 0, targetValue: 100_000 } });
      await api(org.managerA, 'API-210', { params: { id: kr.id }, body: { value, status: 'on_track' } });
    };
    await leaf('First report goal', 40_000);
    const figures = async () => new Map((await all(org.admin, period)).items.map((i) => [i.title, i.progress]));
    expect([...(await figures()).values()]).toEqual([40, 40, 40, 40]);
    await leaf('Second report goal', 80_000);
    const rolled = await figures();
    expect([rolled.get('Company goal'), rolled.get('Department goal'), rolled.get('Manager goal'), rolled.get('First report goal'), rolled.get('Second report goal')]).toEqual([60, 60, 60, 40, 80]);
    expect((await detail(org.managerA, p3)).objective.progress).toBe(60);
    expect((await detail(org.managerA, p3)).objective.childCount).toBe(2);
  });
});
