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
      // a goal still a draft has not been worked on yet, so its key results have no update
      expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_key_result k JOIN ws_objective o ON o.id = k.objective_id WHERE o.state <> 'draft' AND NOT EXISTS (SELECT 1 FROM ws_kr_update u WHERE u.key_result_id = k.id)`)).n).toBe(0);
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

    it('has the company, the departments and the people aligned: three levels, a believable share, drafts and goals waiting for approval', async () => {
      expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_objective WHERE level = 'company' AND state = 'active'`)).n).toBeGreaterThanOrEqual(3);
      const departments = await all<{ name: string; aligned: number }>(
        `SELECT u.name, count(o.id) AS aligned FROM org_unit u LEFT JOIN ws_objective o ON o.org_unit_id = u.id AND o.level = 'department' AND o.state = 'active'
           AND o.parent_objective_id IN (SELECT id FROM ws_objective WHERE level = 'company') WHERE u.kind = 'department' GROUP BY u.id`,
      );
      expect(departments.length).toBeGreaterThanOrEqual(5);
      for (const d of departments) expect(d.aligned, d.name).toBeGreaterThan(0);
      const share = await one<{ individual: number; aligned: number }>(
        `SELECT count(*) AS individual, sum(parent_objective_id IS NOT NULL) AS aligned FROM ws_objective WHERE level = 'individual' AND state = 'active'`,
      );
      expect(share.aligned / share.individual).toBeGreaterThan(0.5);
      expect(share.aligned / share.individual).toBeLessThan(0.95);
      const waiting = await one<{ n: number }>(`SELECT count(*) AS n FROM ws_objective WHERE state = 'draft' AND approval_state = 'submitted'`);
      expect(waiting.n).toBeGreaterThanOrEqual(3);
      expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_objective WHERE state = 'draft' AND approval_state IN ('draft', 'returned')`)).n).toBeGreaterThanOrEqual(2);
    });

    it("gives Tech Manager A's eight reports a last quarter, a 1:1 held in the last three weeks and one booked ahead, and feedback in each way", async () => {
      const reports = seed.org.people.filter((p) => p.status === 'active' && seed.org.managerOn(p.spec.key, seed.org.asOf) === 'tech.manager.a');
      expect(reports.length).toBe(8);
      const from = `date('${asOf}', '-21 days')`;
      for (const r of reports) {
        const name = r.spec.name;
        const meetings = await one<{ held: number; ahead: number }>(
          `SELECT sum(state = 'completed' AND scheduled_on BETWEEN ${from} AND ?2) AS held, sum(state = 'scheduled' AND scheduled_on > ?2) AS ahead
             FROM ws_meeting WHERE organizer_person_id = ?1 AND participant_person_id = ?3`,
          seed.org.id('tech.manager.a'),
          asOf,
          r.id,
        );
        expect(meetings.held, `${name} last 1:1`).toBeGreaterThan(0);
        expect(meetings.ahead, `${name} next 1:1`).toBeGreaterThan(0);
        expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_objective WHERE owner_person_id = ?1 AND state = 'closed'`, r.id)).n, `${name} last quarter`).toBeGreaterThan(0);
        const feedback = await one<{ sent: number; asked: number; given: number }>(
          `SELECT (SELECT count(*) FROM ws_feedback_request WHERE subject_person_id = ?1 AND kind = 'request' AND state = 'released') AS sent,
                  (SELECT count(*) FROM ws_feedback_request WHERE requested_by_person_id = ?1 AND kind = 'request') AS asked,
                  (SELECT count(*) FROM ws_feedback_request WHERE requested_by_person_id = ?1 AND kind = 'given') AS given`,
          r.id,
        );
        expect(feedback.sent, `${name} feedback sent to them`).toBeGreaterThan(0);
        expect(feedback.asked, `${name} feedback they asked for`).toBeGreaterThan(0);
        expect(feedback.given, `${name} feedback they gave`).toBeGreaterThan(0);
      }
    });

    it("gives every persona's Home a last quarter to compare with, in goals and in targets", async () => {
      for (const key of ['tech.engineer.07', 'tech.manager.a', 'people.hr.admin.a', 'tech.head', 'leadership.member.a', 'product.member.01']) {
        const id = seed.org.id(key);
        expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_objective WHERE owner_person_id = ?1 AND state = 'closed'`, id)).n, `${key} goals`).toBeGreaterThan(0);
        expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_target WHERE subject_person_id = ?1 AND period_to < ?2`, id, asOf)).n, `${key} targets`).toBeGreaterThan(0);
      }
    });

    it('has most people of a department with a 1:1 in the last 30 days, and a few without', async () => {
      const people = await all<{ id: string; held: number }>(
        `SELECT p.id, (SELECT count(*) FROM ws_meeting m WHERE m.state = 'completed' AND m.scheduled_on BETWEEN date(?1, '-30 days') AND ?1
                         AND (m.organizer_person_id = p.id OR m.participant_person_id = p.id)) AS held
           FROM person p JOIN org_unit u ON u.id = p.department_id WHERE u.name = 'Tech' AND p.status = 'active'`,
        asOf,
      );
      const without = people.filter((p) => p.held === 0).length;
      expect(without).toBeGreaterThan(0);
      expect(without / people.length).toBeLessThan(0.25);
    });

    it('keeps every 1:1 on a weekday, its action items due after it, and a past meeting that did not happen out of the ones ahead', async () => {
      expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_meeting WHERE strftime('%w', scheduled_on) IN ('0', '6')`)).n).toBe(0);
      expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_meeting_item i JOIN ws_meeting m ON m.id = i.meeting_id WHERE i.kind = 'action_item' AND i.due_on <= m.scheduled_on`)).n).toBe(0);
      // a meeting held is never ahead of the day, and nothing booked has a talking point ticked off
      expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_meeting WHERE state = 'completed' AND scheduled_on > ?`, asOf)).n).toBe(0);
      expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_meeting_item i JOIN ws_meeting m ON m.id = i.meeting_id WHERE m.state = 'scheduled' AND m.scheduled_on > ? AND i.done = 1`, asOf)).n).toBe(0);
      // the one meeting nobody marked held is in the past
      expect((await all<{ scheduled_on: string }>(`SELECT scheduled_on FROM ws_meeting WHERE state = 'scheduled' AND scheduled_on <= ?`, asOf)).length).toBe(1);
      // the person the persona signs in as has one booked
      const engineer = await one<{ n: number }>(`SELECT count(*) AS n FROM ws_meeting WHERE participant_person_id = ? AND state = 'scheduled' AND scheduled_on > ?`, seed.org.id('tech.engineer.07'), asOf);
      expect(engineer.n).toBeGreaterThan(0);
    });

    it("leaves a closed cycle's reviews published and acknowledged", async () => {
      const closed = await one<{ total: number; published: number; acknowledged: number }>(
        `SELECT count(*) AS total, sum(r.published_at IS NOT NULL) AS published, sum(r.acknowledged_at IS NOT NULL) AS acknowledged
           FROM ws_review r JOIN ws_review_cycle c ON c.id = r.cycle_id WHERE c.state = 'closed'`,
      );
      expect(closed.total).toBeGreaterThan(0);
      expect(closed.published).toBe(closed.total);
      expect(closed.acknowledged).toBe(closed.total);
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
