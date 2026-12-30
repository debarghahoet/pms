// db/migrations on an empty local D1 (08 §13.1): the result matches db/expected-schema.json, which is how
// CI fails when the two differ, and the structural rules of 08 §3 hold.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import expectedJson from './expected-schema.json';
import { buildExpected, diffSchema, type ExpectedSchema, SCHEMA_QUERY, type SchemaRow } from './expected-schema.ts';
import { versionTriggerName, versionTriggerSql } from './migrations.ts';
import { WITHOUT_ROWID } from './schema/index.ts';
import { applyMigrations, MIGRATIONS } from './test-migrations.ts';

const expected = expectedJson as ExpectedSchema;

async function actualSchema(): Promise<ExpectedSchema> {
  const { results } = await env.DB.prepare(SCHEMA_QUERY).all<SchemaRow>();
  return buildExpected(results);
}

beforeAll(() => applyMigrations(env.DB));

describe('db/migrations on an empty D1', () => {
  it('match db/expected-schema.json (run `npm run db:snapshot` after a schema change)', async () => {
    expect(diffSchema(expected, await actualSchema())).toEqual([]);
  });

  it("hold 08 §A1.10's counts plus the workspace's and the pilot's: 114 tables, 57 version triggers, 32 rule triggers, 154 named indexes", () => {
    // A re-snapshot can't silently change the totals: a table or index nobody listed fails here first. 08 §A1.10 has
    // 81 tables and 108 named indexes; migration 0004 adds the 18 `ws_` tables with 30 (no version column, no trigger); migration 0005 adds the goal index of `ws_target`; migrations 0006 and 0007 add the pilot's 3 `pilot_` tables with 4 named indexes and their version triggers; 0008 and 0009 add the period tables `pilot_kpi_rating` and `pilot_department_period`, a period on `pilot_kpi`, and drop the manager's columns of `pilot_kpi_month`; 0010 and 0011 rebuild `pilot_kpi_month` and `pilot_self_feedback` so a note or a self feedback needs no level, and re-create their version triggers (the counts stay the same); 0012 and 0013 add the org tree's `pilot_keka_event`, `pilot_org_override`, `pilot_position` and `pilot_position_assignment` with their version triggers; 0014 and 0015 add `pilot_sf_question` (the self feedback questions, decision P10) with 1 named index and its version trigger; 0016 and 0017 add the notifications' `pilot_notification` (3 named indexes) and `pilot_setting` with their version triggers, and a check-in cadence on `pilot_kpi` and `pilot_department_period` (added columns, no rebuild); 0019 adds the PMS employee ID (a column and unique index on `person`, its one-row counter and two rule triggers) and `pilot_keka_mismatch` (1 named index).
    expect(expected.counts).toMatchObject({ tables: 114, versionTriggers: 57, ruleTriggers: 32, namedIndexes: 154 });
    expect(expected.tables.filter((t) => t.name.startsWith('ws_'))).toHaveLength(18);
    expect(expected.tables.filter((t) => t.name.startsWith('pilot_')).map((t) => t.name)).toEqual(['pilot_department_period', 'pilot_keka_event', 'pilot_keka_mismatch', 'pilot_kpi', 'pilot_kpi_month', 'pilot_kpi_rating', 'pilot_notification', 'pilot_org_override', 'pilot_position', 'pilot_position_assignment', 'pilot_self_feedback', 'pilot_setting', 'pilot_sf_question', 'pilot_signin_problem']);
  });

  it('start an empty database with the workspace defaults and in normal mode (migration 0004)', async () => {
    const settings = await env.DB.prepare('SELECT key, json_array_length(value_json) AS n FROM ws_setting ORDER BY key').all();
    expect(settings.results).toEqual([
      { key: 'feedback_questions', n: 6 },
      { key: 'grade_scale', n: 5 },
      { key: 'review_questions', n: 4 },
    ]);
    // every grade has a performance band, and the expected shares are whole percents that add up to 100
    const grades = await env.DB.prepare(
      `SELECT json_extract(g.value, '$.key') AS key, json_extract(g.value, '$.band') AS band, json_extract(g.value, '$.expectedShare') AS share
         FROM ws_setting s, json_each(s.value_json) g WHERE s.key = 'grade_scale' ORDER BY g.key`,
    ).all<{ key: string; band: string; share: number }>();
    expect(grades.results.map((g) => g.band)).toEqual(['high', 'high', 'medium', 'low', 'low']);
    expect(grades.results.reduce((sum, g) => sum + g.share, 0)).toBe(100);
    expect((await env.DB.prepare('SELECT id, mode FROM access_mode').all()).results).toEqual([{ id: 1, mode: 'normal' }]);
    expect((await env.DB.prepare('SELECT id, writes_frozen FROM maintenance_mode').all()).results).toEqual([{ id: 1, writes_frozen: 0 }]);
  });

  it("enforce the wider workspace schema's limits (preferences, view-as, comments, change log, objectives, reviews)", async () => {
    const T = '2026-01-01T00:00:00.000Z';
    const person = (id: string) =>
      env.DB.prepare(
        `INSERT INTO person (id, work_email, display_name, employment_type, joined_on, status, suspended, created_via, created_at, updated_at)
         VALUES (?1, ?2, ?3, 'employee', '2025-01-01', 'active', 0, 'hr', ?4, ?4)`,
      ).bind(id, `${id}@synthetic.example`, `Person ${id}`, T);
    await env.DB.batch([person('schema-a'), person('schema-b')]);
    const refused = async (sql: string, ...binds: unknown[]): Promise<boolean> => {
      try {
        await env.DB.prepare(sql).bind(...binds).run();
        return false;
      } catch {
        return true;
      }
    };
    const pref = 'INSERT INTO ws_pref (person_id, key, value_json, updated_at) VALUES (?1, ?2, ?3, ?4)';
    expect(await refused(pref, 'schema-a', 'density', '"compact"', T)).toBe(false);
    expect(await refused(pref, 'schema-a', 'density', '"compact"', T)).toBe(true); // one row per (person, key)
    expect(await refused(pref, 'schema-a', 'k'.repeat(61), '1', T)).toBe(true);
    expect(await refused(pref, 'schema-a', 'broken', '{not json', T)).toBe(true);

    const view = 'INSERT INTO ws_view_as (session_id_hash, admin_person_id, target_person_id, reason, started_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)';
    expect(await refused(view, 'h1', 'schema-a', 'schema-b', 'Support request 1', T, '2026-01-01T00:30:00.000Z')).toBe(false);
    expect(await refused(view, 'h2', 'schema-a', 'schema-a', 'Support request 1', T, '2026-01-01T00:30:00.000Z')).toBe(true); // not oneself
    expect(await refused(view, 'h3', 'schema-a', 'schema-b', 'four', T, '2026-01-01T00:30:00.000Z')).toBe(true); // reason 5 to 300
    expect(await refused(view, 'h4', 'schema-a', 'schema-b', 'x'.repeat(301), T, '2026-01-01T00:30:00.000Z')).toBe(true);
    expect(await refused(view, 'h5', 'schema-a', 'schema-b', 'Support request 1', T, T)).toBe(true); // must expire later

    const comment = 'INSERT INTO ws_comment (id, entity_kind, entity_id, author_person_id, body, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)';
    expect(await refused(comment, 'c1', 'objective', 'o1', 'schema-a', 'A note', T)).toBe(false);
    expect(await refused(comment, 'c2', 'objective', 'o1', 'schema-a', '', T)).toBe(true);
    expect(await refused(comment, 'c3', 'objective', 'o1', 'schema-a', 'x'.repeat(2001), T)).toBe(true);
    expect(await refused(comment, 'c4', 'meeting', 'o1', 'schema-a', 'A note', T)).toBe(true); // objectives only for now

    const log = 'INSERT INTO ws_activity (id, entity_kind, entity_id, actor_person_id, action, summary, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)';
    expect(await refused(log, 'l1', 'objective', 'o1', 'schema-a', 'created', 'Created the objective', T)).toBe(false);
    expect(await refused(log, 'l2', 'objective', 'o1', 'schema-a', '', 'x', T)).toBe(true);
    expect(await refused(log, 'l3', 'objective', 'o1', 'schema-a', 'created', 'x'.repeat(301), T)).toBe(true);

    const objective = (weight: number, approval: string, note: string | null) =>
      refused(
        `INSERT INTO ws_objective (id, level, owner_person_id, created_by_person_id, title, period_key, period_from, period_to, weight, approval_state, decision_note, created_at, updated_at)
         VALUES (?1, 'individual', 'schema-a', 'schema-a', 'Title', '2026-Q1', '2026-01-01', '2026-03-31', ?2, ?3, ?4, ?5, ?5)`,
        `o-${weight}-${approval}-${note?.length ?? 0}`, weight, approval, note, T,
      );
    expect(await objective(100, 'submitted', 'x'.repeat(500))).toBe(false);
    expect(await objective(101, 'not_required', null)).toBe(true);
    expect(await objective(-1, 'not_required', null)).toBe(true);
    expect(await objective(0, 'pending', null)).toBe(true);
    expect(await objective(0, 'approved', 'x'.repeat(501))).toBe(true);
  });

  it('hold one statement between breakpoints, so the files split without parsing SQL', () => {
    for (const m of MIGRATIONS) {
      for (const q of m.queries) {
        const stmt = q.replace(/^(\s*--.*\n)+/, '').trim();
        if (stmt.startsWith('CREATE TRIGGER')) {
          expect(stmt.match(/CREATE TRIGGER/g)?.length, `${m.name}: ${stmt.slice(0, 60)}`).toBe(1);
          expect(stmt.endsWith('END;'), `${m.name}: ${stmt.slice(0, 60)}`).toBe(true);
        } else {
          expect(stmt.match(/;/g)?.length ?? 0, `${m.name}: ${stmt.slice(0, 60)}`).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('mark exactly the tables db/schema declares WITHOUT ROWID', async () => {
    const marked = (await actualSchema()).tables.filter((t) => t.withoutRowid).map((t) => t.name);
    expect(marked).toEqual([...WITHOUT_ROWID].sort());
  });

  it('put the generated version trigger on every table with a version column, and nowhere else (LL-02)', async () => {
    const schema = await actualSchema();
    // D1 refuses the pragma_table_info() function (SQLITE_AUTH), so one PRAGMA a table, in one batch.
    const info = await env.DB.batch(schema.tables.map((t) => env.DB.prepare(`PRAGMA table_info(${t.name})`)));
    const versioned = schema.tables
      .filter((_, i) => (info[i]?.results as { name: string }[]).some((c) => c.name === 'version'))
      .map((t) => t.name);
    const triggers = new Map(schema.triggers.map((t) => [t.name, t]));
    for (const name of versioned) {
      expect(triggers.get(versionTriggerName(name))?.sql, name).toBe(versionTriggerSql(name).replace(/;$/, ''));
    }
    const versionTriggerTables = schema.triggers.filter((t) => /^trg_[a-z0-9_]+_version$/.test(t.name)).map((t) => t.table);
    expect(versionTriggerTables.sort()).toEqual(versioned);
  });

  it("default session.via to 'google' and accept only 'google' or 'persona' (§A1.9, §A4.1a)", async () => {
    const at = '2026-12-05T04:30:00.000Z';
    await env.DB.prepare(
      `INSERT INTO person (id, work_email, display_name, employment_type, status, created_via, created_at, updated_at)
       VALUES ('via-p', 'via-p@', 'Tech Engineer 01', 'employee', 'active', 'load', ?1, ?1)`,
    )
      .bind(at)
      .run();
    const insert = (id: string, via?: string) =>
      env.DB.prepare(
        `INSERT INTO session (id_hash, person_id, created_at, last_activity_at, absolute_expires_at, idle_limit_s, privileged,
           ip_prefix, ua_hash${via === undefined ? '' : ', via'})
         VALUES (?1, 'via-p', ?2, ?2, ?2, 1800, 0, '192.0.2.0/24', 'ua'${via === undefined ? '' : ', ?3'})`,
      )
        .bind(...(via === undefined ? [id, at] : [id, at, via]))
        .run();
    await insert('s-default');
    await insert('s-persona', 'persona');
    await expect(insert('s-other', 'password')).rejects.toThrow(/session_via/);
    const { results } = await env.DB.prepare('SELECT id_hash, via FROM session ORDER BY id_hash').all();
    expect(results).toEqual([
      { id_hash: 's-default', via: 'google' },
      { id_hash: 's-persona', via: 'persona' },
    ]);
  });
});
