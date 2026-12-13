// The seed at another as-of day (WI-LL-07), through the testkit other lanes use: 5 January 2027, when Product's Q3
// reviews are open, Q4's goals are being set and December's check-ins are in grace. Both tiers apply with every
// constraint in force.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { seedTestDatabase } from './testkit.ts';

beforeAll(async () => {
  await seedTestDatabase(env.DB, { asOf: '2027-01-05' });
});

describe('the seed on 5 January 2027', () => {
  it("opens Product's Q3 review with every assignment pending", async () => {
    const rows = await env.DB.prepare(
      `SELECT a.kind, a.state, count(*) AS n FROM assignment a JOIN cycle c ON c.id = a.cycle_id
        WHERE c.family_key = 'quarterly' AND c.period_key = 'FY2026-Q3' AND c.state = 'open' GROUP BY 1, 2 ORDER BY 1, 2`,
    ).all<{ kind: string; state: string; n: number }>();
    expect(rows.results.map((r) => `${r.kind}:${r.state}`)).toEqual(['manager_review:pending', 'one_on_one:pending', 'self_review:pending']);
  });

  it('keeps every foreign key, and Q4 goals are being drafted', async () => {
    expect((await env.DB.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
    const goals = await env.DB.prepare(`SELECT count(*) AS n FROM goal WHERE period_key = 'FY2026-Q4'`).first<{ n: number }>();
    expect(goals?.n).toBeGreaterThan(0);
  });

  it('puts the performance rows in the quarter and half that hold the day, with the last quarter closed', async () => {
    const goal = await env.DB.prepare(`SELECT period_key, period_from, period_to FROM ws_objective WHERE state = 'active' LIMIT 1`).first<{ period_key: string; period_from: string; period_to: string }>();
    expect(goal).toMatchObject({ period_key: '2027-Q1', period_from: '2027-01-01', period_to: '2027-03-31' });
    const closed = await env.DB.prepare(`SELECT DISTINCT period_key FROM ws_objective WHERE state = 'closed' ORDER BY period_key`).all<{ period_key: string }>();
    // the last quarter and the one before it, each with goals to compare with
    expect(closed.results.map((r) => r.period_key)).toEqual(['2026-Q3', '2026-Q4']);
    const cycles = await env.DB.prepare(`SELECT name, state FROM ws_review_cycle ORDER BY period_from`).all<{ name: string; state: string }>();
    expect(cycles.results).toEqual([
      { name: 'Half-year review, H2 2026', state: 'closed' },
      { name: 'Half-year review, H1 2027', state: 'calibration' },
    ]);
    // nothing is dated after the day itself
    expect((await env.DB.prepare(`SELECT count(*) AS n FROM ws_target_entry WHERE entry_on > '2027-01-05'`).first<{ n: number }>())?.n).toBe(0);
    expect((await env.DB.prepare(`SELECT count(*) AS n FROM ws_kr_update WHERE created_at > '2027-01-05T23:59:59.999Z'`).first<{ n: number }>())?.n).toBe(0);
  });
});
