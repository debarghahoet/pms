// What a goal's row says the signed-in person may do with it (`can` on every row of a list and of a goal's aligned goals) is what the goal's own read
// says, for every person and every kind of goal: the drawer holds its footer by the row while it reads the goal, so a row that said otherwise would
// draw a footer that changes when the goal arrives. Every person is synthetic.
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsOkrList, WsOkrObjectiveDetail, WsOkrWritten } from '@pms/contracts/api';
import { call, createTestOrg, type TestOrg } from '../core/testkit.ts';
import { okrEndpoints } from './endpoints.ts';

let org: TestOrg;
const PERIOD = '2026-Q4';

type Who = Parameters<TestOrg['ctx']>[0];
type Input = { params?: Record<string, string>; query?: Record<string, string>; body?: unknown };
const api = async <T>(who: Who, id: string, input: Input = {}): Promise<T> => call<T>(okrEndpoints, id, await org.ctx(who), input);
const made = async (who: Who, body: Record<string, unknown>) => (await api<WsOkrWritten>(who, 'API-201', { body: { periodKey: PERIOD, ...body } })).id;
const KEYS = ['edit', 'submit', 'decide', 'changeState'] as const;
const shared = (can: Record<(typeof KEYS)[number], boolean>) => Object.fromEntries(KEYS.map((key) => [key, can[key]]));

beforeAll(async () => {
  org = await createTestOrg();
  const company = await made(org.admin, { level: 'company', title: 'Company goal' });
  const departmentA = await made(org.managerA, { level: 'department', title: 'Department A goal', orgUnitId: org.departments.a, parentObjectiveId: company });
  await made(org.managerB, { level: 'department', title: 'Department B goal', orgUnitId: org.departments.b, parentObjectiveId: company });
  // individual goals in every state a person's goal takes, in both teams and for the manager and the admin themselves
  for (const owner of [org.reportA1, org.reportA2, org.reportB1, org.managerA, org.managerB, org.head, org.admin]) {
    const active = await made(owner, { level: 'individual', title: 'Active goal', weight: 40, parentObjectiveId: departmentA });
    await api(owner, 'API-204', { params: { id: active } }); // submitted: waits for a decision
    const draft = await made(owner, { level: 'individual', title: 'Draft goal', weight: 30 });
    void draft;
    const waiting = await made(owner, { level: 'individual', title: 'Waiting goal', weight: 30, parentObjectiveId: departmentA });
    await api(owner, 'API-204', { params: { id: waiting } });
  }
  // some of them decided (an approved goal is live; a returned one is a draft again), by whoever decides on it
  const forEveryone = (await api<WsOkrList>(org.admin, 'API-200', { query: { view: 'approvals', periodKey: PERIOD } })).items;
  let n = 0;
  for (const item of forEveryone) {
    n += 1;
    if (item.owner.id === org.admin.id) continue;
    if (n % 3 === 0) await api(org.admin, 'API-205', { params: { id: item.id }, body: { decision: 'approve' } });
    else if (n % 3 === 1) await api(org.admin, 'API-205', { params: { id: item.id }, body: { decision: 'return', note: 'Say more about the measure.' } });
  }
});

describe('a list row\'s `can` and the goal\'s own read', () => {
  for (const [name, pick] of [
    ['an admin', () => org.admin],
    ['a department head', () => org.head],
    ['a manager', () => org.managerA],
    ['a manager of the other team', () => org.managerB],
    ['a report', () => org.reportA1],
    ['a report of the other team', () => org.reportB1],
  ] as const) {
    it(`agree for every view and every goal that ${name} can open`, async () => {
      const who = pick();
      let checked = 0;
      for (const view of ['mine', 'drafts', 'team', 'approvals', 'department', 'company', 'all']) {
        const listed = await api<WsOkrList>(who, 'API-200', { query: { view, periodKey: PERIOD } });
        for (const row of listed.items) {
          const read = await api<WsOkrObjectiveDetail>(who, 'API-202', { params: { id: row.id } });
          expect(shared(row.can), `${view}: ${row.title} (${row.level}, ${row.state}, ${row.approvalState})`).toEqual(shared(read.can));
          for (const child of read.children) {
            const childRead = await api<WsOkrObjectiveDetail>(who, 'API-202', { params: { id: child.id } });
            expect(shared(child.can), `aligned to ${row.title}: ${child.title}`).toEqual(shared(childRead.can));
          }
          checked += 1;
        }
      }
      expect(checked).toBeGreaterThan(10);
    });
  }

  it('offers a person who may only read a goal no action (Close alone is its footer)', async () => {
    const listed = await api<WsOkrList>(org.reportB1, 'API-200', { query: { view: 'company', periodKey: PERIOD } });
    expect(listed.items.length).toBeGreaterThan(0);
    for (const row of listed.items) expect(shared(row.can)).toEqual({ edit: false, submit: false, decide: false, changeState: false });
  });
});
