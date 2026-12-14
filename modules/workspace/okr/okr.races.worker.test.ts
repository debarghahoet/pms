// Goals' rule checks under two saves at the same moment: the 100% weight cap and the 20-key-result cap are tested by the
// write itself, in its own transaction, so two requests that each pass a read before either writes cannot both land.
// Each case fires the conflicting requests together (every one reads before any writes) and asserts the data stays
// within the cap, the loser is refused with the answer the endpoint always gave, and no history is left for the loser.
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsOkrWritten } from '@pms/contracts/api';
import { call, createTestOrg, rows, type TestOrg } from '../core/testkit.ts';
import { okrEndpoints } from './endpoints.ts';

let org: TestOrg;
const PERIOD = '2026-Q4';

beforeAll(async () => {
  org = await createTestOrg();
});

type Who = Parameters<TestOrg['ctx']>[0];
const api = async <T>(who: Who, id: string, input: { params?: Record<string, string>; body?: unknown } = {}): Promise<T> => call<T>(okrEndpoints, id, await org.ctx(who), input);
const weightOf = async (owner: string): Promise<number> =>
  Number((await rows<{ n: number }>(`SELECT COALESCE(SUM(weight), 0) AS n FROM ws_objective WHERE owner_person_id = ?1 AND period_key = ?2 AND level = 'individual' AND state <> 'cancelled'`, owner, PERIOD))[0]?.n);

describe('the 100% weight cap', () => {
  it('lets only one of two new goals through when both would pass alone', async () => {
    const owner = org.reportA2;
    const goal = (title: string, weight: number) => api<WsOkrWritten>(owner, 'API-201', { body: { level: 'individual', periodKey: PERIOD, title, weight } });
    await goal('First', 60);
    const outcomes = await Promise.allSettled([goal('Second', 30), goal('Third', 30)]);
    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    const lost = outcomes.find((o): o is PromiseRejectedResult => o.status === 'rejected');
    expect(lost?.reason).toMatchObject({ code: 'VALIDATION_FAILED', details: { fields: ['weight'] } });
    expect(await weightOf(owner.id)).toBe(90);
    // the loser left nothing behind: two goals and two history lines, not three
    expect(await rows(`SELECT id FROM ws_objective WHERE owner_person_id = ?1`, owner.id)).toHaveLength(2);
    expect(await rows(`SELECT id FROM ws_activity WHERE entity_kind = 'objective' AND actor_person_id = ?1`, owner.id)).toHaveLength(2);
  });

  it('lets only one of two weight edits through when both would pass alone', async () => {
    const owner = org.reportB1;
    const make = async (title: string, weight: number) => (await api<WsOkrWritten>(owner, 'API-201', { body: { level: 'individual', periodKey: PERIOD, title, weight } })).id;
    await make('Anchor', 50);
    const b = await make('B', 20);
    const c = await make('C', 20);
    const edit = (id: string) => api<WsOkrWritten>(owner, 'API-203', { params: { id }, body: { weight: 30 } });
    const outcomes = await Promise.allSettled([edit(b), edit(c)]);
    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    const lost = outcomes.find((o): o is PromiseRejectedResult => o.status === 'rejected');
    expect(lost?.reason).toMatchObject({ code: 'VALIDATION_FAILED', details: { fields: ['weight'] } });
    expect(await weightOf(owner.id)).toBe(100);
  });
});

describe('the 20 key results a goal holds', () => {
  it('lets only one of three new key results into the last free place', async () => {
    const goal = (await api<WsOkrWritten>(org.admin, 'API-201', { body: { level: 'company', periodKey: PERIOD, title: 'Company goal' } })).id;
    const add = (n: number) => api<WsOkrWritten>(org.admin, 'API-207', { params: { id: goal }, body: { title: `Key result ${n}`, metric: 'number', targetValue: 10_000 } });
    for (let n = 1; n <= 19; n++) await add(n);
    const outcomes = await Promise.allSettled([add(20), add(21), add(22)]);
    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    for (const lost of outcomes.filter((o): o is PromiseRejectedResult => o.status === 'rejected')) expect(lost.reason).toMatchObject({ code: 'CONFLICT_STATE' });
    expect(await rows(`SELECT id FROM ws_key_result WHERE objective_id = ?1 AND state = 'active'`, goal)).toHaveLength(20);
    // one history line and one event for each of the 20 that landed, none for the refused
    expect(await rows(`SELECT id FROM ws_activity WHERE entity_id = ?1 AND action = 'key_result_added'`, goal)).toHaveLength(20);
    // and the ordinals stay one each
    const ordinals = await rows<{ ordinal: number }>(`SELECT ordinal FROM ws_key_result WHERE objective_id = ?1 ORDER BY ordinal`, goal);
    expect(new Set(ordinals.map((r) => r.ordinal)).size).toBe(20);
  });
});
