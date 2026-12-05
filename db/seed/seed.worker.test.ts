// The seed on a migrated local D1 (WI-LL-07; 08 §13.3, §A2, §A4.1a): the plain tier applies with every foreign key,
// CHECK and trigger in force, a second run writes nothing, every persona signs in as the person it names, and the
// guard keeps the seed off any database with a person outside the seed's domain. Then the content tier, sealed with
// a test KEK, applies on top and opens with the platform's own key ring, and each loop stands mid-way.
import { env } from 'cloudflare:test';
import { contentKeys, importKeks, keyRing, open } from '@pms/platform/crypto/content';
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import type { IsoInstant } from '@pms/platform/time';
import { readCompanySettingsRow } from '@pms/programme';
import { beforeAll, describe, expect, it } from 'vitest';
import { d1DataKeyStore } from '../../packages/platform/crypto/dal/data-key.ts';
import { applyMigrations } from '../test-migrations.ts';
import { buildSeed, type Seed } from './build.ts';
import { PERSONAS, SEED_EMAIL_DOMAIN } from './personas.ts';
import { currentKek, seedSealer } from './seal.ts';
import { SYNTHETIC_ONLY_GUARD, seedSql, tierStatements } from './sql.ts';

// Vite reads the definitions, as config:check reads them from disk
const sources = Object.entries(import.meta.glob<string>('../../config/**/*.yaml', { query: '?raw', import: 'default', eager: true })).map(
  ([path, text]) => ({ path: path.replace(/^(\.\.\/)+/, ''), text }),
);
/** A test KEK: 32 bytes 0…31, base64url. Not a secret. */
const TEST_KEK = { CONTENT_KEK_V1: 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8', KEK_CURRENT: '1' };
const AT = '2026-12-01T03:30:00.000Z';

let seed: Seed;
let plain: string[];

async function contentFile(secrets: Record<string, string>): Promise<string[]> {
  const kek = currentKek(secrets);
  if (!kek) throw new Error('no KEK');
  const sealer = await seedSealer(kek, seed.ops, 4, AT);
  return [SYNTHETIC_ONLY_GUARD, ...sealer.header, ...(await tierStatements(seed.ops, 'content', sealer.seal))];
}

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
  seed = await buildSeed({ sources });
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
