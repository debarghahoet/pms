// A goal write that matches nothing leaves no history behind. Each case lets a rival request change the goal after the
// victim has read it and before it writes (withRivalBeforeWrite), so the victim's UPDATE, which repeats the state it
// expects, matches no row. The answer is the one the endpoint always gave; the audit event and the change-log line are not
// made. Every person is synthetic.
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsOkrWritten } from '@pms/contracts/api';
import { call, createTestOrg, rows, type TestOrg, type TestPerson, withRivalBeforeWrite } from '../core/testkit.ts';
import { okrEndpoints } from './endpoints.ts';

let org: TestOrg;
beforeAll(async () => {
  org = await createTestOrg();
});

const run = async <T>(who: TestPerson, id: string, input: { params?: Record<string, string>; body?: unknown } = {}): Promise<T> => call<T>(okrEndpoints, id, await org.ctx(who), input);
const victim = async (who: TestPerson, rival: () => Promise<unknown>) => withRivalBeforeWrite(await org.ctx(who), rival);
const draft = async (): Promise<string> => (await run<WsOkrWritten>(org.reportA1, 'API-201', { body: { level: 'individual', periodKey: '2026-Q4', title: 'A goal' } })).id;
const submitted = async (): Promise<string> => {
  const id = await draft();
  await run(org.reportA1, 'API-204', { params: { id } });
  return id;
};
const linesOf = async (id: string, action: string): Promise<number> => (await rows(`SELECT id FROM ws_activity WHERE entity_id = ?1 AND action = ?2`, id, action)).length;
const eventsOf = async (id: string, field: string): Promise<number> =>
  (await rows<{ resource_ids_json: string; details_json: string }>(`SELECT resource_ids_json, details_json FROM audit_event WHERE action IN ('objective.write', 'key_result.write')`)).filter(
    (e) => e.resource_ids_json.includes(id) && e.details_json.includes(`"${field}"`),
  ).length;

describe('submitting a goal that was just submitted', () => {
  it('answers as before and makes one line and one event', async () => {
    const id = await draft();
    const ctx = await victim(org.reportA1, () => run(org.reportA1, 'API-204', { params: { id } }));
    await expect(call(okrEndpoints, 'API-204', ctx, { params: { id } })).resolves.toEqual({ id });
    expect(await linesOf(id, 'submitted')).toBe(1);
    expect(await eventsOf(id, 'approval_state')).toBe(1);
  });
});

describe('deciding on a goal that was just decided', () => {
  it('answers as before, keeps the first decision, and records only that one', async () => {
    const id = await submitted();
    const ctx = await victim(org.managerA, () => run(org.admin, 'API-205', { params: { id }, body: { decision: 'approve' } }));
    await expect(call(okrEndpoints, 'API-205', ctx, { params: { id }, body: { decision: 'return', note: 'Please add a key result' } })).resolves.toEqual({ id });
    expect(await rows(`SELECT state, approval_state, decision_note FROM ws_objective WHERE id = ?1`, id)).toEqual([{ state: 'active', approval_state: 'approved', decision_note: null }]);
    expect(await linesOf(id, 'approved')).toBe(1);
    expect(await linesOf(id, 'returned')).toBe(0);
    expect(await eventsOf(id, 'decision_note')).toBe(0);
  });
});

describe('changing the state of a goal that was just changed', () => {
  it('answers as before and makes one line and one event', async () => {
    const id = await draft();
    const ctx = await victim(org.reportA1, () => run(org.reportA1, 'API-206', { params: { id }, body: { state: 'cancelled' } }));
    await expect(call(okrEndpoints, 'API-206', ctx, { params: { id }, body: { state: 'cancelled' } })).resolves.toEqual({ id });
    expect(await linesOf(id, 'cancelled')).toBe(1);
    expect(await eventsOf(id, 'state')).toBe(1);
  });
});

describe('deleting a comment that was just deleted', () => {
  it('answers as before and makes one event, and keeps the first deletion time', async () => {
    const id = await draft();
    await run(org.reportA1, 'API-213', { params: { id }, body: { body: 'A thought' } });
    const comment = (await rows<{ id: string }>(`SELECT id FROM ws_comment WHERE entity_id = ?1`, id))[0]!.id;
    const ctx = await victim(org.reportA1, () => run(org.reportA1, 'API-214', { params: { id: comment } }));
    await expect(call(okrEndpoints, 'API-214', ctx, { params: { id: comment } })).resolves.toEqual({ id: comment });
    expect(await eventsOf(comment, 'deleted_at')).toBe(1);
  });
});

describe('removing a key result that was just removed', () => {
  it('answers as before and makes one line and one event', async () => {
    const goal = await draft();
    await run(org.reportA1, 'API-207', { params: { id: goal }, body: { title: 'A key result', metric: 'number', targetValue: 10_000 } });
    const kr = (await rows<{ id: string }>(`SELECT id FROM ws_key_result WHERE objective_id = ?1`, goal))[0]!.id;
    const ctx = await victim(org.reportA1, () => run(org.reportA1, 'API-209', { params: { id: kr } }));
    await expect(call(okrEndpoints, 'API-209', ctx, { params: { id: kr } })).resolves.toEqual({ id: kr });
    expect(await linesOf(goal, 'key_result_removed')).toBe(1);
    expect(await eventsOf(kr, 'state')).toBe(1);
  });
});
