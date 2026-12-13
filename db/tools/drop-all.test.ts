// The wipe's SQL: triggers first, children before parents, D1's own objects left alone, a bad name refused.
import { describe, expect, it } from 'vitest';
import { dropAllSql, objectsFromJson, userTables, type SqliteMasterRow } from './drop-all.mjs';

const table = (name: string, sql = `CREATE TABLE ${name} (id text primary key)`): SqliteMasterRow => ({ type: 'table', name, tbl_name: name, sql });
const trigger = (name: string, on: string): SqliteMasterRow => ({ type: 'trigger', name, tbl_name: on, sql: `CREATE TRIGGER ${name} BEFORE DELETE ON ${on} BEGIN SELECT RAISE(ABORT, 'append-only'); END` });
const lines = (objects: SqliteMasterRow[]): string[] => dropAllSql(objects).trimEnd().split('\n');

describe('drop-all', () => {
  it('starts with the deferred-foreign-keys pragma and drops every trigger before any view or table', () => {
    const out = lines([table('person'), trigger('trg_b', 'person'), { type: 'view', name: 'v_people', sql: 'CREATE VIEW v_people AS SELECT 1' }, trigger('trg_a', 'person')]);
    expect(out).toEqual([
      'PRAGMA defer_foreign_keys = on;',
      'DROP TRIGGER IF EXISTS "trg_a";',
      'DROP TRIGGER IF EXISTS "trg_b";',
      'DROP VIEW IF EXISTS "v_people";',
      'DROP TABLE IF EXISTS "person";',
    ]);
  });

  it('drops children before parents, with quoted and unquoted references, however the listing is ordered', () => {
    const out = lines([
      table('goal', 'CREATE TABLE `goal` (id text, owner text REFERENCES `person`(`id`), cycle text, FOREIGN KEY (cycle) REFERENCES "cycle"("id"))'),
      table('person'),
      table('cycle', 'CREATE TABLE cycle (id text, programme text REFERENCES programme (id))'),
      table('programme'),
      table('evidence', 'CREATE TABLE evidence (id text, goal text REFERENCES [goal](id), who text REFERENCES person(id))'),
    ]);
    const order = out.filter((l) => l.startsWith('DROP TABLE')).map((l) => l.replace(/^DROP TABLE IF EXISTS "(.*)";$/, '$1'));
    const before = (child: string, parent: string) => expect(order.indexOf(child), `${child} before ${parent}`).toBeLessThan(order.indexOf(parent));
    before('evidence', 'goal');
    before('evidence', 'person');
    before('goal', 'person');
    before('goal', 'cycle');
    before('cycle', 'programme');
    expect(order).toHaveLength(5);
  });

  it('leaves sqlite_ and _cf_ objects alone and drops d1_migrations and tables a self-reference', () => {
    const out = dropAllSql([
      table('sqlite_sequence', 'CREATE TABLE sqlite_sequence(name,seq)'),
      table('_cf_KV', 'CREATE TABLE _cf_KV (key text)'),
      trigger('sqlite_trg', 'x'),
      table('d1_migrations'),
      table('org_unit', 'CREATE TABLE org_unit (id text, parent text REFERENCES org_unit(id))'),
      { type: 'index', name: 'ix_org_unit', tbl_name: 'org_unit', sql: 'CREATE INDEX ix_org_unit ON org_unit(parent)' },
    ]);
    expect(out).not.toMatch(/sqlite_|_cf_|INDEX/);
    expect(out).toContain('DROP TABLE IF EXISTS "d1_migrations";');
    expect(out).toContain('DROP TABLE IF EXISTS "org_unit";');
  });

  it('on a reference cycle still drops every table, the rest in name order after the free ones', () => {
    const out = lines([
      table('b', 'CREATE TABLE b (a_id text REFERENCES a(id))'),
      table('a', 'CREATE TABLE a (b_id text REFERENCES b(id))'),
      table('c', 'CREATE TABLE c (a_id text REFERENCES a(id))'),
      table('z'),
    ]);
    expect(out.slice(1)).toEqual(['DROP TABLE IF EXISTS "c";', 'DROP TABLE IF EXISTS "z";', 'DROP TABLE IF EXISTS "a";', 'DROP TABLE IF EXISTS "b";']);
  });

  it('refuses a name that is not a plain identifier, for each kind of object', () => {
    expect(() => dropAllSql([table('x"; DROP TABLE person; --')])).toThrow(/refusing table name/);
    expect(() => dropAllSql([trigger('trg-bad', 'person')])).toThrow(/refusing trigger name/);
    expect(() => dropAllSql([{ type: 'view', name: '1view', sql: null }])).toThrow(/refusing view name/);
    expect(() => dropAllSql([table('with space')])).toThrow(/refusing/);
  });

  it('reads the wrangler --json shape, an array of result objects, and lists the user tables', () => {
    const json = [{ results: [table('a'), table('sqlite_sequence'), { type: 'index', name: 'ix', tbl_name: 'a', sql: null }], success: true, meta: {} }];
    const objects = objectsFromJson(json);
    expect(userTables(objects)).toEqual(['a']);
    expect(() => objectsFromJson({ results: [] })).toThrow(/expected the JSON array/);
  });
});
