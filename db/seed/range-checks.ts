// What must hold for the seed at any as-of day in its range (EARLIEST_AS_OF to LATEST_AS_OF): shared by the per-day test files, each of which
// seeds its own database. Both tiers apply with every constraint in force; the performance rows follow the day; the review cycle is in
// calibration with its mix; nothing is dated after the day.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Seed } from './build.ts';
import { seedTestDatabase } from './testkit.ts';

export function describeSeedOn(asOf: string): void {
  let seed: Seed;
  const one = async <T>(sql: string, ...binds: unknown[]) => (await env.DB.prepare(sql).bind(...binds).first<T>()) as T;
  const all = async <T>(sql: string, ...binds: unknown[]) => (await env.DB.prepare(sql).bind(...binds).all<T>()).results;

  beforeAll(async () => {
    seed = await seedTestDatabase(env.DB, { asOf });
  });

  describe(`the seed on ${asOf}`, () => {
    it('applies with every foreign key and CHECK in force', async () => {
      expect(await all('PRAGMA foreign_key_check')).toEqual([]);
      expect(seed.asOf).toBe(asOf);
    });

    it("gives every person's goals of a quarter weights that add to 100, and each key result what its last update says", async () => {
      const rows = await all<{ owner: string; period_key: string; total: number }>(
        `SELECT p.display_name AS owner, o.period_key, sum(o.weight) AS total FROM ws_objective o JOIN person p ON p.id = o.owner_person_id
          WHERE o.level = 'individual' AND o.state <> 'cancelled' GROUP BY o.owner_person_id, o.period_key`,
      );
      expect(rows.length).toBeGreaterThan(15);
      for (const r of rows) expect(r.total, `${r.owner} ${r.period_key}`).toBe(100);
      expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_key_result k WHERE current_value <> COALESCE((SELECT u.value FROM ws_kr_update u WHERE u.key_result_id = k.id ORDER BY u.created_at DESC, u.rowid DESC LIMIT 1), current_value)`)).n).toBe(0);
      expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_key_result k WHERE NOT EXISTS (SELECT 1 FROM ws_kr_update u WHERE u.key_result_id = k.id)`)).n).toBe(0);
    });

    it('has the current review cycle in calibration with 40 people and the same mix', async () => {
      const cycle = await one<{ id: string; state: string }>(`SELECT id, state FROM ws_review_cycle WHERE state <> 'closed'`);
      expect(cycle.state).toBe('calibration');
      const c = await one<{ total: number; proposed: number; final: number; waiting: number }>(
        `SELECT count(*) AS total, count(proposed_grade) AS proposed, count(final_grade) AS final, sum(proposed_grade IS NULL) AS waiting FROM ws_review WHERE cycle_id = ?`,
        cycle.id,
      );
      expect(c).toEqual({ total: 40, proposed: 34, final: 12, waiting: 6 });
    });

    it('dates nothing after the day itself', async () => {
      const end = `${asOf}T23:59:59.999Z`;
      for (const [table, column] of [
        ['ws_kr_update', 'created_at'],
        ['ws_activity', 'created_at'],
        ['ws_target_entry', 'created_at'],
        ['ws_review', 'updated_at'],
        ['ws_review', 'manager_submitted_at'],
        ['ws_objective', 'updated_at'],
      ] as const) {
        expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ${table} WHERE ${column} > ?`, end)).n, `${table}.${column}`).toBe(0);
      }
      expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_target_entry WHERE entry_on > ?`, asOf)).n).toBe(0);
    });
  });
}
