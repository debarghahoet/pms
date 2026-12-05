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
});
