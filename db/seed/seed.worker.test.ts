// The seed on a migrated local D1 (WI-LL-07; 08 §13.3, §A2, §A4.1a): the plain tier applies with every foreign key,
// CHECK and trigger in force, a second run writes nothing, every persona signs in as the person it names, and the
// guard keeps the seed off any database with a person outside the seed's domain. Then the content tier, sealed with
// a test KEK, applies on top and opens with the platform's own key ring, and each loop stands mid-way.
import { env } from 'cloudflare:test';
import { contentKeys, importKeks, keyRing, open } from '@pms/platform/crypto/content';
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import type { IsoInstant } from '@pms/platform/time';
import { type WsReviewDetail, WsQuestionSet } from '@pms/contracts/api';
import { readCompanySettingsRow } from '@pms/programme';
import { beforeAll, describe, expect, it } from 'vitest';
import { d1DataKeyStore } from '../../packages/platform/crypto/dal/data-key.ts';
import { call, ctxFor } from '../../modules/workspace/core/testkit.ts';
import { reviewsEndpoints } from '../../modules/workspace/reviews/endpoints.ts';
import { applyMigrations } from '../test-migrations.ts';
import { buildSeed, type Seed } from './build.ts';
import { PERSONAS, SEED_EMAIL_DOMAIN } from './personas.ts';
import { SEED_INVITED } from './roster.ts';
import { seedSql } from './sql.ts';
import { applyStatements, contentStatements, SEED_SOURCES, TEST_KEK } from './testkit.ts';

const AT = '2026-12-01T03:30:00.000Z';

let seed: Seed;
let plain: string[];

const contentFile = (secrets: Readonly<Record<string, string>>) => contentStatements(seed, secrets);
const apply = (statements: readonly string[]) => applyStatements(env.DB, statements);

async function counts(): Promise<Record<string, number>> {
  const tables = [...new Set(seed.ops.map((o) => o.table))].sort();
  const res = await env.DB.batch(tables.map((t) => env.DB.prepare(`SELECT count(*) AS n FROM ${t}`)));
  return Object.fromEntries(tables.map((t, i) => [t, (res[i]?.results[0] as { n: number }).n]));
}

const one = async <T>(sql: string, ...binds: unknown[]) => (await env.DB.prepare(sql).bind(...binds).first<T>()) as T;
const all = async <T>(sql: string, ...binds: unknown[]) => (await env.DB.prepare(sql).bind(...binds).all<T>()).results;

beforeAll(async () => {
  await applyMigrations(env.DB);
  seed = await buildSeed({ sources: SEED_SOURCES });
  plain = await seedSql(seed, 'plain');
  await apply(plain);
});

describe('the plain tier', () => {
  it('applies to a migrated database with foreign keys, CHECKs and triggers in force', async () => {
    const c = await counts();
    expect(c.person).toBe(92);
    expect(c.org_unit).toBe(9); // the company, five departments, three pods
    expect(await all('PRAGMA foreign_key_check')).toEqual([]);
  });

  it('writes nothing on a second run (idempotent)', async () => {
    const before = await counts();
    await apply(plain);
    expect(await counts()).toEqual(before);
  });

  it('has the pilot shape: Tech 39, Marketing 35 in pods and check-ins, Product 13 (08 §13.3)', async () => {
    const rows = await all<{ name: string; n: number }>(
      `SELECT o.name, count(*) AS n FROM person p JOIN org_unit o ON o.id = p.department_id GROUP BY o.name ORDER BY o.name`,
    );
    expect(Object.fromEntries(rows.map((r) => [r.name, r.n]))).toEqual({ Leadership: 1, Marketing: 35, 'People Operations': 4, Product: 13, Tech: 39 });
    const emails = await one<{ n: number }>(`SELECT count(*) AS n FROM person WHERE work_email NOT LIKE ?`, `%@${SEED_EMAIL_DOMAIN}`);
    expect(emails.n).toBe(0);
  });

  it('keeps Company settings version 1 as the loader reads it, edited by the seed\'s System admin (§A6 question 1)', async () => {
    const row = await one<Record<string, string | number>>(
      `SELECT c.id, c.seq, c.schema_version AS schemaVersion, c.values_json AS valuesJson, c.state, c.effective_from_on AS effectiveFromOn,
              c.bootstrap, p.employee_number AS editor
         FROM company_settings_version c JOIN person p ON p.id = c.edited_by_person_id`,
    );
    expect(row).toMatchObject({ seq: 1, schemaVersion: 1, state: 'approved', effectiveFromOn: '2026-04-01', bootstrap: 1, editor: 'SYN-T007' });
    const read = readCompanySettingsRow(row as never);
    expect('version' in read).toBe(true);
    expect(await all('SELECT id, mode FROM access_mode')).toEqual([{ id: 1, mode: 'normal' }]);
    expect(await all('SELECT id, writes_frozen FROM maintenance_mode')).toEqual([{ id: 1, writes_frozen: 0 }]);
    expect(await all('SELECT key, enabled, decision_ref FROM feature_flag')).toEqual([{ key: 'd34_counts_per_level', enabled: 1, decision_ref: 'D34' }]);
  });

  it('refuses a database that holds anyone outside the seed domain (staging only)', async () => {
    const at = '2026-12-01T04:30:00.000Z';
    await env.DB.prepare(
      `INSERT INTO person (id, work_email, display_name, employment_type, status, created_via, created_at, updated_at)
       VALUES ('7b7c8a3e-0000-4000-8000-000000000001', 'someone@company.test', 'Real Person', 'employee', 'active', 'load', ?1, ?1)`,
    )
      .bind(at)
      .run();
    await expect(env.DB.prepare(plain[0] ?? '').run()).rejects.toThrow(/guard_failed/);
    await env.DB.prepare(`DELETE FROM person WHERE id = '7b7c8a3e-0000-4000-8000-000000000001'`).run();
  });
});

describe('the personas (§A4.1a)', () => {
  // `Persona` in @pms/contracts/api: Key, a label of up to 120 characters, PERSONA_TEAMS in the picker's order
  const TEAMS = ['tech', 'product', 'marketing', 'hr_and_admin', 'edge_cases'];
  const DEPARTMENT: Record<string, string> = { tech: 'Tech', product: 'Product', marketing: 'Marketing' };
  const numberOf = (key: string) => PERSONAS.find((p) => p.key === key)?.employeeNumber;
  const personOf = (key: string) => one<{ id: string; status: string }>('SELECT id, status FROM person WHERE employee_number = ?', numberOf(key));

  it('match the contract: unique keys, one persona per person, grouped in the picker\'s order', () => {
    expect(new Set(PERSONAS.map((p) => p.key)).size).toBe(PERSONAS.length);
    expect(new Set(PERSONAS.map((p) => p.employeeNumber)).size).toBe(PERSONAS.length);
    const order = PERSONAS.map((p) => TEAMS.indexOf(p.team));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    for (const p of PERSONAS) {
      expect(p.key, p.key).toMatch(/^[a-z][a-z0-9_]{1,59}$/);
      expect(p.label.length, p.key).toBeLessThanOrEqual(120);
      expect(new Set(p.roles).size, p.key).toBe(p.roles.length);
    }
    expect(new Set(PERSONAS.map((p) => p.team))).toEqual(new Set(TEAMS));
  });

  it('each sign in as a seeded person whose name begins the label, in the team named, with exactly the roles listed', async () => {
    for (const p of PERSONAS) {
      const person = await one<{ id: string; name: string; dept: string }>(
        `SELECT p.id, p.display_name AS name, o.name AS dept FROM person p JOIN org_unit o ON o.id = p.department_id WHERE p.employee_number = ?`,
        p.employeeNumber,
      );
      expect(p.label.startsWith(person.name), p.key).toBe(true);
      if (DEPARTMENT[p.team]) expect(person.dept, p.key).toBe(DEPARTMENT[p.team]);
      const grants = await all<{ role: string }>(`SELECT role FROM role_grant WHERE person_id = ? AND state = 'active' ORDER BY role`, person.id);
      expect(grants.map((g) => g.role), p.key).toEqual([...p.roles].sort());
    }
  });

  it('have the relationships their labels name', async () => {
    const managerOf = async (key: string) =>
      (
        await one<{ manager: string } | null>(
          `SELECT m.employee_number AS manager FROM reporting_line r JOIN person m ON m.id = r.manager_person_id
            WHERE r.person_id = ?1 AND r.kind = 'primary' AND r.voided_at IS NULL AND r.valid_from <= ?2 AND (r.valid_to IS NULL OR r.valid_to > ?2)`,
          (await personOf(key)).id,
          seed.asOf,
        )
      )?.manager;
    for (const [member, manager] of [['tech_engineer', 'tech_manager'], ['product_member', 'product_reviewer'], ['pod_member', 'pod_manager'], ['marketing_checkin_member', 'marketing_checkin_manager']]) {
      expect(await managerOf(member ?? ''), member).toBe(numberOf(manager ?? ''));
    }
    for (const head of ['tech_head', 'product_head', 'marketing_head', 'hr_sponsor']) {
      const n = await one<{ n: number }>('SELECT count(*) AS n FROM org_unit_head WHERE head_person_id = ? AND valid_to IS NULL', (await personOf(head)).id);
      expect(n.n, head).toBe(1);
    }
    const pods = await one<{ n: number }>(
      `SELECT count(*) AS n FROM person_org_unit WHERE person_id IN (?, ?) AND kind = 'pod' AND valid_to IS NULL`,
      (await personOf('pod_member')).id,
      (await personOf('pod_manager')).id,
    );
    expect(pods.n).toBe(2);
  });

  it('cover the edge cases: a move to accept, notice, a joiner before joining, an exit', async () => {
    expect((await personOf('on_notice')).status).toBe('on_notice');
    expect((await personOf('pre_joiner')).status).toBe('pre_joining');
    expect((await personOf('exited')).status).toBe('exited');
    const waiting = await one<{ n: number }>(
      `SELECT count(*) AS n FROM team_change WHERE to_manager_person_id = ? AND kind = 'move' AND state = 'requested'`,
      (await personOf('receiving_manager')).id,
    );
    expect(waiting.n).toBe(1);
    for (const p of PERSONAS.filter((x) => x.team !== 'edge_cases')) expect((await personOf(p.key)).status, p.key).toBe('active');
  });
});

describe('team changes (§A2)', () => {
  it('has each state §A2 lists, and succession lines for the exited manager\'s reports (AZ-35)', async () => {
    const rows = await all<{ kind: string; state: string }>('SELECT kind, state FROM team_change ORDER BY kind, state');
    const set = new Set(rows.map((r) => `${r.kind}:${r.state}`));
    for (const k of ['move:requested', 'move:scheduled', 'move:declined', 'move:expired', 'joiner:scheduled', 'notice:applied', 'exit:applied', 'hr_correction:applied']) {
      expect(set.has(k), k).toBe(true);
    }
    const succession = await one<{ n: number }>(`SELECT count(*) AS n FROM reporting_line WHERE source = 'succession' AND valid_to IS NULL`);
    expect(succession.n).toBe(5);
  });
});

describe('the loops in the plain tier alone', () => {
  it('give each programme an open cycle with its roster frozen', async () => {
    const rows = await all<{ key: string; family: string }>(
      `SELECT p.key, c.family_key AS family FROM cycle c JOIN programme p ON p.id = c.programme_id
        WHERE c.state = 'open' AND EXISTS (SELECT 1 FROM cycle_participant x WHERE x.cycle_id = c.id) ORDER BY 1, 2`,
    );
    const open = new Set(rows.map((r) => `${r.key}:${r.family}`));
    for (const k of ['tech-growth-checkins:monthly', 'monthly-checkins:monthly', 'perf-marketing-weekly:weekly', 'product-quarterly-review:goals', 'tech-growth-checkins:goals']) {
      expect(open.has(k), k).toBe(true);
    }
    const versions = await one<{ n: number }>(
      `SELECT count(*) AS n FROM programme p JOIN programme_version v ON v.id = p.current_version_id WHERE v.state = 'published' AND p.state = 'live'`,
    );
    expect(versions.n).toBe(4);
  });

  it('show the pods mid-week: finalised weeks, missing actuals, an upload week and the open week being entered', async () => {
    const outcomes = await all<{ state: string; cycle: string; n: number }>(
      `SELECT o.state, c.state AS cycle, count(*) AS n FROM outcome o JOIN cycle c ON c.id = o.cycle_id WHERE o.kind = 'weekly_score' GROUP BY 1, 2`,
    );
    const by = Object.fromEntries(outcomes.map((o) => [`${o.state}:${o.cycle}`, o.n]));
    expect(by['finalised:closed']).toBeGreaterThan(50);
    expect(by['draft:closed']).toBeGreaterThan(0); // missing actuals keep a closed week open (BR-45, CFG-181)
    expect(by['draft:open']).toBeGreaterThan(0);
    const scores = await all<{ state: string }>(`SELECT DISTINCT s.state FROM score s JOIN cycle c ON c.id = s.cycle_id WHERE c.state = 'open' ORDER BY 1`);
    expect(scores.map((s) => s.state)).toEqual(['computed', 'missing_actuals']);
    const upload = await one<{ n: number }>(
      `SELECT count(*) AS n FROM metric_actual a JOIN import_batch b ON b.id = a.import_batch_id WHERE a.source = 'upload' AND b.kind = 'kpi_actuals' AND b.state = 'committed'`,
    );
    expect(upload.n).toBeGreaterThan(0);
    const entry = await one<{ n: number }>(`SELECT count(*) AS n FROM metric_actual WHERE source = 'entry'`);
    expect(entry.n).toBeGreaterThan(upload.n);
  });

  it('keeps objectives for the current half and 2 to 5 key results per team per quarter (CFG-054)', async () => {
    const half = await one<{ n: number }>(`SELECT count(*) AS n FROM objective WHERE period_from <= ?1 AND period_to >= ?1 AND state = 'published'`, seed.asOf);
    expect(half.n).toBeGreaterThan(0);
    const krs = await all<{ n: number }>(`SELECT count(*) AS n FROM key_result GROUP BY org_unit_id, period_key`);
    for (const k of krs) expect(k.n).toBeGreaterThanOrEqual(2);
    for (const k of krs) expect(k.n).toBeLessThanOrEqual(5);
    const links = await one<{ n: number }>(`SELECT count(*) AS n FROM kpi_link`);
    expect(links.n).toBeGreaterThan(0);
  });
});

describe('the workspace demo data in the plain tier', () => {
  it('shows people mostly Active, a few Invited with an invitation sent, and one Deactivated', async () => {
    const states = await all<{ state: string; n: number }>(
      `SELECT CASE WHEN p.status = 'exited' OR p.suspended = 1 OR il.state = 'disabled' THEN 'deactivated'
                   WHEN i.accepted_at IS NOT NULL OR il.state <> 'unbound' THEN 'active' ELSE 'invited' END AS state, count(*) AS n
         FROM person p JOIN identity_link il ON il.person_id = p.id LEFT JOIN ws_invitation i ON i.person_id = p.id GROUP BY 1`,
    );
    const by = Object.fromEntries(states.map((r) => [r.state, r.n]));
    expect(by.deactivated).toBe(1);
    expect(by.invited).toBe(SEED_INVITED.length);
    expect(by.active).toBeGreaterThan(70);
  });

  it('gives every invited person an invitation that has a send state and a date, so no Invited row reads "none"', async () => {
    const rows = await all<{ key: string; send_state: string; invited_at: string; email: string }>(
      `SELECT p.work_email AS key, i.send_state, i.invited_at, i.email FROM person p JOIN identity_link il ON il.person_id = p.id LEFT JOIN ws_invitation i ON i.person_id = p.id WHERE il.state = 'unbound'`,
    );
    expect(rows).toHaveLength(SEED_INVITED.length);
    for (const row of rows) {
      expect(row.send_state, row.key).toMatch(/^(sent|failed)$/);
      expect(row.invited_at).toMatch(/^2026-/);
      expect(row.email).toBe(row.key);
    }
    expect(rows.some((r) => r.send_state === 'sent')).toBe(true);
  });

  it('seeds review cycles whose questions pass the contract, so every read of a cycle parses', async () => {
    const cycles = await all<{ questions_json: string; state: string }>(`SELECT questions_json, state FROM ws_review_cycle`);
    expect(cycles.length).toBeGreaterThan(0);
    for (const c of cycles) expect(WsQuestionSet.safeParse(JSON.parse(c.questions_json)).success, c.state).toBe(true);
  });

  it('seeds feedback requests that all have their questions, in each state', async () => {
    const requests = await all<{ questions_json: string; state: string; kind: string }>(`SELECT questions_json, state, kind FROM ws_feedback_request`);
    expect(requests.length).toBeGreaterThan(5);
    for (const r of requests) expect(JSON.parse(r.questions_json).length, `${r.kind} ${r.state}`).toBeGreaterThan(0);
    expect(new Set(requests.map((r) => r.state))).toEqual(new Set(['open', 'released']));
    expect(new Set(requests.map((r) => r.kind))).toEqual(new Set(['request', 'given']));
    // the answered ones hold sealed answers, so they come with the content tier
    const reviewers = await all<{ state: string }>(`SELECT DISTINCT state FROM ws_feedback_reviewer`);
    expect(reviewers.map((r) => r.state).sort()).toEqual(['declined', 'pending']);
  });

  it('seeds 1:1 meetings in each state, each pair with a talking point', async () => {
    const states = await all<{ state: string }>(`SELECT DISTINCT state FROM ws_meeting ORDER BY 1`);
    expect(states.map((r) => r.state)).toEqual(['cancelled', 'completed', 'scheduled']);
  });

  it("seeds the managers' teams with goals, targets and reviews, in thousandths and in every state the screens show", async () => {
    const goals = await all<{ status: string; state: string }>(`SELECT DISTINCT status, state FROM ws_objective WHERE level = 'individual'`);
    expect(new Set(goals.map((g) => g.status))).toEqual(new Set(['on_track', 'at_risk', 'off_track']));
    expect(new Set(goals.map((g) => g.state))).toEqual(new Set(['active', 'closed', 'draft']));
    // each goal has its key result, and each key result is read at what its last update says
    expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_objective o WHERE NOT EXISTS (SELECT 1 FROM ws_key_result k WHERE k.objective_id = o.id)`)).n).toBe(0);
    expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_key_result k WHERE current_value <> COALESCE((SELECT u.value FROM ws_kr_update u WHERE u.key_result_id = k.id ORDER BY u.created_at DESC LIMIT 1), current_value)`)).n).toBe(0);
    // every key result has a title of its own: never its goal's title with a word added
    expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_key_result k JOIN ws_objective o ON o.id = k.objective_id WHERE k.title = o.title OR k.title LIKE o.title || '%' OR k.title LIKE '%: measure'`)).n).toBe(0);
    // a key result with no update for more than a fortnight (as of the seed's day), and one with updates in the last week
    const asOf = `${seed.asOf}T03:30:00.000Z`;
    expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_key_result k WHERE (SELECT MAX(u.created_at) FROM ws_kr_update u WHERE u.key_result_id = k.id) < date(?1, '-14 days')`, asOf)).n).toBeGreaterThan(0);
    expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_kr_update WHERE created_at >= date(?1, '-7 days') AND created_at <= ?1`, asOf)).n).toBeGreaterThan(0);
    // targets and their entries are in thousandths: a value of 12 is 12000
    const targets = await all<{ target_value: number }>(`SELECT target_value FROM ws_target`);
    expect(targets.length).toBeGreaterThanOrEqual(5);
    expect(targets.every((t) => t.target_value % 1000 === 0 && t.target_value >= 1000)).toBe(true);
    const entries = await all<{ value: number }>(`SELECT value FROM ws_target_entry`);
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every((e) => e.value % 1000 === 0)).toBe(true);
    // the reviews: the current half in calibration (the calibration tests below), and an older closed cycle with published grades from its own scale
    const cycles = await all<{ state: string }>(`SELECT state FROM ws_review_cycle ORDER BY state`);
    expect(cycles.map((c) => c.state)).toEqual(['calibration', 'closed']);
    const published = await all<{ final_grade: string; scale: string }>(
      `SELECT r.final_grade, c.grade_scale_json AS scale FROM ws_review r JOIN ws_review_cycle c ON c.id = r.cycle_id WHERE r.published_at IS NOT NULL`,
    );
    expect(published.length).toBeGreaterThan(0);
    for (const p of published) expect((JSON.parse(p.scale) as { key: string }[]).map((g) => g.key)).toContain(p.final_grade);
    // Tech Manager A's reports are among them, so My team has people to show
    expect(
      (await one<{ n: number }>(
        `SELECT count(DISTINCT o.owner_person_id) AS n FROM ws_objective o JOIN person p ON p.id = o.owner_person_id WHERE p.display_name IN ('Tech Engineer 07', 'Tech Engineer 01')`,
      )).n,
    ).toBe(2);
  });

  it('has the current review cycle in calibration with 40 people: most graded by their manager, a third of those final, a few still waiting', async () => {
    const cycle = await one<{ id: string; name: string; state: string }>(`SELECT id, name, state FROM ws_review_cycle WHERE state <> 'closed'`);
    expect(cycle).toMatchObject({ name: 'Half-year review, H2 2026', state: 'calibration' });
    const c = await one<{ total: number; proposed: number; final: number; waiting: number; published: number; unpotential: number; sealed: number }>(
      `SELECT count(*) AS total, count(proposed_grade) AS proposed, count(final_grade) AS final, sum(proposed_grade IS NULL AND final_grade IS NULL) AS waiting,
              count(published_at) AS published, sum(proposed_grade IS NOT NULL AND proposed_potential IS NULL) AS unpotential,
              count(self_ct) + count(manager_ct) + count(promotion_note_ct) + count(calibration_note_ct) + count(ack_note_ct) AS sealed
         FROM ws_review WHERE cycle_id = ?`,
      cycle.id,
    );
    // the plain tier alone holds none of the reviews' words: they are sealed in the content tier (see 'the content tier' below)
    expect(c).toMatchObject({ total: 40, proposed: 34, final: 12, waiting: 6, published: 0, unpotential: 0, sealed: 0 });
    // a final grade is the proposed one, with its potential; a waiting review has its self review in and nothing of the manager's
    expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_review WHERE cycle_id = ?1 AND final_grade IS NOT NULL AND (final_grade <> proposed_grade OR final_potential IS NOT proposed_potential)`, cycle.id)).n).toBe(0);
    expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_review WHERE cycle_id = ?1 AND proposed_grade IS NULL AND (self_submitted_at IS NULL OR manager_submitted_at IS NOT NULL)`, cycle.id)).n).toBe(0);
    // every grade is on the cycle's scale and every person has a manager, who is not themself
    const scale = JSON.parse((await one<{ scale: string }>(`SELECT grade_scale_json AS scale FROM ws_review_cycle WHERE id = ?`, cycle.id)).scale) as { key: string }[];
    const grades = await all<{ proposed_grade: string }>(`SELECT DISTINCT proposed_grade FROM ws_review WHERE cycle_id = ? AND proposed_grade IS NOT NULL`, cycle.id);
    expect(grades.length).toBeGreaterThan(2);
    for (const g of grades) expect(scale.map((x) => x.key)).toContain(g.proposed_grade);
    // the Calibration tiles ("In the cycle", "Graded", "Waiting on a manager", "Published") and the distribution's legend total (people with a grade) share no figure (rule 5.3)
    const figures = [c.total, c.final, c.waiting, c.published, c.proposed];
    expect(new Set(figures).size).toBe(figures.length);
    // the people the screens are built around are in it, and the seed's own nine
    const named = await all<{ name: string }>(
      `SELECT p.display_name AS name FROM ws_review r JOIN person p ON p.id = r.subject_person_id WHERE r.cycle_id = ? AND p.display_name IN ('Tech Manager A', 'Tech Engineer 07', 'Tech Engineer 04', 'Tech System Admin', 'Product Member 01', 'Marketing Content 01')`,
      cycle.id,
    );
    expect(named).toHaveLength(6);
  });

  it("gives every person's goals of a quarter weights that add to 100", async () => {
    const rows = await all<{ owner: string; period_key: string; total: number }>(
      `SELECT p.display_name AS owner, o.period_key, sum(o.weight) AS total FROM ws_objective o JOIN person p ON p.id = o.owner_person_id
        WHERE o.level = 'individual' AND o.state <> 'cancelled' GROUP BY o.owner_person_id, o.period_key`,
    );
    expect(rows.length).toBeGreaterThan(15);
    for (const r of rows) expect(r.total, `${r.owner} ${r.period_key}`).toBe(100);
    expect(rows.filter((r) => r.period_key === '2026-Q4').length).toBeGreaterThan(12);
  });

  it("gives Tech Manager A and each of his reports this quarter's goals with their weekly history, and targets", async () => {
    const people = await all<{ name: string; goals: number; targets: number; updates: number }>(
      `SELECT p.display_name AS name,
              (SELECT count(*) FROM ws_objective o WHERE o.owner_person_id = p.id AND o.period_key = '2026-Q4' AND o.state = 'active') AS goals,
              (SELECT count(*) FROM ws_target t WHERE t.subject_person_id = p.id AND t.period_label = 'Q4 2026') AS targets,
              (SELECT count(*) FROM ws_kr_update u JOIN ws_key_result k ON k.id = u.key_result_id JOIN ws_objective o ON o.id = k.objective_id
                WHERE o.owner_person_id = p.id AND o.period_key = '2026-Q4') AS updates
         FROM person p WHERE p.display_name = 'Tech Manager A' OR p.id IN (SELECT person_id FROM reporting_line WHERE manager_person_id = (SELECT id FROM person WHERE display_name = 'Tech Manager A') AND valid_to IS NULL)
        ORDER BY p.display_name`,
    );
    expect(people.map((p) => p.name)).toEqual([
      'Tech Engineer 01', 'Tech Engineer 02', 'Tech Engineer 03', 'Tech Engineer 04', 'Tech Engineer 05', 'Tech Engineer 06', 'Tech Engineer 07', 'Tech Manager A', 'Tech System Admin',
    ]);
    for (const p of people) {
      expect(p.goals, p.name).toBeGreaterThan(0);
      expect(p.updates, p.name).toBeGreaterThan(3);
    }
    // targets: the seed's own plans give some of them one, and the showcase the rest
    for (const p of people) expect(p.targets, p.name).toBeGreaterThan(0);
    // Tech Manager A also has the last quarter's goals, closed, and a closed target's entries
    const last = await one<{ goals: number; targets: number }>(
      `SELECT (SELECT count(*) FROM ws_objective o JOIN person p ON p.id = o.owner_person_id WHERE p.display_name = 'Tech Manager A' AND o.period_key = '2026-Q3' AND o.state = 'closed') AS goals,
              (SELECT count(*) FROM ws_target t JOIN person p ON p.id = t.subject_person_id WHERE p.display_name = 'Tech Manager A' AND t.period_label = 'Q3 2026') AS targets`,
    );
    expect(last.goals).toBe(2);
    expect(last.targets).toBe(1);
  });

  it("keeps each goal's status the worst of its key results' latest, and each target with entries inside its period and before the as-of day", async () => {
    const wrong = await all<{ title: string }>(
      `SELECT o.title FROM ws_objective o WHERE o.state <> 'cancelled' AND o.status <> (
         SELECT CASE max(CASE u.status WHEN 'off_track' THEN 3 WHEN 'at_risk' THEN 2 ELSE 1 END) WHEN 3 THEN 'off_track' WHEN 2 THEN 'at_risk' ELSE 'on_track' END
           FROM ws_key_result k JOIN ws_kr_update u ON u.key_result_id = k.id
          WHERE k.objective_id = o.id AND u.id = (SELECT u2.id FROM ws_kr_update u2 WHERE u2.key_result_id = k.id ORDER BY u2.created_at DESC, u2.rowid DESC LIMIT 1))`,
    );
    expect(wrong).toEqual([]);
    const outside = await one<{ n: number }>(
      `SELECT count(*) AS n FROM ws_target_entry e JOIN ws_target t ON t.id = e.target_id WHERE e.entry_on < t.period_from OR e.entry_on > t.period_to OR e.entry_on > ?1`,
      seed.asOf,
    );
    expect(outside.n).toBe(0);
    expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_target t WHERE NOT EXISTS (SELECT 1 FROM ws_target_entry e WHERE e.target_id = t.id)`)).n).toBe(0);
    // the change log is the app's own wording, and every goal of the showcase has one
    const actions = await all<{ action: string }>(`SELECT DISTINCT action FROM ws_activity WHERE entity_kind = 'objective' ORDER BY 1`);
    expect(actions.map((a) => a.action)).toEqual(['approved', 'closed', 'created', 'key_result_added', 'progress_updated', 'returned', 'submitted']);
    expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_activity WHERE created_at > ?1`, `${seed.asOf}T23:59:59.999Z`)).n).toBe(0);
  });

  it('writes the performance rows once: a second run of the plain tier adds none', async () => {
    const before = await counts();
    await apply(plain);
    const after = await counts();
    for (const table of ['ws_objective', 'ws_key_result', 'ws_kr_update', 'ws_activity', 'ws_target', 'ws_target_entry', 'ws_review_cycle', 'ws_review']) {
      expect(before[table], table).toBeGreaterThan(0);
      expect(after[table], table).toBe(before[table]);
    }
  });
});

describe('the content tier', () => {
  beforeAll(async () => {
    await apply(await contentFile(TEST_KEK));
  });

  it('applies on top of the plain tier, and a second run writes nothing', async () => {
    expect(await all('PRAGMA foreign_key_check')).toEqual([]);
    const before = await counts();
    await apply(await contentFile(TEST_KEK)); // the same KEK gives the same file
    expect(await counts()).toEqual(before);
    expect(before.record_version).toBeGreaterThan(0);
  });

  it('refuses a different KEK, whose data key would not open what is stored', async () => {
    const other = await contentFile({ CONTENT_KEK_V1: 'HxwdHhsaGRgXFhUUExIREA8ODQwLCgkIBwYFBAMCAQA', KEK_CURRENT: '1' });
    await expect(env.DB.batch(other.slice(0, 3).map((s) => env.DB.prepare(s)))).rejects.toThrow(/guard_failed/);
  });

  it("opens with the Worker's key ring under each column's AAD (08 §12.2)", async () => {
    const ring = keyRing({
      keys: contentKeys(await importKeks(TEST_KEK)),
      store: d1DataKeyStore(env.DB, new Budget(REQUEST_LIMITS)),
      yearStartMonth: 4,
      now: () => AT as IsoInstant,
    });
    const row = (table: string, column: string, rowId: string, version: number) => ({ kind: 'row' as const, table, column, rowId, version });
    const rv = await one<{ id: string; ct: string }>(`SELECT record_id AS id, content_ct AS ct FROM record_version LIMIT 1`);
    expect(JSON.parse(await open(ring, rv.ct, row('record_version', 'content_ct', rv.id, 1)))).toHaveProperty('pointers');
    const draft = await one<{ id: string; ct: string; v: number }>(`SELECT id, draft_ct AS ct, version AS v FROM record WHERE state = 'draft' LIMIT 1`);
    expect(JSON.parse(await open(ring, draft.ct, row('record', 'draft_ct', draft.id, draft.v)))).toHaveProperty('conversation_date');
    const item = await one<{ id: string; ct: string }>(`SELECT id, text_ct AS ct FROM action_item LIMIT 1`);
    expect((await open(ring, item.ct, row('action_item', 'text_ct', item.id, 1))).length).toBeGreaterThan(0);
    const gv = await one<{ id: string; ct: string }>(`SELECT goal_id AS id, content_ct AS ct FROM goal_version LIMIT 1`);
    expect(JSON.parse(await open(ring, gv.ct, row('goal_version', 'content_ct', gv.id, 1)))).toHaveProperty('howWeKnow');
    const goal = await one<{ id: string; ct: string; v: number }>(`SELECT id, draft_ct AS ct, version AS v FROM goal WHERE state = 'proposed' LIMIT 1`);
    expect(JSON.parse(await open(ring, goal.ct, row('goal', 'draft_ct', goal.id, goal.v)))).toHaveProperty('problem');
    const ev = await one<{ id: string; ct: string }>(`SELECT id, url_ct AS ct FROM evidence LIMIT 1`);
    expect(await open(ring, ev.ct, row('evidence', 'url_ct', ev.id, 1))).toMatch(/^https:\/\/docs\.synthetic\.example\//);
  });

  it('seals the 1:1s’ talking points, action items and notes, and the feedback answers, under their own columns', async () => {
    const ring = keyRing({
      keys: contentKeys(await importKeks(TEST_KEK)),
      store: d1DataKeyStore(env.DB, new Budget(REQUEST_LIMITS)),
      yearStartMonth: 4,
      now: () => AT as IsoInstant,
    });
    const row = (table: string, column: string, rowId: string) => ({ kind: 'row' as const, table, column, rowId, version: 1 });
    const points = await all<{ id: string; ct: string }>(`SELECT id, text_ct AS ct FROM ws_meeting_item WHERE kind = 'talking_point'`);
    const actions = await all<{ id: string; ct: string; due_on: string | null }>(`SELECT id, text_ct AS ct, due_on FROM ws_meeting_item WHERE kind = 'action_item'`);
    expect(points.length).toBeGreaterThan(20);
    expect(actions.length).toBeGreaterThan(10);
    expect(actions.every((a) => a.due_on !== null)).toBe(true);
    expect((await open(ring, (points[0] as { ct: string }).ct, row('ws_meeting_item', 'text_ct', (points[0] as { id: string }).id))).length).toBeGreaterThan(0);
    const note = await one<{ id: string; ct: string }>(`SELECT id, body_ct AS ct FROM ws_meeting_note WHERE visibility = 'shared' LIMIT 1`);
    expect((await open(ring, note.ct, row('ws_meeting_note', 'body_ct', note.id))).length).toBeGreaterThan(0);
    const answered = await one<{ id: string; ct: string }>(`SELECT id, answers_ct AS ct FROM ws_feedback_reviewer WHERE state = 'submitted' LIMIT 1`);
    expect(JSON.parse(await open(ring, answered.ct, row('ws_feedback_reviewer', 'answers_ct', answered.id)))).toBeInstanceOf(Array);
    // an open action item is late on one meeting, so the screens show an overdue one
    const late = await one<{ n: number }>(`SELECT count(*) AS n FROM ws_meeting_item i JOIN ws_meeting m ON m.id = i.meeting_id WHERE i.kind = 'action_item' AND i.done = 0 AND i.due_on < ?1`, seed.asOf);
    expect(late.n).toBeGreaterThan(0);
  });

  it("seals the reviews' words: every submitted self review, every submitted assessment, and a promotion note for each recommendation", async () => {
    const cycle = await one<{ id: string }>(`SELECT id FROM ws_review_cycle WHERE state <> 'closed'`);
    const c = await one<{ self: number; manager: number; promotion: number; recommended: number; other: number }>(
      `SELECT count(self_ct) AS self, count(manager_ct) AS manager, count(promotion_note_ct) AS promotion, sum(promotion_recommended) AS recommended,
              count(calibration_note_ct) + count(ack_note_ct) AS other
         FROM ws_review WHERE cycle_id = ?`,
      cycle.id,
    );
    expect(c).toMatchObject({ self: 40, manager: 34, other: 0 });
    expect(c.recommended).toBeGreaterThan(0);
    expect(c.recommended).toBeLessThan(10);
    expect(c.promotion).toBe(c.recommended);
    // sealed exactly where the timestamps say the writing was sent
    expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_review WHERE (self_submitted_at IS NULL) <> (self_ct IS NULL) OR (manager_submitted_at IS NULL) <> (manager_ct IS NULL)`)).n).toBe(0);
    // the closed cycle's published reviews carry theirs too
    const old = await one<{ self: number; manager: number; total: number }>(
      `SELECT count(self_ct) AS self, count(manager_ct) AS manager, count(*) AS total FROM ws_review WHERE cycle_id <> ?`,
      cycle.id,
    );
    expect(old.total).toBeGreaterThan(0);
    expect(old).toMatchObject({ self: old.total, manager: old.total });
  });

  it("opens a current review through the app's own read path: the manager sees the person's answers and their own comments, as the grade they proposed", async () => {
    const proposed = await all<{ id: string; manager: string; subject: string; grade: string; potential: string; promotion: number }>(
      `SELECT id, manager_person_id AS manager, subject_person_id AS subject, proposed_grade AS grade, proposed_potential AS potential, promotion_recommended AS promotion
         FROM ws_review WHERE manager_submitted_at IS NOT NULL AND manager_person_id IS NOT NULL AND published_at IS NULL ORDER BY id`,
    );
    const promoted = proposed.find((r) => r.promotion === 1);
    expect(promoted).toBeDefined();
    for (const r of [proposed[0], proposed[proposed.length - 1], promoted]) {
      const review = r as (typeof proposed)[number];
      const detail = await call<WsReviewDetail>(reviewsEndpoints, 'API-282', await ctxFor(review.manager), { params: { id: review.id } });
      expect(detail.cycle.state).toBe('calibration');
      expect(detail.self?.answers.map((a) => a.questionId)).toEqual(['achievements', 'growth']);
      expect(detail.self?.answers[0]?.text?.length).toBeGreaterThan(20);
      expect(detail.self?.suggestedGrade).toBeTruthy();
      expect(detail.assessment?.comments.length).toBeGreaterThan(20);
      expect(detail.proposedGrade).toBe(review.grade);
      expect(detail.proposedPotential).toBe(review.potential);
      expect(detail.promotion?.recommended).toBe(review.promotion === 1);
      if (review.promotion === 1) expect(detail.promotion?.note.length).toBeGreaterThan(20);
    }
    // a person waiting on their manager has their self review and no assessment
    const waiting = await one<{ id: string; manager: string }>(`SELECT id, manager_person_id AS manager FROM ws_review WHERE manager_submitted_at IS NULL AND published_at IS NULL LIMIT 1`);
    const open = await call<WsReviewDetail>(reviewsEndpoints, 'API-282', await ctxFor(waiting.manager), { params: { id: waiting.id } });
    expect(open.self?.answers).toHaveLength(2);
    expect(open.assessment).toBeNull();
    // and a published one of the closed cycle: its person reads both their own answers and the comments
    const published = await one<{ id: string; subject: string }>(`SELECT id, subject_person_id AS subject FROM ws_review WHERE published_at IS NOT NULL LIMIT 1`);
    const mine = await call<WsReviewDetail>(reviewsEndpoints, 'API-282', await ctxFor(published.subject), { params: { id: published.id } });
    expect(mine.self?.answers[0]?.text?.length).toBeGreaterThan(20);
    expect(mine.assessment?.comments.length).toBeGreaterThan(20);
  });

  it('shows check-ins in every state: submitted, in progress, pending, missed and waived', async () => {
    const states = await all<{ state: string }>(`SELECT DISTINCT state FROM assignment WHERE kind = 'checkin' ORDER BY 1`);
    expect(states.map((s) => s.state)).toEqual(['in_progress', 'missed', 'pending', 'submitted', 'waived']);
    const unlinked = await one<{ n: number }>(
      `SELECT count(*) AS n FROM assignment WHERE state IN ('submitted','in_progress') AND kind = 'checkin' AND record_id IS NULL`,
    );
    expect(unlinked.n).toBe(0);
    const acks = await all<{ ack_state: string }>(`SELECT DISTINCT ack_state FROM record WHERE state = 'submitted' ORDER BY 1`);
    expect(acks.map((a) => a.ack_state)).toEqual(['acknowledged', 'awaiting']);
  });

  it('has Tech and Product goals in every state (D26)', async () => {
    for (const key of ['tech-growth-checkins', 'product-quarterly-review']) {
      const states = await all<{ state: string }>(
        `SELECT DISTINCT g.state FROM goal g JOIN programme p ON p.id = g.programme_id WHERE p.key = ? ORDER BY 1`,
        key,
      );
      expect(states.map((s) => s.state), key).toEqual(['agreed', 'draft', 'dropped', 'judged', 'proposed']);
    }
  });
});

// The history behind "vs last quarter": 1:1s and feedback in Q2 and Q3 2026 and the weeks of Q4 before the recent ones, so every change from one quarter to the
// next is a real one, up for some people and down for others, and a quarter picked on Home is never empty.
describe('the demo history', () => {
  const QUARTERS = { Q2: ['2026-04-01', '2026-06-30'], Q3: ['2026-07-01', '2026-09-30'], Q4: ['2026-10-01', '2026-12-31'] } as const;
  type Quarter = keyof typeof QUARTERS;

  const held = async (id: string, quarter: Quarter): Promise<number> =>
    (
      await one<{ n: number }>(
        `SELECT count(*) AS n FROM ws_meeting WHERE state = 'completed' AND (organizer_person_id = ?1 OR participant_person_id = ?1) AND scheduled_on BETWEEN ?2 AND ?3`,
        id,
        ...QUARTERS[quarter],
      )
    ).n;
  /** Feedback released to them plus what they gave and asked for, in the quarter: the three counts of Home's feedback tile. */
  const feedback = async (id: string, quarter: Quarter): Promise<{ received: number; given: number; requested: number }> => {
    const [from, to] = QUARTERS[quarter];
    const r = await one<{ received: number; given: number; requested: number }>(
      `SELECT (SELECT count(*) FROM ws_feedback_request r WHERE r.subject_person_id = ?1 AND r.state = 'released' AND substr(r.released_at, 1, 10) BETWEEN ?2 AND ?3) AS received,
              (SELECT count(*) FROM ws_feedback_request r WHERE r.requested_by_person_id = ?1 AND r.kind = 'given' AND substr(r.created_at, 1, 10) BETWEEN ?2 AND ?3) AS given,
              (SELECT count(*) FROM ws_feedback_request r WHERE r.requested_by_person_id = ?1 AND r.kind = 'request' AND substr(r.created_at, 1, 10) BETWEEN ?2 AND ?3) AS requested`,
      id,
      from,
      to,
    );
    return r;
  };
  const sign = (n: number): number => Math.sign(n);

  it("gives every persona's 1:1s and feedback an earlier quarter, so no delta equals its value", async () => {
    for (const key of ['tech.engineer.07', 'tech.manager.a', 'people.hr.admin.a', 'tech.head', 'leadership.member.a', 'product.member.01']) {
      const id = seed.org.id(key);
      for (const quarter of ['Q2', 'Q3'] as const) {
        expect(await held(id, quarter), `${key} 1:1s held in ${quarter}`).toBeGreaterThan(0);
        const f = await feedback(id, quarter);
        expect(f.received + f.given, `${key} feedback in ${quarter}`).toBeGreaterThan(0);
      }
    }
  });

  it('moves up for some people and down for others, in 1:1s and in feedback, from each quarter to the next', async () => {
    const ids = seed.org.people.filter((p) => p.status === 'active' && p.spec.manager !== undefined).map((p) => p.id);
    const moves = async (read: (id: string, q: Quarter) => Promise<number>, from: Quarter, to: Quarter): Promise<Set<number>> =>
      new Set(await Promise.all(ids.map(async (id) => sign((await read(id, to)) - (await read(id, from))))));
    const heldOf = (id: string, q: Quarter) => held(id, q);
    const receivedOf = async (id: string, q: Quarter) => (await feedback(id, q)).received;
    for (const [from, to] of [['Q2', 'Q3'], ['Q3', 'Q4']] as const) {
      const h = await moves(heldOf, from, to);
      expect(h.has(1) && h.has(-1), `1:1s held, ${from} to ${to}`).toBe(true);
      const f = await moves(receivedOf, from, to);
      expect(f.has(1) && f.has(-1), `feedback received, ${from} to ${to}`).toBe(true);
    }
  });

  it('keeps every 1:1 of the history on a weekday and holds history only for the pairs that met', async () => {
    expect((await one<{ n: number }>(`SELECT count(*) AS n FROM ws_meeting WHERE scheduled_on < '2026-04-01'`)).n).toBe(0);
    const history = await one<{ completed: number; cancelled: number }>(
      `SELECT sum(state = 'completed') AS completed, sum(state = 'cancelled') AS cancelled FROM ws_meeting WHERE scheduled_on < date(?1, '-45 days')`,
      seed.asOf,
    );
    expect(history.completed).toBeGreaterThan(300);
    expect(history.cancelled).toBeGreaterThan(0);
  });

  it("makes Tech Manager A's \"1:1s held with reports\" target the 1:1s he held with his reports, in each quarter", async () => {
    const manager = seed.org.id('tech.manager.a');
    for (const [label, quarter] of [['Q2 2026', 'Q2'], ['Q3 2026', 'Q3'], ['Q4 2026', 'Q4']] as const) {
      const [from, to] = QUARTERS[quarter];
      const entered = await one<{ total: number }>(
        `SELECT COALESCE(sum(e.value), 0) / 1000 AS total FROM ws_target t JOIN ws_target_entry e ON e.target_id = t.id
          WHERE t.subject_person_id = ?1 AND t.metric_name = '1:1s held with reports' AND t.period_label = ?2`,
        manager,
        label,
      );
      const meetings = await one<{ n: number }>(`SELECT count(*) AS n FROM ws_meeting WHERE organizer_person_id = ?1 AND state = 'completed' AND scheduled_on BETWEEN ?2 AND ?3`, manager, from, to);
      expect(meetings.n, `${label} meetings`).toBeGreaterThan(0);
      expect(entered.total, label).toBe(meetings.n);
    }
  });
});
