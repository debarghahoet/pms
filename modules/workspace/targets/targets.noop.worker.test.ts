// A target edit or archive that matches nothing leaves no history behind: a rival request archives the target after the
// victim has read it and before it writes, so the victim's UPDATE, which repeats the state it expects, matches no row. The
// answer is the one the endpoint always gave; the audit event and the change-log line are not made. Synthetic people.
import { beforeAll, describe, expect, it } from 'vitest';
import { call, createTestOrg, rows, type TestOrg, type TestPerson, withRivalBeforeWrite } from '../core/testkit.ts';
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
const run = async <T>(who: TestPerson, id: string, input: { params?: Record<string, string>; body?: unknown }): Promise<T> => call<T>(targetsEndpoints, id, await org.ctx(who), input);
const made = async (metricName: string): Promise<string> => (await run<{ ids: string[] }>(org.managerA, 'API-224', { body: { ...BASE, metricName, subjectPersonIds: [org.reportA1.id] } })).ids[0]!;
const linesOf = async (id: string, action: string): Promise<number> => (await rows(`SELECT id FROM ws_activity WHERE entity_id = ?1 AND action = ?2`, id, action)).length;
const eventsOf = async (id: string): Promise<number> => (await rows<{ resource_ids_json: string }>(`SELECT resource_ids_json FROM audit_event WHERE action = 'target.write'`)).filter((e) => e.resource_ids_json.includes(id)).length;

describe('a target archived at the same moment as another request archives it', () => {
  it('answers as before and makes one line and one event', async () => {
    const id = await made('Archive me');
    const ctx = withRivalBeforeWrite(await org.ctx(org.managerA), () => run(org.admin, 'API-226', { params: { id } }));
    await expect(call(targetsEndpoints, 'API-226', ctx, { params: { id } })).resolves.toEqual({ id });
    expect(await linesOf(id, 'archived')).toBe(1);
    expect(await eventsOf(id)).toBe(2); // the target's creation, and the one archive
  });
});

describe('a target edited at the same moment as another request archives it', () => {
  it('answers as before and records no edit of an archived target', async () => {
    const id = await made('Edit me');
    const ctx = withRivalBeforeWrite(await org.ctx(org.managerA), () => run(org.admin, 'API-226', { params: { id } }));
    await expect(call(targetsEndpoints, 'API-225', ctx, { params: { id }, body: { ...BASE, metricName: 'Edit me', targetValue: 2_000_000 } })).resolves.toEqual({ id });
    expect(await rows(`SELECT target_value, state FROM ws_target WHERE id = ?1`, id)).toEqual([{ target_value: 1_000_000, state: 'archived' }]);
    expect(await linesOf(id, 'updated')).toBe(0);
    expect(await eventsOf(id)).toBe(2); // the creation and the archive, no edit
  });
});
