// The seed on a migrated local D1 (WI-LL-07; 08 §13.3, §A2, §A4.1a): the plain tier applies with every foreign key,
// CHECK and trigger in force, a second run writes nothing, every persona signs in as the person it names, and the
// guard keeps the seed off any database with a person outside the seed's domain.
import { env } from 'cloudflare:test';
import { readCompanySettingsRow } from '@pms/programme';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations } from '../test-migrations.ts';
import { buildSeed, type Seed } from './build.ts';
import { PERSONAS, SEED_EMAIL_DOMAIN } from './personas.ts';
import { seedSql } from './sql.ts';

let seed: Seed;
let plain: string[];

async function apply(statements: readonly string[]): Promise<void> {
  // The same lines `wrangler d1 execute --file` runs, in batches (each batch is one transaction)
  for (let i = 0; i < statements.length; i += 250) {
    await env.DB.batch(statements.slice(i, i + 250).map((s) => env.DB.prepare(s)));
  }
}

async function counts(): Promise<Record<string, number>> {
  const tables = [...new Set(seed.ops.map((o) => o.table))].sort();
  const res = await env.DB.batch(tables.map((t) => env.DB.prepare(`SELECT count(*) AS n FROM ${t}`)));
  return Object.fromEntries(tables.map((t, i) => [t, (res[i]?.results[0] as { n: number }).n]));
}

const one = async <T>(sql: string, ...binds: unknown[]) => (await env.DB.prepare(sql).bind(...binds).first<T>()) as T;
const all = async <T>(sql: string, ...binds: unknown[]) => (await env.DB.prepare(sql).bind(...binds).all<T>()).results;

beforeAll(async () => {
  await applyMigrations(env.DB);
  seed = await buildSeed();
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
