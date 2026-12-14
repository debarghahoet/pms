// A feedback write that matches nothing leaves no history behind. Each case lets a rival request change the request's state
// after the victim has read it and before it writes (withRivalBeforeWrite), so the victim's UPDATE, which repeats the state
// it expects, matches no row. The answer is the one the endpoint always gave; the audit event and the change-log line are
// not made. Every person is synthetic.
import { beforeAll, describe, expect, it } from 'vitest';
import { addPerson, call, createTestOrg, rows, type TestOrg, type TestPerson, withRivalBeforeWrite } from '../core/testkit.ts';
import { feedbackEndpoints as table } from './endpoints.ts';

let org: TestOrg;
let peers: TestPerson[];

beforeAll(async () => {
  org = await createTestOrg();
  peers = [];
  for (const label of ['Peer P1', 'Peer P2']) peers.push(await addPerson(label, { managerId: org.managerA.id, departmentId: org.departments.a }));
});

const run = async <T>(who: TestPerson, id: string, input: { params?: Record<string, string>; body?: unknown } = {}): Promise<T> => call<T>(table, id, await org.ctx(who), input);
const rival = (who: TestPerson, id: string, requestId: string, body?: unknown) => () => run(who, id, { params: { id: requestId }, ...(body === undefined ? {} : { body }) });
const victim = async (who: TestPerson, rivalRun: () => Promise<unknown>) => withRivalBeforeWrite(await org.ctx(who), rivalRun);
const answers = { answers: [...['delivers', 'collaborates', 'communicates', 'owns'].map((questionId) => ({ questionId, rating: 3, text: null })), { questionId: 'keep_doing', rating: null, text: 'Keep going' }] };
const start = async (): Promise<string> =>
  (
    await run<{ id: string }>(org.managerA, 'API-261', {
      body: { subjectId: org.reportA1.id, reviewers: peers.map((p) => ({ personId: p.id, relationship: 'peer' })), dueOn: '2026-12-31', anonymity: 'named' },
    })
  ).id;
const eventsOf = async (id: string, action: string): Promise<number> =>
  (await rows<{ resource_ids_json: string }>(`SELECT resource_ids_json FROM audit_event WHERE action = ?1`, action)).filter((e) => e.resource_ids_json.includes(id)).length;
const linesOf = async (id: string, action: string): Promise<number> => (await rows(`SELECT id FROM ws_activity WHERE entity_id = ?1 AND action = ?2`, id, action)).length;

describe('closing a request that was just closed', () => {
  it('answers as before and makes no second line and no second event', async () => {
    const id = await start();
    const ctx = await victim(org.managerA, rival(org.admin, 'API-266', id));
    await expect(call(table, 'API-266', ctx, { params: { id } })).resolves.toEqual({ id, state: 'closed' });
    expect(await linesOf(id, 'closed')).toBe(1);
    expect(await eventsOf(id, 'feedback.write')).toBe(2); // the request's creation, and the one close
  });
});

describe('releasing a request that was just released', () => {
  it('answers as before and makes no second line and no second event', async () => {
    const id = await start();
    await run(peers[0]!, 'API-264', { params: { id }, body: answers });
    const ctx = await victim(org.managerA, rival(org.admin, 'API-267', id));
    await expect(call(table, 'API-267', ctx, { params: { id } })).resolves.toEqual({ id, state: 'released' });
    expect(await linesOf(id, 'released')).toBe(1);
    expect(await eventsOf(id, 'feedback.release')).toBe(1);
  });
});

describe('answering or declining a request that was just closed', () => {
  it('leaves no event for an answer that was not stored', async () => {
    const id = await start();
    const ctx = await victim(peers[0]!, rival(org.managerA, 'API-266', id));
    await expect(call(table, 'API-264', ctx, { params: { id }, body: answers })).resolves.toEqual({ id, state: 'submitted' });
    expect(await rows(`SELECT state FROM ws_feedback_reviewer WHERE request_id = ?1 AND reviewer_person_id = ?2`, id, peers[0]!.id)).toEqual([{ state: 'pending' }]);
    const reviewer = (await rows<{ id: string }>(`SELECT id FROM ws_feedback_reviewer WHERE request_id = ?1 AND reviewer_person_id = ?2`, id, peers[0]!.id))[0]!.id;
    expect(await eventsOf(reviewer, 'feedback.write')).toBe(0);
  });

  it('leaves no event for a decline that was not stored', async () => {
    const id = await start();
    const ctx = await victim(peers[1]!, rival(org.managerA, 'API-266', id));
    await expect(call(table, 'API-265', ctx, { params: { id }, body: { reason: 'Not enough contact' } })).resolves.toEqual({ id, state: 'declined' });
    const reviewer = (await rows<{ id: string }>(`SELECT id FROM ws_feedback_reviewer WHERE request_id = ?1 AND reviewer_person_id = ?2`, id, peers[1]!.id))[0]!.id;
    expect(await rows(`SELECT state FROM ws_feedback_reviewer WHERE id = ?1`, reviewer)).toEqual([{ state: 'pending' }]);
    expect(await eventsOf(reviewer, 'feedback.write')).toBe(0);
  });
});

describe('a write that does change something', () => {
  it('still makes its line and its event', async () => {
    const id = await start();
    await run(org.managerA, 'API-266', { params: { id } });
    expect(await linesOf(id, 'closed')).toBe(1);
    expect(await eventsOf(id, 'feedback.write')).toBe(2);
  });
});
