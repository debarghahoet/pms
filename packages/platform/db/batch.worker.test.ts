// runBatch, readBatch, guards and chunkInsert against a local D1 (08 §5.0, §14.4, §14.5 "Batches").
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { AppError } from '../errors/index.ts';
import { uuid } from '../ids/index.ts';
import { Budget, REQUEST_LIMITS } from '../quota/index.ts';
import { type BatchContext, type BatchPlan, chunkInsert, guardExists, prepare, readBatch, runBatch, WINDOW_CLOSED_GUARD } from './index.ts';
import { createTestSchema, rowCounts } from './test-schema.ts';

const db = env.DB;

beforeAll(async () => {
  await createTestSchema(db);
});

async function failure(p: Promise<unknown>): Promise<AppError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof AppError) return e;
    throw e;
  }
  throw new Error('expected a failure');
}

async function seedWidget(state: 'draft' | 'submitted' = 'draft'): Promise<string> {
  const id = uuid();
  await prepare(db, 'INSERT INTO widget (id, state) VALUES (:id, :state)', { id, state }).run();
  return id;
}

const ctxFor = (idem?: { actorRef: string; key: string }): BatchContext => ({ budget: new Budget(REQUEST_LIMITS), ...(idem ? { idem } : {}) });

/** The §5.0 template: guard → version bump → audit → outbox, then a read of the result. */
function submitPlan(id: string, expected: number, dedupeKey: string | null): BatchPlan {
  return {
    guard: guardExists(db, 'not_draft', "SELECT 1 FROM widget WHERE id = :id AND state = 'draft'", { id }),
    versionBump: {
      stmt: prepare(db, "UPDATE widget SET state = 'submitted', version = :expected + 1 WHERE id = :id", { id, expected }),
      table: 'widget',
      id,
      expected,
    },
    changes: [],
    audit: [prepare(db, "INSERT INTO audit_event (action, dedupe_key) VALUES ('widget.submit', :dedupe)", { dedupe: dedupeKey })],
    outbox: [prepare(db, 'INSERT INTO notification (id, natural_key) VALUES (:nid, :nk) ON CONFLICT DO NOTHING', { nid: uuid(), nk: `submitted:${id}` })],
    reads: [prepare(db, 'SELECT state, version FROM widget WHERE id = :id', { id })],
  };
}

describe('runBatch commits a plan as one transaction', () => {
  it('runs guard, bump, audit and outbox in order, and its reads see the writes', async () => {
    const id = await seedWidget();
    const ctx = ctxFor();
    const out = await runBatch(db, submitPlan(id, 1, null), ctx);
    expect(out.replayed).toBe(false);
    if (out.replayed) return;
    expect(out.results).toHaveLength(5);
    expect(out.results.map((r) => r.meta.changes)).toEqual([0, 1, 1, 1, 0]);
    expect(out.reads[0]?.results).toEqual([{ state: 'submitted', version: 2 }]);
    expect(ctx.budget.usage().q).toBe(1);
    expect(ctx.budget.usage().rw).toBeGreaterThanOrEqual(3);
  });

  it('a failed guard changes nothing and names the guard (CONFLICT_STATE)', async () => {
    const id = await seedWidget('submitted');
    const before = await rowCounts(db);
    const err = await failure(runBatch(db, submitPlan(id, 1, null), ctxFor()));
    expect(err.code).toBe('CONFLICT_STATE');
    expect(err.details).toEqual({ guard: 'not_draft' });
    expect(await rowCounts(db)).toEqual(before);
  });

  it('the window_closed guard answers WINDOW_CLOSED', async () => {
    const plan: BatchPlan = {
      guard: guardExists(db, WINDOW_CLOSED_GUARD, 'SELECT 1 WHERE :now < :closes', { now: '2027-01-05T00:00:00.000Z', closes: '2027-01-04T18:29:59.999Z' }),
      changes: [],
      audit: [prepare(db, "INSERT INTO audit_event (action) VALUES ('window.write')")],
      outbox: [],
    };
    expect((await failure(runBatch(db, plan, ctxFor()))).code).toBe('WINDOW_CLOSED');
  });

  it('a stale version changes nothing (CONFLICT_STALE)', async () => {
    const id = await seedWidget();
    const before = await rowCounts(db);
    const err = await failure(runBatch(db, submitPlan(id, 7, null), ctxFor()));
    expect(err.code).toBe('CONFLICT_STALE');
    expect(await rowCounts(db)).toEqual(before);
    expect(await prepare(db, 'SELECT version FROM widget WHERE id = :id', { id }).first('version')).toBe(1);
  });

  it('an injected failure in the middle rolls everything back (INTERNAL)', async () => {
    const id = await seedWidget();
    const before = await rowCounts(db);
    const plan: BatchPlan = {
      ...submitPlan(id, 1, null),
      changes: [prepare(db, "INSERT INTO widget (id, state) VALUES (:x, 'not-a-state')", { x: uuid() })],
    };
    const err = await failure(runBatch(db, plan, ctxFor()));
    expect(err.code).toBe('INTERNAL');
    expect(err.reason).toBe('d1:SQLITE_CONSTRAINT');
    expect(await rowCounts(db)).toEqual(before);
  });

  it('a natural key that exists is CONFLICT_DUPLICATE without an Idempotency-Key', async () => {
    const widgetId = await seedWidget();
    const plan = (): BatchPlan => ({
      changes: [prepare(db, "INSERT INTO widget_item (widget_id, seq, label) VALUES (:w, 1, 'first')", { w: widgetId })],
      audit: [prepare(db, "INSERT INTO audit_event (action) VALUES ('item.add')")],
      outbox: [],
    });
    await runBatch(db, plan(), ctxFor());
    const err = await failure(runBatch(db, plan(), ctxFor()));
    expect(err.code).toBe('CONFLICT_DUPLICATE');
    expect(err.reason).toBe('unique:widget_item.widget_id, widget_item.seq');
  });
});

describe('runBatch replays a retried write (LL-04, §14.4)', () => {
  const actorRef = 'pr_actor_1';

  it('a retry after a committed submit fails at the guard and is answered as a replay', async () => {
    const id = await seedWidget();
    const idem = { actorRef, key: uuid() };
    const first = await runBatch(db, submitPlan(id, 1, `idem:${actorRef}:${idem.key}`), ctxFor(idem));
    expect(first.replayed).toBe(false);
    const before = await rowCounts(db);
    const ctx = ctxFor(idem);
    expect(await runBatch(db, submitPlan(id, 1, `idem:${actorRef}:${idem.key}`), ctx)).toEqual({ replayed: true });
    expect(await rowCounts(db)).toEqual(before);
    expect(ctx.budget.usage().q).toBe(2); // the batch and the dedupe lookup
  });

  it('an insert-only retry fails on the change’s natural key first, and is still a replay', async () => {
    const widgetId = await seedWidget();
    const idem = { actorRef, key: uuid() };
    const plan = (): BatchPlan => ({
      changes: [prepare(db, "INSERT INTO widget_item (widget_id, seq, label) VALUES (:w, 1, 'first')", { w: widgetId })],
      audit: [prepare(db, "INSERT INTO audit_event (action, dedupe_key) VALUES ('item.add', :d)", { d: `idem:${actorRef}:${idem.key}` })],
      outbox: [],
    });
    expect((await runBatch(db, plan(), ctxFor(idem))).replayed).toBe(false);
    expect(await runBatch(db, plan(), ctxFor(idem))).toEqual({ replayed: true });
  });

  it('a retry whose earlier stale attempt never committed is a replay only once it has committed', async () => {
    const id = await seedWidget();
    const idem = { actorRef, key: uuid() };
    const dedupe = `idem:${actorRef}:${idem.key}`;
    expect((await failure(runBatch(db, submitPlan(id, 5, dedupe), ctxFor(idem)))).code).toBe('CONFLICT_STALE');
    expect((await runBatch(db, submitPlan(id, 1, dedupe), ctxFor(idem))).replayed).toBe(false);
    expect(await runBatch(db, submitPlan(id, 5, dedupe), ctxFor(idem))).toEqual({ replayed: true });
  });

  it('the same key from another actor is not a replay', async () => {
    const id = await seedWidget();
    const key = uuid();
    await runBatch(db, submitPlan(id, 1, `idem:${actorRef}:${key}`), ctxFor({ actorRef, key }));
    const other = { actorRef: 'pr_actor_2', key };
    const err = await failure(runBatch(db, submitPlan(id, 1, `idem:pr_actor_2:${key}`), ctxFor(other)));
    expect(err.code).toBe('CONFLICT_STATE');
  });
});

describe('runBatch refuses plans that break LL-01', () => {
  it('refuses a plan with no writes', async () => {
    expect((await failure(runBatch(db, { changes: [], audit: [], outbox: [] }, ctxFor()))).reason).toBe('batch_without_writes');
  });

  it('refuses an audited write without an audit row or with a malformed key', async () => {
    const plan: BatchPlan = { changes: [prepare(db, "INSERT INTO widget (id, state) VALUES (:id, 'draft')", { id: uuid() })], audit: [], outbox: [] };
    expect((await failure(runBatch(db, plan, ctxFor({ actorRef: 'pr_a', key: uuid() })))).reason).toBe('idempotent_write_without_audit');
    const audited = { ...plan, audit: [prepare(db, "INSERT INTO audit_event (action) VALUES ('x')")] };
    const err = await failure(runBatch(db, audited, ctxFor({ actorRef: 'pr_a', key: 'not-a-uuid' })));
    expect(err.code).toBe('VALIDATION_FAILED');
    expect((await failure(runBatch(db, audited, ctxFor({ actorRef: '', key: uuid() })))).reason).toBe('idempotency_actor_missing');
  });

  it('reports a guard hidden among the changes as a bug', async () => {
    const plan: BatchPlan = {
      changes: [guardExists(db, 'hidden', 'SELECT 1 WHERE 0').stmt],
      audit: [prepare(db, "INSERT INTO audit_event (action) VALUES ('x')")],
      outbox: [],
    };
    expect((await failure(runBatch(db, plan, ctxFor()))).reason).toBe('guard_outside_plan');
  });

  it('fails loudly when the version bump matched no row', async () => {
    const missing = uuid();
    const plan: BatchPlan = {
      versionBump: { stmt: prepare(db, "UPDATE widget SET state = 'submitted', version = 2 WHERE id = :id", { id: missing }), table: 'widget', id: missing, expected: 1 },
      changes: [],
      audit: [prepare(db, "INSERT INTO audit_event (action) VALUES ('ghost')")],
      outbox: [],
    };
    expect((await failure(runBatch(db, plan, ctxFor()))).reason).toBe('version_bump_missed');
  });

  it('refuses before running when the query budget is spent', async () => {
    const before = await rowCounts(db);
    const ctx = { budget: new Budget({ queries: 0, subrequests: 0 }) };
    const plan: BatchPlan = { changes: [prepare(db, "INSERT INTO widget (id, state) VALUES (:id, 'draft')", { id: uuid() })], audit: [], outbox: [] };
    expect((await failure(runBatch(db, plan, ctx))).reason).toBe('query_budget_exceeded');
    expect(await rowCounts(db)).toEqual(before);
  });
});

describe('chunkInsert and readBatch against D1', () => {
  it('inserts 250 rows of 3 columns in one batch, then skips them on a re-run', async () => {
    const widgetId = await seedWidget();
    const rows = Array.from({ length: 250 }, (_, i) => [widgetId, i, `label ${i}`]);
    const stmts = chunkInsert(db, 'widget_item', ['widget_id', 'seq', 'label'], rows);
    expect(stmts).toHaveLength(8); // 33 rows (99 binds) per statement
    await runBatch(db, { changes: stmts, audit: [], outbox: [] }, ctxFor());
    const again = await runBatch(db, { changes: chunkInsert(db, 'widget_item', ['widget_id', 'seq', 'label'], rows, { onConflictDoNothing: true }), audit: [], outbox: [] }, ctxFor());
    expect(again.replayed).toBe(false);
    if (!again.replayed) expect(again.results.reduce((n, r) => n + r.meta.changes, 0)).toBe(0);
    const budget = new Budget(REQUEST_LIMITS);
    const [count, last] = await readBatch(
      db,
      [
        prepare(db, 'SELECT count(*) AS n FROM widget_item WHERE widget_id = :w', { w: widgetId }),
        prepare(db, 'SELECT label FROM widget_item WHERE widget_id = :w AND seq = 249', { w: widgetId }),
      ],
      budget,
    );
    expect(count?.results).toEqual([{ n: 250 }]);
    expect(last?.results).toEqual([{ label: 'label 249' }]);
    expect(budget.usage().q).toBe(1);
    expect(budget.usage().rr).toBeGreaterThan(0);
  });
});
