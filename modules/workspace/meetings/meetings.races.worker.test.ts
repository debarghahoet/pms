// A meeting's 50-items-a-kind cap and the next ordinal are decided by the write that adds the item, in its own
// transaction: items added at the same moment each get their own place, and the one past the cap is refused with the
// answer the endpoint always gave. Every person is synthetic.
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsMeetingItem, WsMeetingSummary } from '@pms/contracts/api';
import { call, createTestOrg, rows, type TestOrg, type TestPerson, TODAY } from '../core/testkit.ts';
import { meetingsEndpoints } from './endpoints.ts';

let org: TestOrg;

const go = <T>(id: string, who: TestPerson, input: { params?: Record<string, string>; body?: unknown } = {}): Promise<T> =>
  org.ctx(who).then((ctx) => call<T>(meetingsEndpoints, id, ctx, input));
const meeting = async () => (await go<WsMeetingSummary>('API-242', org.managerA, { body: { participantId: org.reportA1.id, scheduledOn: TODAY } })).id;
const addPoint = (id: string, n: number) => go<WsMeetingItem>('API-247', org.managerA, { params: { id }, body: { kind: 'talking_point', text: `Point ${n}` } });

beforeAll(async () => {
  org = await createTestOrg();
});

describe('items added to a meeting at the same moment', () => {
  it('each take their own place in the order', async () => {
    const id = await meeting();
    const added = await Promise.all([addPoint(id, 1), addPoint(id, 2), addPoint(id, 3)]);
    expect(added.map((item) => item.ordinal).sort()).toEqual([0, 1, 2]);
    const stored = await rows<{ ordinal: number }>(`SELECT ordinal FROM ws_meeting_item WHERE meeting_id = ?1 ORDER BY ordinal`, id);
    expect(stored.map((r) => r.ordinal)).toEqual([0, 1, 2]);
  });

  it('let only one into the last free place of the 50', async () => {
    const id = await meeting();
    for (let n = 1; n <= 49; n++) await addPoint(id, n);
    const outcomes = await Promise.allSettled([addPoint(id, 50), addPoint(id, 51), addPoint(id, 52)]);
    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    for (const lost of outcomes.filter((o): o is PromiseRejectedResult => o.status === 'rejected')) expect(lost.reason).toMatchObject({ code: 'CONFLICT_STATE' });
    expect(await rows(`SELECT id FROM ws_meeting_item WHERE meeting_id = ?1 AND kind = 'talking_point'`, id)).toHaveLength(50);
    // the refused two left no event: one for each of the 50 that landed
    const landed = await rows<{ id: string }>(`SELECT id FROM ws_meeting_item WHERE meeting_id = ?1`, id);
    const events = await rows<{ resource_ids_json: string }>(`SELECT resource_ids_json FROM audit_event WHERE resource_type = 'ws_meeting_item'`);
    const ids = new Set(landed.map((r) => r.id));
    expect(events.filter((e) => (JSON.parse(e.resource_ids_json) as string[]).some((x) => ids.has(x)))).toHaveLength(50);
  });

  it('are refused by a meeting cancelled at that moment, as before', async () => {
    const id = await meeting();
    const [cancelled, added] = await Promise.allSettled([go('API-245', org.managerA, { params: { id }, body: { scope: 'this' } }), addPoint(id, 1)]);
    expect(cancelled.status).toBe('fulfilled');
    expect(added).toMatchObject({ status: 'rejected', reason: { code: 'CONFLICT_STATE', reason: 'meeting_not_scheduled' } });
    expect(await rows(`SELECT id FROM ws_meeting_item WHERE meeting_id = ?1`, id)).toEqual([]);
  });
});
