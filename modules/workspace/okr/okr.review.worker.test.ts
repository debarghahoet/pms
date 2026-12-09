// Goals, reviewed as an attacker: the holes an independent review found, each pinned by a test on its own database
// (migrations only, no seed). A manager or admin withdrawing a report's submitted goal instead of deciding on it; an
// admin approving their own goal while someone else could; an approval note leaking to every reader; a quarter in a
// year far from today (once a database error); and what an admin sees while viewing as a goal's owner. Every person is
// synthetic.
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsOkrList, WsOkrObjectiveDetail, WsOkrWritten } from '@pms/contracts/api';
import { addLine, addPerson, call, createTestOrg, ctxFor, NOW, type TestOrg, type TestPerson } from '../core/testkit.ts';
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
const approvals = async (who: Who) => (await api<WsOkrList>(who, 'API-200', { query: { view: 'approvals', periodKey: PERIOD } })).items.map((i) => i.id);

/** An individual goal drafted by `owner` and submitted for approval. */
async function submitted(owner: Who, title: string): Promise<string> {
  const made = await api<WsOkrWritten>(owner, 'API-201', { body: { level: 'individual', periodKey: PERIOD, title } });
  await api(owner, 'API-204', { params: { id: made.id } });
  return made.id;
}

describe('a submitted goal is decided, never withdrawn by an approver', () => {
  it('refuses the manager chain and an admin a withdrawal, and offers them none; the owner may still withdraw', async () => {
    const id = await submitted(org.reportA1, 'Automate the weekly report');
    for (const approver of [org.managerA, org.head, org.admin]) {
      expect((await detail(approver, id)).can, 'an approver is offered approve and return, not withdraw').toMatchObject({ decide: true, changeState: false });
      await refused(approver, 'API-206', 'FORBIDDEN', { params: { id }, body: { state: 'cancelled' } });
    }
    expect((await detail(org.managerA, id)).objective.approvalState).toBe('submitted'); // still waiting, still seen by the approver
    expect((await detail(org.reportA1, id)).can.changeState).toBe(true);
    await api(org.reportA1, 'API-206', { params: { id }, body: { state: 'cancelled' } });
    await refused(org.managerA, 'API-202', 'NOT_FOUND', { params: { id } }); // a withdrawn draft is its owner's again
  });
});

describe('an approval note', () => {
  it('is only kept when the goal is returned: an approved goal carries none to its readers', async () => {
    const id = await submitted(org.reportA2, 'Pair with a new joiner every week');
    await api(org.managerA, 'API-205', { params: { id }, body: { decision: 'approve', note: 'Between us: this was a hard call.' } });
    const seen = await detail(org.reportB1, id); // a stranger, now that the goal is live
    expect(seen.objective.decisionNote).toBeNull();
    const listed = await api<WsOkrList>(org.reportB1, 'API-200', { query: { view: 'all', periodKey: PERIOD } });
    expect(listed.items.find((i) => i.id === id)?.decisionNote).toBeNull();
  });
});

describe('a quarter far from today', () => {
  it('is refused as input, in a write and in a read, instead of failing on the way to the database', async () => {
    for (const periodKey of ['0999-Q1', '0050-Q1', '2100-Q1']) {
      await refused(org.reportB1, 'API-201', 'VALIDATION_FAILED', { body: { level: 'individual', periodKey, title: 'An odd quarter', weight: 100 } });
      await refused(org.reportB1, 'API-200', 'VALIDATION_FAILED', { query: { view: 'mine', periodKey } });
    }
    const first = await api<WsOkrWritten>(org.reportB1, 'API-201', { body: { level: 'individual', periodKey: '2000-Q1', title: 'The first quarter allowed', weight: 100 } });
    expect((await detail(org.reportB1, first.id)).objective).toMatchObject({ periodKey: '2000-Q1', periodFrom: '2000-01-01', periodTo: '2000-03-31' });
    const before = await api<WsOkrList>(org.reportB1, 'API-200', { query: { view: 'mine', periodKey: '2000-Q1' } });
    expect(before.previous).toEqual({ total: 0, averageProgress: 0 }); // the quarter before is read, not a nonsense key
  });
});

describe('the only admin, whose manager has left', () => {
  it('still has their goal decided, by themself, as nobody else is here to', async () => {
    const gone = await addPerson('Former Lead A', { status: 'exited' });
    await addLine(org.admin.id, gone.id);
    const own = await submitted(org.admin, 'Set up the review calendar');
    expect((await detail(org.admin, own)).can.decide).toBe(true);
    expect(await approvals(org.admin)).toContain(own);
    await api(org.admin, 'API-205', { params: { id: own }, body: { decision: 'approve' } });
  });
});

describe('an admin’s own goal', () => {
  let second: TestPerson;
  let bossed: TestPerson;

  beforeAll(async () => {
    second = await addPerson('HR Admin B', { admin: true });
    bossed = await addPerson('HR Admin C', { admin: true, managerId: org.head.id });
  });

  it('is decided by someone else when anyone else can: another admin, or their own manager', async () => {
    const own = await submitted(org.admin, 'Run the first review cycle');
    expect((await detail(org.admin, own)).can.decide).toBe(false);
    expect(await approvals(org.admin)).not.toContain(own);
    await refused(org.admin, 'API-205', 'FORBIDDEN', { params: { id: own }, body: { decision: 'approve' } });
    expect(await approvals(second)).toContain(own);
    await api(second, 'API-205', { params: { id: own }, body: { decision: 'approve' } });
    expect((await detail(org.admin, own)).objective.state).toBe('active');

    const theirs = await submitted(bossed, 'Write the leave policy');
    await refused(bossed, 'API-205', 'FORBIDDEN', { params: { id: theirs }, body: { decision: 'approve' } });
    expect((await detail(org.head, theirs)).can.decide).toBe(true); // their manager decides
    await api(org.head, 'API-205', { params: { id: theirs }, body: { decision: 'return', note: 'Add a date.' } });
  });
});

describe('viewing as a goal’s owner', () => {
  it('shows exactly what the owner sees, and the server holds nothing back that the owner may read (a lead decision, see the report)', async () => {
    const draft = await api<WsOkrWritten>(org.managerB, 'API-201', { body: { level: 'individual', periodKey: PERIOD, title: 'A draft not yet submitted' } });
    const base = await ctxFor(org.managerB);
    const viewing = { ...base, viewAs: { adminPersonId: org.admin.id, adminPersonRef: 'ref-admin', adminDisplayName: 'HR Admin A', startedAt: NOW, expiresAt: NOW } };
    // Goals hold no private one-on-one notes and no 360 answers; a draft is the owner's, so the admin looking in sees it
    // as the owner does. The admin on their own does not.
    const seen = await call<WsOkrList>(okrEndpoints, 'API-200', viewing, { query: { view: 'drafts', periodKey: PERIOD } });
    expect(seen.items.map((i) => i.id)).toEqual([draft.id]);
    await refused(org.admin, 'API-202', 'NOT_FOUND', { params: { id: draft.id } });
    // what the viewed person may not read stays hidden while viewing as them
    const other = await api<WsOkrWritten>(org.reportB1, 'API-201', { body: { level: 'individual', periodKey: PERIOD, title: 'Someone else’s draft' } });
    await expect(call(okrEndpoints, 'API-202', viewing, { params: { id: other.id } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
