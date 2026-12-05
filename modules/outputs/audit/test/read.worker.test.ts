// D71 read audit inside real read batches (08 §6.2, LL-27): the content read and its event commit
// together; a participant's re-reads of one record on one IST day are one event and write nothing;
// every other read is one event per request.
import { env } from 'cloudflare:test';
import { type BatchPlan, prepare, runBatch } from '@pms/platform/db';
import { uuid } from '@pms/platform/ids';
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import type { IsoInstant } from '@pms/platform/time';
import { beforeAll, describe, expect, it } from 'vitest';
import { type AuditEvent, auditInsert, type ReadDedupe } from '../index.ts';
import { auditRows, createAuditTestSchema } from './schema.ts';

const db = env.DB;
const MORNING = '2027-01-12T04:00:00.000Z' as IsoInstant; // 09:30 IST, 12 Jan
const EVENING = '2027-01-12T18:29:59.999Z' as IsoInstant; // 23:59:59.999 IST, 12 Jan
const NEXT_DAY = '2027-01-12T18:30:00.000Z' as IsoInstant; // 00:00 IST, 13 Jan

beforeAll(async () => {
  await createAuditTestSchema(db);
});

async function seedPerson(): Promise<{ id: string; ref: string }> {
  const id = uuid();
  const ref = uuid();
  await db.batch([
    prepare(db, 'INSERT INTO person (id) VALUES (:id)', { id }),
    prepare(db, 'INSERT INTO person_ref (ref, person_id, created_at) VALUES (:ref, :id, :at)', { ref, id, at: MORNING }),
  ]);
  return { id, ref };
}

async function seedRecord(): Promise<string> {
  const id = uuid();
  await prepare(db, "INSERT INTO widget (id, state) VALUES (:id, 'submitted')", { id }).run();
  return id;
}

interface Read {
  readonly actorRef: string;
  readonly subjectId: string;
  readonly recordId: string;
  readonly at: IsoInstant;
  readonly mode: ReadDedupe;
  readonly action?: AuditEvent['action'];
  readonly grantId?: string;
}

/** The record read: the audit insert and the content SELECT in one batch (LL-27). */
async function read(r: Read) {
  const event: AuditEvent = {
    at: r.at,
    actor: { type: 'person', ref: r.actorRef },
    context: { requestId: uuid() },
    action: r.action ?? 'checkin.view',
    resource: { type: 'record', ids: [r.recordId] },
    subjectPersonId: r.subjectId,
    basis: r.grantId ? 'case' : 'primary_manager',
    ...(r.grantId ? { grantId: r.grantId } : {}),
  };
  const plan: BatchPlan = {
    changes: [],
    audit: [auditInsert(db, event, { kind: 'read', mode: r.mode })],
    outbox: [],
    reads: [prepare(db, 'SELECT id, state FROM widget WHERE id = :id', { id: r.recordId })],
  };
  const out = await runBatch(db, plan, { budget: new Budget(REQUEST_LIMITS) });
  if (out.replayed) throw new Error('a read is never a replay');
  return { written: out.results[0]?.meta.changes, rowsWritten: out.results[0]?.meta.rows_written, content: out.reads[0]?.results };
}

async function eventsFor(recordId: string) {
  return (await auditRows(db)).filter((row) => row.resource_ids_json === JSON.stringify([recordId]));
}

describe("a participant's re-reads (D71)", () => {
  it('are one event a record a day: the re-read still returns the content and writes no row', async () => {
    const manager = await seedPerson();
    const member = await seedPerson();
    const recordId = await seedRecord();
    const first = await read({ actorRef: manager.ref, subjectId: member.id, recordId, at: MORNING, mode: 'participant_day' });
    const again = await read({ actorRef: manager.ref, subjectId: member.id, recordId, at: EVENING, mode: 'participant_day' });
    expect(first).toMatchObject({ written: 1, content: [{ id: recordId, state: 'submitted' }] });
    expect(again).toEqual({ written: 0, rowsWritten: 0, content: [{ id: recordId, state: 'submitted' }] }); // U5
    const rows = await eventsFor(recordId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      occurred_at: MORNING,
      actor_person_ref: manager.ref,
      subject_person_ref: member.ref,
      action: 'checkin.view',
      dedupe_key: `read:2027-01-12:${manager.ref}:checkin.view:record:${recordId}`,
    });
  });

  it('start again on the next IST day, at 00:00 IST', async () => {
    const member = await seedPerson();
    const recordId = await seedRecord();
    await read({ actorRef: member.ref, subjectId: member.id, recordId, at: EVENING, mode: 'participant_day' });
    const next = await read({ actorRef: member.ref, subjectId: member.id, recordId, at: NEXT_DAY, mode: 'participant_day' });
    expect(next.written).toBe(1);
    expect((await eventsFor(recordId)).map((r) => r.dedupe_key?.slice(0, 16))).toEqual(['read:2027-01-12:', 'read:2027-01-13:']);
  });

  it('are counted per participant and per action', async () => {
    const manager = await seedPerson();
    const member = await seedPerson();
    const recordId = await seedRecord();
    await read({ actorRef: manager.ref, subjectId: member.id, recordId, at: MORNING, mode: 'participant_day' });
    await read({ actorRef: member.ref, subjectId: member.id, recordId, at: MORNING, mode: 'participant_day' });
    await read({ actorRef: manager.ref, subjectId: member.id, recordId, at: MORNING, mode: 'participant_day', action: 'goal.view' });
    expect(await eventsFor(recordId)).toHaveLength(3);
  });
});

describe('every other read (D71, AZ-102)', () => {
  it('is one event per request, every time', async () => {
    const hrAdmin = await seedPerson();
    const member = await seedPerson();
    const recordId = await seedRecord();
    const grantId = uuid();
    for (const at of [MORNING, MORNING, EVENING]) {
      const r = await read({ actorRef: hrAdmin.ref, subjectId: member.id, recordId, at, mode: 'per_request', grantId });
      expect(r.written).toBe(1);
    }
    const rows = await eventsFor(recordId);
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(row).toMatchObject({ basis: 'case', grant_id: grantId, dedupe_key: null, subject_person_ref: member.ref });
  });
});
