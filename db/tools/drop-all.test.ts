// The wipe's SQL: triggers first, ring columns emptied, children before parents, D1's own objects left alone, a bad
// name refused, and the file valid one statement at a time with foreign keys on (how D1 runs a remote file).
import { describe, expect, it } from 'vitest';
import { dropAllSql, objectsFromJson, tableShape, userTables, type SqliteMasterRow } from './drop-all.mjs';

// node:sqlite is Node's own SQLite (Node 24, as CI runs). This file sits in the worker tsconfig, which has no Node
// types, so the module is loaded by name and given the little shape the tests use.
interface DatabaseSync {
  exec(sql: string): void;
  prepare(sql: string): { all(): unknown[] };
}
const NODE_SQLITE: string = 'node:sqlite';
const { DatabaseSync } = (await import(NODE_SQLITE)) as { DatabaseSync: new (path: string) => DatabaseSync };

const table = (name: string, sql = `CREATE TABLE ${name} (id text primary key)`): SqliteMasterRow => ({ type: 'table', name, tbl_name: name, sql });
const trigger = (name: string, on: string): SqliteMasterRow => ({ type: 'trigger', name, tbl_name: on, sql: `CREATE TRIGGER ${name} BEFORE DELETE ON ${on} BEGIN SELECT RAISE(ABORT, 'append-only'); END` });
const lines = (objects: SqliteMasterRow[]): string[] => dropAllSql(objects).trimEnd().split('\n');
const dropped = (out: string[]): string[] => out.filter((l) => l.startsWith('DROP TABLE')).map((l) => l.replace(/^DROP TABLE IF EXISTS "(.*)";$/, '$1'));

// The real schema's three rings (migrations 0000-0002), cut down to their keys, plus an append-only trigger.
const RING_SCHEMA = [
  'CREATE TABLE `person` (`id` text PRIMARY KEY NOT NULL)',
  'CREATE TABLE `programme` (`id` text PRIMARY KEY NOT NULL, `current_version_id` text, FOREIGN KEY (`current_version_id`) REFERENCES `programme_version`(`id`) ON UPDATE no action ON DELETE no action)',
  'CREATE TABLE `programme_version` (`id` text PRIMARY KEY NOT NULL, `programme_id` text NOT NULL, `parent_version_id` text, `author_id` text NOT NULL, FOREIGN KEY (`programme_id`) REFERENCES `programme`(`id`), FOREIGN KEY (`parent_version_id`) REFERENCES `programme_version`(`id`), FOREIGN KEY (`author_id`) REFERENCES `person`(`id`))',
  'CREATE TABLE `assignment` (`id` text PRIMARY KEY NOT NULL, `programme_id` text NOT NULL REFERENCES `programme`(`id`), `outcome_id` text REFERENCES `outcome`(`id`), `record_id` text, CONSTRAINT `assignment_record_fk` FOREIGN KEY (`record_id`) REFERENCES `record`(`id`))',
  'CREATE TABLE `outcome` (`id` text PRIMARY KEY NOT NULL, `assignment_id` text REFERENCES `assignment`(`id`), `note` text CHECK (`note` IS NOT NULL OR 1))',
  'CREATE TABLE `record` (`id` text PRIMARY KEY NOT NULL, `assignment_id` text REFERENCES `assignment`(`id`), `outcome_id` text REFERENCES `outcome`(`id`), `programme_version_id` text NOT NULL REFERENCES `programme_version`(`id`))',
  "CREATE TRIGGER `trg_record_append_only` BEFORE DELETE ON `record` BEGIN SELECT RAISE(ABORT, 'append-only'); END",
];
const RING_ROWS = [
  "INSERT INTO person VALUES ('p1')",
  "INSERT INTO programme VALUES ('g1', NULL)",
  "INSERT INTO programme_version VALUES ('v1', 'g1', NULL, 'p1'), ('v2', 'g1', 'v1', 'p1')",
  "UPDATE programme SET current_version_id = 'v2'",
  "INSERT INTO assignment VALUES ('a1', 'g1', NULL, NULL)",
  "INSERT INTO outcome VALUES ('o1', 'a1', 'x')",
  "INSERT INTO record VALUES ('r1', 'a1', 'o1', 'v2')",
  "UPDATE assignment SET outcome_id = 'o1', record_id = 'r1'",
];

/** A database with the ring schema and rows that close every ring, foreign keys on. */
function ringDatabase(): { db: DatabaseSync; objects: SqliteMasterRow[] } {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const s of RING_SCHEMA) db.exec(s);
  for (const s of RING_ROWS) db.exec(s);
  const objects = db.prepare('SELECT type, name, tbl_name, sql FROM sqlite_master').all() as unknown as SqliteMasterRow[];
  return { db, objects };
}

/** Runs each line as its own statement (its own transaction), as D1 does with a remote file. */
const runEach = (db: DatabaseSync, sql: string[]): void => {
  for (const s of sql) db.exec(s);
};

describe('drop-all', () => {
  it('drops every trigger first, then views, then tables, with no pragma D1 would ignore', () => {
    const out = lines([table('person'), trigger('trg_b', 'person'), { type: 'view', name: 'v_people', sql: 'CREATE VIEW v_people AS SELECT 1' }, trigger('trg_a', 'person')]);
    expect(out).toEqual([
      'DROP TRIGGER IF EXISTS "trg_a";',
      'DROP TRIGGER IF EXISTS "trg_b";',
      'DROP VIEW IF EXISTS "v_people";',
      'DROP TABLE IF EXISTS "person";',
    ]);
  });

  it('drops children before parents, with quoted and unquoted references, however the listing is ordered', () => {
    const order = dropped(lines([
      table('goal', 'CREATE TABLE `goal` (id text, owner text REFERENCES `person`(`id`), cycle text, FOREIGN KEY (cycle) REFERENCES "cycle"("id"))'),
      table('person'),
      table('cycle', 'CREATE TABLE cycle (id text, programme text REFERENCES programme (id))'),
      table('programme'),
      table('evidence', 'CREATE TABLE evidence (id text, goal text REFERENCES [goal](id), who text REFERENCES person(id))'),
    ]));
    const before = (child: string, parent: string) => expect(order.indexOf(child), `${child} before ${parent}`).toBeLessThan(order.indexOf(parent));
    before('evidence', 'goal');
    before('evidence', 'person');
    before('goal', 'person');
    before('goal', 'cycle');
    before('cycle', 'programme');
    expect(order).toHaveLength(5);
  });

  it('leaves sqlite_ and _cf_ objects alone and drops d1_migrations and a table that references itself', () => {
    const out = dropAllSql([
      table('sqlite_sequence', 'CREATE TABLE sqlite_sequence(name,seq)'),
      table('_cf_KV', 'CREATE TABLE _cf_KV (key text)'),
      trigger('sqlite_trg', 'x'),
      table('d1_migrations'),
      table('org_unit', 'CREATE TABLE org_unit (id text, parent text REFERENCES org_unit(id))'),
      { type: 'index', name: 'ix_org_unit', tbl_name: 'org_unit', sql: 'CREATE INDEX ix_org_unit ON org_unit(parent)' },
    ]);
    expect(out).not.toMatch(/sqlite_|_cf_|INDEX|UPDATE/);
    expect(out).toContain('DROP TABLE IF EXISTS "d1_migrations";');
    expect(out).toContain('DROP TABLE IF EXISTS "org_unit";');
  });

  it('empties the nullable columns of a ring first, then drops it children first, and leaves tables outside rings alone', () => {
    const out = lines([
      table('b', 'CREATE TABLE b (id text primary key, a_id text NOT NULL REFERENCES a(id))'),
      table('a', 'CREATE TABLE a (id text primary key, b_id text REFERENCES b(id))'),
      table('c', 'CREATE TABLE c (id text primary key, a_id text NOT NULL REFERENCES a(id))'),
      table('z'),
    ]);
    expect(out).toEqual([
      'UPDATE "a" SET "b_id" = NULL;',
      'DROP TABLE IF EXISTS "b";',
      'DROP TABLE IF EXISTS "c";',
      'DROP TABLE IF EXISTS "z";',
      'DROP TABLE IF EXISTS "a";',
    ]);
  });

  it('refuses a ring held together by NOT NULL columns only, rather than write a file that would fail half way', () => {
    expect(() => dropAllSql([
      table('a', 'CREATE TABLE a (id text primary key, b_id text NOT NULL REFERENCES b(id))'),
      table('b', 'CREATE TABLE b (a_id text, CONSTRAINT b_a PRIMARY KEY (a_id), FOREIGN KEY (a_id) REFERENCES a(id))'),
      table('free'),
    ])).toThrow(/no safe drop order.*: a, b$/);
  });

  it('reads foreign keys and NOT NULL from each form a CREATE TABLE can take', () => {
    const shape = tableShape(
      'CREATE TABLE "t" ("id" text PRIMARY KEY NOT NULL, `check_in` text REFERENCES `day`(`id`), [who] text NOT NULL REFERENCES person (id), ' +
        "note text CHECK (note IS NOT NULL OR note = 'NOT NULL, REFERENCES x(y)'), a text, b text, " +
        'CONSTRAINT "t_pair" FOREIGN KEY ("a", "b") REFERENCES "pair"("x", "y"), PRIMARY KEY (a), UNIQUE (b), CHECK (b IS NOT NULL))',
    );
    expect(shape.foreignKeys).toEqual([
      { columns: ['check_in'], parent: 'day' },
      { columns: ['who'], parent: 'person' },
      { columns: ['a', 'b'], parent: 'pair' },
    ]);
    expect([...shape.notNull].sort()).toEqual(['a', 'id', 'who']);
  });

  it('runs on closed rings one statement at a time with foreign keys on, as D1 runs a remote file, and leaves no table', () => {
    const { db, objects } = ringDatabase();
    const sql = lines(objects);
    expect(sql.filter((l) => l.startsWith('UPDATE'))).toEqual([
      'UPDATE "assignment" SET "outcome_id" = NULL, "record_id" = NULL;',
      'UPDATE "outcome" SET "assignment_id" = NULL;',
      'UPDATE "programme" SET "current_version_id" = NULL;',
      'UPDATE "record" SET "assignment_id" = NULL, "outcome_id" = NULL;',
    ]);
    runEach(db, sql);
    const left = db.prepare("SELECT name FROM sqlite_master WHERE type IN ('table', 'trigger')").all();
    expect(left).toEqual([]);
  });

  it('without the ring breaks the same statements fail on a foreign key, so the test above proves the breaks', () => {
    const { db, objects } = ringDatabase();
    const withoutBreaks = lines(objects).filter((l) => !l.startsWith('UPDATE'));
    expect(() => runEach(db, withoutBreaks)).toThrow(/FOREIGN KEY constraint failed/);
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
