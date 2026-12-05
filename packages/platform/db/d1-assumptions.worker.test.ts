// Each D1 behaviour the batch platform relies on, stated as one test against local D1 (Miniflare).
// U-numbers are 08 §1.2's; A-numbers are this package's own. The WI-LL-01 spike confirmed U1 to U5
// on remote D1 (docs/spike/WI-LL-01.md); A1 to A9 are for the spike to re-run remotely (08 §14.2).
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { classifyD1Error } from './classify.ts';
import { createTestSchema, rowCounts } from './test-schema.ts';

const db = env.DB;

beforeAll(async () => {
  await createTestSchema(db);
  await db.prepare("INSERT INTO widget (id, state) VALUES ('w1', 'draft')").run();
});

async function batchError(stmts: D1PreparedStatement[]): Promise<Error & { cause?: unknown }> {
  try {
    await db.batch(stmts);
  } catch (e) {
    return e as Error;
  }
  throw new Error('expected the batch to fail');
}

describe('D1 behaviour the batch platform relies on', () => {
  it('U1: RAISE(ABORT, stale) in a trigger aborts the whole batch, and the text says stale', async () => {
    const before = await rowCounts(db);
    const err = await batchError([
      db.prepare("INSERT INTO audit_event (action) VALUES ('u1')"),
      db.prepare("UPDATE widget SET state = 'submitted', version = 9 WHERE id = 'w1'"),
    ]);
    expect(err.message).toMatch(/\bstale\b/);
    expect(classifyD1Error(err).kind).toBe('stale');
    expect(await rowCounts(db)).toEqual(before);
  });

  it('U2: ON CONFLICT (col) WHERE <partial predicate> works with DO NOTHING and DO UPDATE', async () => {
    const upsert = (action: string) =>
      db.prepare(
        "INSERT INTO audit_event (action, dedupe_key) VALUES (?1, 'u2-key') ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO UPDATE SET action = excluded.action",
      ).bind(action);
    await db.batch([upsert('first'), upsert('second')]);
    await db
      .prepare("INSERT INTO audit_event (action, dedupe_key) VALUES ('third', 'u2-key') ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING")
      .run();
    const rows = await db.prepare("SELECT action FROM audit_event WHERE dedupe_key = 'u2-key'").all();
    expect(rows.results).toEqual([{ action: 'second' }]);
  });

  it('U3: a CHECK failure on batch_guard names the constraint guard_failed and rolls back', async () => {
    const before = await rowCounts(db);
    const err = await batchError([
      db.prepare("INSERT INTO audit_event (action) VALUES ('u3')"),
      db.prepare("INSERT INTO batch_guard (code) SELECT 'not_draft' WHERE NOT EXISTS (SELECT 1 FROM widget WHERE id = 'missing')"),
    ]);
    expect(err.message).toContain('CHECK constraint failed: guard_failed');
    expect(classifyD1Error(err).kind).toBe('guard_failed');
    expect(await rowCounts(db)).toEqual(before);
  });

  it('U4: CREATE TABLE accepts CHECK (date(x) IS x) and the instant LIKE pattern, and both enforce', async () => {
    await db
      .prepare(
        "CREATE TABLE u4 (on_date TEXT CHECK (date(on_date) IS on_date), at_instant TEXT CHECK (at_instant LIKE '____-__-__T__:__:__.___Z'))",
      )
      .run();
    await db.prepare("INSERT INTO u4 VALUES ('2027-01-04', '2027-01-04T03:30:00.000Z')").run();
    await expect(db.prepare("INSERT INTO u4 (on_date) VALUES ('2027-02-30')").run()).rejects.toThrow(/CHECK constraint failed/);
    await expect(db.prepare("INSERT INTO u4 (at_instant) VALUES ('2027-01-04 03:30')").run()).rejects.toThrow(/CHECK constraint failed/);
  });

  it('U5: an INSERT ignored by DO NOTHING reports no rows written', async () => {
    const insert = () => db.prepare("INSERT INTO notification (id, natural_key) VALUES (?1, 'u5-key') ON CONFLICT DO NOTHING");
    await insert().bind('n-u5-a').run();
    const ignored = await insert().bind('n-u5-b').run();
    expect(ignored.meta.changes).toBe(0);
    expect(ignored.meta.rows_written).toBe(0);
  });

  it('A1: a failed statement’s error carries SQLite’s text after a D1_ERROR prefix, on the error and its cause', async () => {
    const err = await batchError([db.prepare("INSERT INTO audit_event (action, dedupe_key) VALUES ('a1', 'u2-key')")]);
    expect(err.message).toMatch(/^D1_ERROR: UNIQUE constraint failed: audit_event\.dedupe_key: SQLITE_CONSTRAINT/);
    expect((err.cause as Error).message).toMatch(/^UNIQUE constraint failed: audit_event\.dedupe_key/);
    expect(classifyD1Error(err)).toEqual({ kind: 'idempotent_replay', reason: 'unique:audit_event.dedupe_key' });
  });

  it('A2: a numbered parameter used twice binds one value; booleans bind as 1 and 0', async () => {
    const row = await db.prepare('SELECT ?1 AS a, ?1 AS b, ?2 AS yes, ?3 AS no, ?4 AS empty').bind('x', true, false, null).first();
    expect(row).toEqual({ a: 'x', b: 'x', yes: 1, no: 0, empty: null });
  });

  it('A3: batch results come back one per statement, in order, with per-statement changes', async () => {
    const results = await db.batch([
      db.prepare("INSERT INTO notification (id, natural_key) VALUES ('n-a3-1', 'a3-1')"),
      db.prepare("UPDATE notification SET state = 'sent' WHERE natural_key LIKE 'a3-%'"),
      db.prepare("DELETE FROM notification WHERE natural_key = 'no-such-key'"),
      db.prepare("SELECT state FROM notification WHERE id = 'n-a3-1'"),
    ]);
    expect(results.map((r) => r.meta.changes)).toEqual([1, 1, 0, 0]);
    expect(results[3]?.results).toEqual([{ state: 'sent' }]);
  });

  it('A4: a SELECT later in a batch sees the writes of earlier statements', async () => {
    const results = await db.batch([
      db.prepare("INSERT INTO notification (id, natural_key) VALUES ('n-a4', 'a4')"),
      db.prepare("SELECT count(*) AS n FROM notification WHERE natural_key = 'a4'"),
    ]);
    expect(results[1]?.results).toEqual([{ n: 1 }]);
  });

  it('A5: a bare ON CONFLICT DO NOTHING (chunkInsert) also skips conflicts on a partial unique index', async () => {
    await db.prepare("INSERT INTO audit_event (action, dedupe_key) VALUES ('a5', 'a5-key')").run();
    const r = await db.prepare("INSERT INTO audit_event (action, dedupe_key) VALUES ('a5', 'a5-key'), ('a5', NULL) ON CONFLICT DO NOTHING").run();
    expect(r.meta.changes).toBe(1);
  });

  it('A6: a 100-row VALUES list is not held to the 5-term compound SELECT limit, which does apply to UNION', async () => {
    const sixTerms = Array.from({ length: 6 }, (_, i) => `SELECT ${i}`).join(' UNION ALL ');
    await expect(db.prepare(sixTerms).all()).rejects.toThrow(/too many terms in compound SELECT/);
    const tuples = Array.from({ length: 100 }, (_, i) => `('n-a6-${i}', 'a6-${i}')`).join(', ');
    const r = await db.prepare(`INSERT INTO notification (id, natural_key) VALUES ${tuples}`).run();
    expect(r.meta.changes).toBe(100);
  });

  it('A7: an UPDATE that matches no row succeeds with no changes (why runBatch checks the bump)', async () => {
    const [r] = await db.batch([db.prepare("UPDATE widget SET state = 'submitted', version = 2 WHERE id = 'missing'")]);
    expect(r?.meta.changes).toBe(0);
  });

  it('A8: binding undefined is refused at bind time (the compiler refuses it first)', () => {
    expect(() => db.prepare('SELECT ?1').bind(undefined)).toThrow(/D1_TYPE_ERROR/);
  });

  it('A9: rows_written counts index entries: 3 for a text key plus a partial unique index (as the spike saw remotely)', async () => {
    await db.prepare('CREATE TABLE a9 (id TEXT PRIMARY KEY, k TEXT)').run();
    await db.prepare('CREATE UNIQUE INDEX ux_a9 ON a9(k) WHERE k IS NOT NULL').run();
    const r = await db.prepare("INSERT INTO a9 VALUES ('a', 'b')").run();
    expect(r.meta.rows_written).toBe(3);
  });
});
