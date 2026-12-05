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

  it("hold 08 §A1.10's counts: 81 tables, 46 version triggers, 30 rule triggers, 108 named indexes", () => {
    // A re-snapshot can't silently change the totals: a table or index 08 doesn't list fails here first.
    expect(expected.counts).toMatchObject({ tables: 81, versionTriggers: 46, ruleTriggers: 30, namedIndexes: 108 });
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
