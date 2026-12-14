// A meeting's 50-items-a-kind cap and the next ordinal are decided by the write that adds the item, in its own
// transaction: items added at the same moment each get their own place, and the one past the cap is refused with the
// answer the endpoint always gave. Every person is synthetic.
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsMeetingItem, WsMeetingSummary } from '@pms/contracts/api';
import { call, createTestOrg, rows, type TestOrg, type TestPerson, TODAY, withRivalBeforeWrite } from '../core/testkit.ts';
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
    // the meeting is cancelled after the add has read it and before it writes
    const ctx = withRivalBeforeWrite(await org.ctx(org.managerA), () => go('API-245', org.managerA, { params: { id }, body: { scope: 'this' } }));
    await expect(call(meetingsEndpoints, 'API-247', ctx, { params: { id }, body: { kind: 'talking_point', text: 'Late point' } })).rejects.toMatchObject({
      code: 'CONFLICT_STATE',
      reason: 'meeting_not_scheduled',
    });
    expect(await rows(`SELECT id FROM ws_meeting_item WHERE meeting_id = ?1`, id)).toEqual([]);
  });
});

describe('items carried to a meeting while one is added to it', () => {
  it('never take it past the 50', async () => {
    // a series with two meetings still to come: move the first (this one alone), which makes the next now
    const first = (await go<WsMeetingSummary>('API-242', org.managerA, { body: { participantId: org.reportA1.id, scheduledOn: TODAY, cadence: 'weekly' } })).id;
    await go('API-244', org.managerA, { params: { id: first }, body: { scheduledOn: '2026-12-11', startTime: '10:00', scope: 'this' } });
    const series = (await rows<{ series_id: string }>(`SELECT series_id FROM ws_meeting WHERE id = ?1`, first))[0]!.series_id;
    const next = (await rows<{ id: string }>(`SELECT id FROM ws_meeting WHERE series_id = ?1 AND id <> ?2`, series, first))[0]!.id;
    for (const text of ['Carry one', 'Carry two']) await go('API-247', org.managerA, { params: { id: first }, body: { kind: 'talking_point', text } });
    for (let n = 1; n <= 48; n++) await addPoint(next, n);
    // room for two when the first is completed; one more lands in the next meeting before the carry writes
    const ctx = withRivalBeforeWrite(await org.ctx(org.managerA), () => addPoint(next, 49));
    await call(meetingsEndpoints, 'API-246', ctx, { params: { id: first } });
    expect(await rows(`SELECT id FROM ws_meeting_item WHERE meeting_id = ?1 AND kind = 'talking_point'`, next)).toHaveLength(50);
  });
});
