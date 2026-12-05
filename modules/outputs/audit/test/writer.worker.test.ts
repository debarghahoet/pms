// The audit writer inside real batches against a local D1 (08 §5.0, §3.12, LL-01, LL-04, LL-27, D71).
import { env } from 'cloudflare:test';
import { type BatchContext, type BatchPlan, guardExists, type Idempotency, idemDedupeKey, prepare, runBatch } from '@pms/platform/db';
import { AppError } from '@pms/platform/errors';
import { uuid } from '@pms/platform/ids';
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import type { IsoInstant } from '@pms/platform/time';
import { beforeAll, describe, expect, it } from 'vitest';
import { type AuditEvent, auditInsert, auditWrite } from '../index.ts';
import { auditRows, createAuditTestSchema } from './schema.ts';

const db = env.DB;
const AT = '2027-01-12T05:00:00.000Z' as IsoInstant; // 10:30 IST on 12 Jan 2027

beforeAll(async () => {
  await createAuditTestSchema(db);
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

/** A person row and its person_ref, as the batch that creates a person writes them (§A1.2). */
async function seedPerson(): Promise<{ id: string; ref: string }> {
  const id = uuid();
  const ref = uuid();
  await db.batch([
    prepare(db, 'INSERT INTO person (id) VALUES (:id)', { id }),
    prepare(db, 'INSERT INTO person_ref (ref, person_id, created_at) VALUES (:ref, :id, :at)', { ref, id, at: AT }),
  ]);
  return { id, ref };
}

async function seedWidget(): Promise<string> {
  const id = uuid();
  await prepare(db, "INSERT INTO widget (id, state) VALUES (:id, 'draft')", { id }).run();
  return id;
}

async function rowsWhere(column: 'event_id' | 'dedupe_key' | 'request_id', value: string) {
  return (await auditRows(db)).filter((r) => r[column] === value);
}

const ctx = (idem?: Idempotency): BatchContext => ({ budget: new Budget(REQUEST_LIMITS), ...(idem ? { idem } : {}) });

function submitEvent(actorRef: string, subjectId: string, widgetId: string, requestId: string): AuditEvent {
  return {
    at: AT,
    actor: { type: 'person', ref: actorRef },
    context: { requestId, sessionIdHash: 'a'.repeat(64), ipPrefix: '203.0.113.0/24', uaHash: 'b'.repeat(64) },
    action: 'checkin.submit',
    resource: { type: 'record', ids: [widgetId] },
    subjectPersonId: subjectId,
    basis: 'primary_manager',
    details: { fields: ['summary'] },
  };
}

/** §5.0's template: guard → version bump → audit. */
function submitPlan(widgetId: string, auditStmts: BatchPlan['audit']): BatchPlan {
  return {
    guard: guardExists(db, 'not_draft', "SELECT 1 FROM widget WHERE id = :id AND state = 'draft'", { id: widgetId }),
    versionBump: {
      stmt: prepare(db, "UPDATE widget SET state = 'submitted', version = :expected + 1 WHERE id = :id", { id: widgetId, expected: 1 }),
      table: 'widget',
      id: widgetId,
      expected: 1,
    },
    changes: [],
    audit: auditStmts,
    outbox: [],
  };
}

describe('the writer in a write batch (§5.0, LL-01, LL-04)', () => {
  it('commits the event with the change: every column, the subject as a ref, the Idempotency-Key as the dedupe key', async () => {
    const manager = await seedPerson();
    const member = await seedPerson();
    const widgetId = await seedWidget();
    const idem = { actorRef: manager.ref, key: uuid() };
    const requestId = uuid();
    const out = await runBatch(db, submitPlan(widgetId, [auditInsert(db, submitEvent(manager.ref, member.id, widgetId, requestId), { kind: 'idem', idem })]), ctx(idem));
    expect(out.replayed).toBe(false);
    const [row, ...more] = await rowsWhere('request_id', requestId);
    expect(more).toHaveLength(0);
    expect(row).toMatchObject({
      occurred_at: AT,
      actor_type: 'person',
      actor_person_ref: manager.ref,
      on_behalf_of_ref: null,
      session_id_hash: 'a'.repeat(64),
      ip_prefix: '203.0.113.0/24',
      ua_hash: 'b'.repeat(64),
      action: 'checkin.submit',
      resource_type: 'record',
      resource_ids_json: JSON.stringify([widgetId]),
      subject_person_ref: member.ref,
      basis: 'primary_manager',
      decision: 'allow',
      details_json: '{"fields":["summary"]}',
      dedupe_key: idemDedupeKey(idem),
    });
  });

  it('a retry with the same Idempotency-Key is answered as a replay and leaves one event', async () => {
    const manager = await seedPerson();
    const member = await seedPerson();
    const widgetId = await seedWidget();
    const idem = { actorRef: manager.ref, key: uuid() };
    const plan = () => submitPlan(widgetId, [auditInsert(db, submitEvent(manager.ref, member.id, widgetId, uuid()), { kind: 'idem', idem })]);
    expect((await runBatch(db, plan(), ctx(idem))).replayed).toBe(false);
    expect(await runBatch(db, plan(), ctx(idem))).toEqual({ replayed: true });
    expect(await rowsWhere('dedupe_key', idemDedupeKey(idem))).toHaveLength(1);
  });

  it('a failed guard writes no event', async () => {
    const manager = await seedPerson();
    const widgetId = await seedWidget();
    await prepare(db, "UPDATE widget SET state = 'submitted', version = 2 WHERE id = :id", { id: widgetId }).run();
    const requestId = uuid();
    const err = await failure(runBatch(db, submitPlan(widgetId, [auditInsert(db, submitEvent(manager.ref, manager.id, widgetId, requestId), { kind: 'none' })]), ctx()));
    expect(err.code).toBe('CONFLICT_STATE');
    expect(await rowsWhere('request_id', requestId)).toHaveLength(0);
  });

  it('a write with one event per subject carries the key on one row only, so it commits and replays', async () => {
    const reviewer = await seedPerson();
    const subjects = [await seedPerson(), await seedPerson(), await seedPerson()];
    const widgetId = await seedWidget();
    const idem = { actorRef: reviewer.ref, key: uuid() };
    const requestId = uuid();
    const events = subjects.map((s): AuditEvent => ({
      at: AT,
      actor: { type: 'person', ref: reviewer.ref },
      context: { requestId },
      action: 'outcome.release',
      resource: { type: 'outcome', ids: [uuid()] },
      subjectPersonId: s.id,
    }));
    const plan = () => submitPlan(widgetId, auditWrite(db, idem, events));
    expect((await runBatch(db, plan(), ctx(idem))).replayed).toBe(false);
    const rows = await rowsWhere('request_id', requestId);
    expect(rows.map((r) => r.subject_person_ref)).toEqual(subjects.map((s) => s.ref));
    expect(rows.map((r) => r.dedupe_key)).toEqual([idemDedupeKey(idem), null, null]);
    expect(await runBatch(db, plan(), ctx(idem))).toEqual({ replayed: true });
    expect(await rowsWhere('request_id', requestId)).toHaveLength(3);
  });

  it("a delegate's write names the person they act for, as a ref (AZ-68)", async () => {
    const delegate = await seedPerson();
    const manager = await seedPerson();
    const member = await seedPerson();
    const widgetId = await seedWidget();
    const idem = { actorRef: delegate.ref, key: uuid() };
    const requestId = uuid();
    const event: AuditEvent = { ...submitEvent(delegate.ref, member.id, widgetId, requestId), actor: { type: 'person', ref: delegate.ref, onBehalfOfPersonId: manager.id }, basis: 'delegate' };
    await runBatch(db, submitPlan(widgetId, [auditInsert(db, event, { kind: 'idem', idem })]), ctx(idem));
    const [row] = await rowsWhere('request_id', requestId);
    expect(row).toMatchObject({ actor_person_ref: delegate.ref, on_behalf_of_ref: manager.ref, subject_person_ref: member.ref, basis: 'delegate' });
  });
});

describe('job events (§5.2, §9.3)', () => {
  it("a job's re-run of the same chunk writes no second event and does not fail the batch", async () => {
    const windowId = uuid();
    const slot = '2027-01-12T00:05+05:30';
    const event: AuditEvent = { at: AT, actor: { type: 'system' }, context: { requestId: uuid() }, action: 'window.close', resource: { type: 'cycle_window', ids: [windowId] } };
    const plan = (): BatchPlan => ({ changes: [], audit: [auditInsert(db, event, { kind: 'job', job: 'JOB-03', parts: [windowId, slot] })], outbox: [] });
    const first = await runBatch(db, plan(), ctx());
    const again = await runBatch(db, plan(), ctx());
    expect(first.replayed || again.replayed).toBe(false);
    if (first.replayed || again.replayed) return;
    expect([first.results[0]?.meta.changes, again.results[0]?.meta.changes]).toEqual([1, 0]);
    expect(again.results[0]?.meta.rows_written).toBe(0); // U5: an ignored insert writes nothing
    const rows = await rowsWhere('dedupe_key', `job:JOB-03:${windowId}:${slot}`);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actor_type: 'system', actor_person_ref: null, subject_person_ref: null });
  });
});

describe('person references (AZ-105)', () => {
  it('a subject created earlier in the same batch is already a ref when its event is written (§A1.2)', async () => {
    const manager = await seedPerson();
    const joiner = uuid();
    const joinerRef = uuid();
    const idem = { actorRef: manager.ref, key: uuid() };
    const requestId = uuid();
    const event: AuditEvent = { at: AT, actor: { type: 'person', ref: manager.ref }, context: { requestId }, action: 'team.joiner', resource: { type: 'team_change', ids: [uuid()] }, subjectPersonId: joiner };
    const plan: BatchPlan = {
      changes: [
        prepare(db, 'INSERT INTO person (id) VALUES (:id)', { id: joiner }),
        prepare(db, 'INSERT INTO person_ref (ref, person_id, created_at) VALUES (:ref, :id, :at)', { ref: joinerRef, id: joiner, at: AT }),
      ],
      audit: [auditInsert(db, event, { kind: 'idem', idem })],
      outbox: [],
    };
    await runBatch(db, plan, ctx(idem));
    const [row] = await rowsWhere('request_id', requestId);
    expect(row?.subject_person_ref).toBe(joinerRef);
  });

  it('a person with no person_ref row is written with no subject ref (a missing mapping is a bug upstream)', async () => {
    const actor = await seedPerson();
    const unmapped = uuid();
    await prepare(db, 'INSERT INTO person (id) VALUES (:id)', { id: unmapped }).run();
    const requestId = uuid();
    const event: AuditEvent = { at: AT, actor: { type: 'person', ref: actor.ref }, context: { requestId }, action: 'auth.sign_in', resource: { type: 'session', ids: [] }, subjectPersonId: unmapped };
    await runBatch(db, { changes: [], audit: [auditInsert(db, event, { kind: 'none' })], outbox: [] }, ctx());
    const [row] = await rowsWhere('request_id', requestId);
    expect(row?.subject_person_ref).toBeNull();
  });
});

describe('the test schema mirrors §3.14 (AZ-104)', () => {
  it('refuses any update of an audit event and any delete inside a year', async () => {
    const [row] = await auditRows(db);
    expect(row).toBeDefined();
    const update = prepare(db, "UPDATE audit_event SET action = 'auth.sign_in' WHERE seq = :seq", { seq: row?.seq ?? 0 });
    await expect(update.run()).rejects.toThrow(/append_only/);
    await expect(prepare(db, 'DELETE FROM audit_event WHERE seq = :seq', { seq: row?.seq ?? 0 }).run()).rejects.toThrow(/retention/);
  });
});
