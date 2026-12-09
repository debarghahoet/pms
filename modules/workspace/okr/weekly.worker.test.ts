// API-200's weekly series on a database as production starts: a person's goals read at the end of each week of the quarter from
// the key results' update history, in one query with the rest of the list; and the goals waiting for approval, by week.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import type { WsOkrList } from '@pms/contracts/api';
import { uuid } from '@pms/platform/ids';
import { call, createTestOrg, NOW, type TestOrg } from '../core/testkit.ts';
import { okrEndpoints } from './endpoints.ts';

let org: TestOrg;
const run = (sql: string, ...binds: unknown[]) => env.DB.prepare(sql).bind(...binds).run();
const SECRET = 'SECRET-MARKER';

beforeAll(async () => {
  org = await createTestOrg();
  const goal = uuid();
  const key = uuid();
  const owner = org.reportA1.id;
  await run(
    `INSERT INTO ws_objective (id, level, owner_person_id, title, period_key, period_from, period_to, state, status, weight, approval_state, created_by_person_id, created_at, updated_at)
     VALUES (?1, 'individual', ?2, 'Grow renewals', '2026-Q4', '2026-10-01', '2026-12-31', 'active', 'on_track', 50, 'not_required', ?2, '2026-09-28T04:00:00.000Z', '2026-09-28T04:00:00.000Z')`,
    goal, owner,
  );
  await run(
    `INSERT INTO ws_key_result (id, objective_id, title, metric, start_value, target_value, current_value, weight, owner_person_id, created_at, updated_at)
     VALUES (?1, ?2, 'Renewal rate', 'number', 0, 100000, 60000, 1000, ?3, '2026-09-28T04:00:00.000Z', '2026-09-28T04:00:00.000Z')`,
    key, goal, owner,
  );
  for (const [value, at] of [[20_000, '2026-10-06T04:00:00.000Z'], [60_000, '2026-11-24T04:00:00.000Z']] as const) {
    await run(`INSERT INTO ws_kr_update (id, key_result_id, value, status, note, author_person_id, created_at) VALUES (?1, ?2, ?3, 'on_track', ?4, ?5, ?6)`, uuid(), key, value, SECRET, owner, at);
  }
  // a goal of a report, sent to the manager for approval on 12 Oct and decided on 3 Nov
  await run(
    `INSERT INTO ws_objective (id, level, owner_person_id, title, period_key, period_from, period_to, state, status, weight, approval_state, submitted_at, decided_at, created_by_person_id, created_at, updated_at)
     VALUES (?1, 'individual', ?2, 'Draft: pricing', '2026-Q4', '2026-10-01', '2026-12-31', 'active', 'on_track', 10, 'approved', '2026-10-12T04:00:00.000Z', '2026-11-03T04:00:00.000Z', ?2, '2026-10-01T04:00:00.000Z', '2026-10-01T04:00:00.000Z')`,
    uuid(), org.reportA2.id,
  );
});

describe('the quarter by week', () => {
  it('reads a person’s goals at the end of each week, from the key results’ update history', async () => {
    const ctx = await org.ctx(org.reportA1);
    const got = await call<WsOkrList>(okrEndpoints, 'API-200', ctx, { query: { view: 'mine', periodKey: '2026-Q4' } });
    const { weekly } = got;
    expect(weekly.weeks.at(-1)).toBe('2026-12-09');
    expect(weekly.weeks[0]).toBe('2026-10-07');
    expect(weekly.all.at(-1)).toBe(60);
    expect(weekly.all[0]).toBe(20); // the first update, 6 Oct, is in
    expect(weekly.onTrack).toEqual(weekly.all);
    expect(weekly.atRisk.every((v) => v === null)).toBe(true);
    expect(JSON.stringify(got)).not.toContain(SECRET);
    expect(ctx.budget.usage().q).toBeLessThanOrEqual(2); // one batch for the list and the chart, and the one for the caller
  });

  it('counts the goals waiting for the manager, by the week they were sent and until they were decided', async () => {
    const ctx = await org.ctx(org.managerA);
    const { weekly } = await call<WsOkrList>(okrEndpoints, 'API-200', ctx, { query: { view: 'team', periodKey: '2026-Q4' } });
    const at = (week: string): number => weekly.waiting[weekly.weeks.indexOf(week)] ?? -1;
    expect(at('2026-10-14')).toBe(1);
    expect(at('2026-10-28')).toBe(1);
    expect(at('2026-11-04')).toBe(0);
  });

  it('draws nothing for the views that are not a quarter’s progress', async () => {
    const got = await call<WsOkrList>(okrEndpoints, 'API-200', await org.ctx(org.reportA1), { query: { view: 'all', periodKey: '2026-Q4' } });
    expect(got.weekly).toEqual({ weeks: [], all: [], onTrack: [], atRisk: [], offTrack: [], waiting: [] });
  });
});

void NOW;
