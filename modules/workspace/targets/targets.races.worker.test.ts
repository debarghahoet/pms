// A target's rules under requests at the same moment: no two active targets of one person share a metric and period, an
// entry never lands outside its target's period or on an archived target. Each rule is tested by the write itself, in its
// own transaction; the refusals keep the answers the endpoints always gave. Every person is synthetic.
import type { WsTargetEntrySaved } from '@pms/contracts/api';
import { beforeAll, describe, expect, it } from 'vitest';
import { call, createTestOrg, rows, type TestOrg, withRivalBeforeWrite } from '../core/testkit.ts';
import { targetsEndpoints } from './endpoints.ts';

let org: TestOrg;
beforeAll(async () => {
  org = await createTestOrg();
});

const BASE = {
  metricName: 'Leads generated',
  unit: 'number',
  direction: 'higher',
  aggregation: 'sum',
  cadence: 'daily',
  periodLabel: 'December 2026',
  periodFrom: '2026-12-01',
  periodTo: '2026-12-31',
  targetValue: 1_000_000,
} as const;

type Who = Parameters<TestOrg['ctx']>[0];
const api = async <T>(who: Who, id: string, input: { params?: Record<string, string>; body?: unknown }): Promise<T> => call<T>(targetsEndpoints, id, await org.ctx(who), input);
const create = (who: Who, subjects: readonly string[], more: Record<string, unknown> = {}) => api<{ ids: string[] }>(who, 'API-224', { body: { ...BASE, subjectPersonIds: subjects, ...more } });

describe('two targets set at the same moment', () => {
  it('leave one active target for a person and metric and period', async () => {
    const outcomes = await Promise.allSettled([create(org.managerA, [org.reportA1.id]), create(org.managerA, [org.reportA1.id], { metricName: 'LEADS GENERATED' })]);
    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    const lost = outcomes.find((o): o is PromiseRejectedResult => o.status === 'rejected');
    expect(lost?.reason).toMatchObject({ code: 'VALIDATION_FAILED', details: { fields: ['subjectPersonIds'] } });
    expect(await rows(`SELECT id FROM ws_target WHERE subject_person_id = ?1 AND state = 'active'`, org.reportA1.id)).toHaveLength(1);
    // the loser left no history line and no event
    expect(await rows(`SELECT id FROM ws_activity WHERE entity_kind = 'target'`)).toHaveLength(1);
    expect(await rows(`SELECT event_id FROM audit_event WHERE action = 'target.write'`)).toHaveLength(1);
  });

  it('leave one active target for each person of a bulk set', async () => {
    const outcomes = await Promise.allSettled([
      create(org.managerA, [org.reportA1.id, org.reportA2.id], { metricName: 'Calls' }),
      create(org.managerA, [org.reportA2.id], { metricName: 'calls' }),
    ]);
    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    const active = await rows<{ subject_person_id: string }>(`SELECT subject_person_id FROM ws_target WHERE lower(metric_name) = 'calls' AND state = 'active'`);
    expect(new Set(active.map((r) => r.subject_person_id)).size).toBe(active.length);
  });
});

describe('an edit and a second target at the same moment', () => {
  it('cannot make two active targets alike', async () => {
    const [first] = (await create(org.managerB, [org.reportB1.id], { metricName: 'Demos' })).ids as [string];
    const [second] = (await create(org.managerB, [org.reportB1.id], { metricName: 'Trials' })).ids as [string];
    // both are renamed to the same name at the same moment: each is free of a twin when it checks
    const rename = (id: string) => api(org.managerB, 'API-225', { params: { id }, body: { ...BASE, metricName: 'Signups' } });
    const outcomes = await Promise.allSettled([rename(first), rename(second)]);
    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.find((o): o is PromiseRejectedResult => o.status === 'rejected')?.reason).toMatchObject({ code: 'VALIDATION_FAILED', details: { fields: ['metricName'] } });
    expect(await rows(`SELECT id FROM ws_target WHERE subject_person_id = ?1 AND lower(metric_name) = 'signups'`, org.reportB1.id)).toHaveLength(1);
  });
});

describe('an entry and a change of the target at the same moment', () => {
  it('never leaves an entry outside the period', async () => {
    const [id] = (await create(org.managerA, [org.reportA1.id], { metricName: 'Visits' })).ids as [string];
    const enter = () => api<WsTargetEntrySaved>(org.reportA1, 'API-227', { params: { id }, body: { entryOn: '2026-12-08', value: 5, note: '' } });
    // the entry lands after the change has checked the period and before it writes
    const shrink = withRivalBeforeWrite(await org.ctx(org.managerA), enter);
    await expect(
      call(targetsEndpoints, 'API-225', shrink, { params: { id }, body: { ...BASE, metricName: 'Visits', periodFrom: '2026-12-01', periodTo: '2026-12-04' } }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED', details: { fields: ['periodFrom', 'periodTo'] } });
    expect(await rows(`SELECT period_to FROM ws_target WHERE id = ?1`, id)).toEqual([{ period_to: '2026-12-31' }]);
    expect(await rows(`SELECT entry_on FROM ws_target_entry WHERE target_id = ?1`, id)).toEqual([{ entry_on: '2026-12-08' }]);
  });

  it('never adds an entry to a target archived at that moment', async () => {
    const [id] = (await create(org.managerA, [org.reportA1.id], { metricName: 'Tours' })).ids as [string];
    // the target is archived after the entry has read it and before it writes
    const ctx = withRivalBeforeWrite(await org.ctx(org.reportA1), () => api(org.managerA, 'API-226', { params: { id } }));
    await expect(call(targetsEndpoints, 'API-227', ctx, { params: { id }, body: { entryOn: '2026-12-02', value: 1, note: '' } })).rejects.toMatchObject({ code: 'CONFLICT_STATE', reason: 'target_archived' });
    expect(await rows(`SELECT id FROM ws_target_entry WHERE target_id = ?1`, id)).toEqual([]);
  });
});
