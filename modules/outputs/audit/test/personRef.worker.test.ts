// person_ref (AZ-105, §A1.2): a random ref per person, written in the batch that creates the person.
import { env } from 'cloudflare:test';
import { type BatchPlan, prepare, runBatch } from '@pms/platform/db';
import { AppError } from '@pms/platform/errors';
import { isUuid, uuid } from '@pms/platform/ids';
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import type { IsoInstant } from '@pms/platform/time';
import { beforeAll, describe, expect, it } from 'vitest';
import { auditInsert, personRefInserts } from '../index.ts';
import { auditRows, createAuditTestSchema } from './schema.ts';

const db = env.DB;
const AT = '2027-01-12T05:00:00.000Z' as IsoInstant;
const ctx = () => ({ budget: new Budget(REQUEST_LIMITS) });

beforeAll(async () => {
  await createAuditTestSchema(db);
});

const personInsert = (id: string) => prepare(db, 'INSERT INTO person (id) VALUES (:id)', { id });

async function refsOf(ids: readonly string[]): Promise<Map<string, { ref: string; created_at: string }>> {
  const { results } = await prepare(db, 'SELECT person_id, ref, created_at FROM person_ref WHERE person_id IN (SELECT value FROM json_each(:ids))', {
    ids: JSON.stringify(ids),
  }).all<{ person_id: string; ref: string; created_at: string }>();
  return new Map(results.map((r) => [r.person_id, { ref: r.ref, created_at: r.created_at }]));
}

function reason(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    if (e instanceof AppError) return e.reason;
    throw e;
  }
  return undefined;
}

describe('personRefInserts', () => {
  it('gives each new person a random UUIDv4 ref in the batch that creates them, and their events use it', async () => {
    const manager = uuid();
    const joiner = uuid();
    const requestId = uuid();
    const plan: BatchPlan = {
      changes: [personInsert(manager), personInsert(joiner), ...personRefInserts(db, [manager, joiner], AT)],
      audit: [
        auditInsert(
          db,
          { at: AT, actor: { type: 'system' }, context: { requestId }, action: 'people_load.apply', resource: { type: 'import_batch', ids: [uuid()] }, subjectPersonId: joiner },
          { kind: 'none' },
        ),
      ],
      outbox: [],
    };
    await runBatch(db, plan, ctx());
    const refs = await refsOf([manager, joiner]);
    expect(refs.size).toBe(2);
    for (const [personId, { ref, created_at }] of refs) {
      expect(isUuid(ref)).toBe(true);
      expect(ref).not.toBe(personId);
      expect(created_at).toBe(AT);
    }
    const [event] = (await auditRows(db)).filter((r) => r.request_id === requestId);
    expect(event?.subject_person_ref).toBe(refs.get(joiner)?.ref);
  });

  it('keeps an existing ref, so a re-run writes nothing and does not fail', async () => {
    const person = uuid();
    await runBatch(db, { changes: [personInsert(person), ...personRefInserts(db, [person], AT)], audit: [], outbox: [] }, ctx());
    const before = await refsOf([person]);
    const again = await runBatch(db, { changes: personRefInserts(db, [person], '2027-02-01T00:00:00.000Z' as IsoInstant), audit: [], outbox: [] }, ctx());
    expect(again.replayed).toBe(false);
    if (!again.replayed) expect(again.results[0]?.meta.changes).toBe(0);
    expect(await refsOf([person])).toEqual(before);
  });

  it('chunks a large load within 100 bound values a statement (LL-14)', async () => {
    const people = Array.from({ length: 70 }, () => uuid());
    const stmts = personRefInserts(db, people, AT);
    expect(stmts).toHaveLength(3); // 33 rows of 3 values a statement
    await runBatch(db, { changes: [...people.map(personInsert), ...stmts], audit: [], outbox: [] }, ctx());
    expect((await refsOf(people)).size).toBe(70);
  });

  it('must follow the person row: a ref for a person not yet written fails the whole batch', async () => {
    const person = uuid();
    await expect(runBatch(db, { changes: [...personRefInserts(db, [person], AT), personInsert(person)], audit: [], outbox: [] }, ctx())).rejects.toMatchObject({
      code: 'INTERNAL',
    });
    expect((await refsOf([person])).size).toBe(0);
  });

  it('refuses ids that are not UUIDv4, a repeated id and an instant that is not one', () => {
    expect(reason(() => personRefInserts(db, ['person-1'], AT))).toBe('audit_person_id');
    const id = uuid();
    expect(reason(() => personRefInserts(db, [id, id], AT))).toBe('audit_person_id');
    expect(reason(() => personRefInserts(db, [id], '2027-01-12' as IsoInstant))).toBe('audit_instant');
    expect(personRefInserts(db, [], AT)).toEqual([]);
  });
});
