// What the check-in Worker tests share: the seed's people by employee number, a request context on a fixed clock,
// and small SQL helpers. Synthetic data only (db/seed).
import { env } from 'cloudflare:test';
import { type ContentKeys, contentKeys, importKeks } from '@pms/platform/crypto/content';
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import type { IsoInstant } from '@pms/platform/time';
import { TEST_KEK } from '../../../db/seed/testkit.ts';
import type { CheckinContext, RecordActor } from '../service.ts';

/** 11:00 IST on 2 December 2026: November's check-ins are in grace until 5 December; December's opened on the 1st. */
export const NOW = '2026-12-02T05:30:00.000Z' as IsoInstant;

let keys: ContentKeys | undefined;
let requests = 0;

export async function one<T>(sql: string, ...binds: unknown[]): Promise<T> {
  const row = await env.DB.prepare(sql)
    .bind(...binds)
    .first<T>();
  if (row === null) throw new Error(`no row: ${sql}`);
  return row;
}

export async function all<T>(sql: string, ...binds: unknown[]): Promise<T[]> {
  return (
    await env.DB.prepare(sql)
      .bind(...binds)
      .all<T>()
  ).results;
}

/** A seeded person by employee number (db/seed/personas.ts), with the person_ref the audit names them by. */
export async function person(employeeNumber: string): Promise<RecordActor> {
  const row = await one<{ id: string; ref: string }>(
    'SELECT p.id, r.ref FROM person p JOIN person_ref r ON r.person_id = p.id WHERE p.employee_number = ?',
    employeeNumber,
  );
  return { personId: row.id, personRef: row.ref };
}

export async function context(actor: RecordActor, now: IsoInstant = NOW): Promise<CheckinContext> {
  keys ??= contentKeys(await importKeks(TEST_KEK));
  requests += 1;
  return { db: env.DB, budget: new Budget(REQUEST_LIMITS), now, actor, audit: { requestId: `test-${requests}` }, keys };
}

/** A person's check-in assignment for a month (`2026-11`, `2026-12`). */
export async function assignmentFor(subject: RecordActor, periodKey: string): Promise<{ id: string; state: string; record_id: string | null }> {
  return one(
    `SELECT a.id, a.state, a.record_id FROM assignment a JOIN cycle c ON c.id = a.cycle_id
      WHERE a.subject_person_id = ? AND a.kind = 'checkin' AND c.period_key = ?`,
    subject.personId,
    periodKey,
  );
}

/** Tech's monthly answers for a conversation on `on`. */
export function answers(on: string, concern: string | null = null) {
  return [
    { type: 'date' as const, questionId: 'conversation_date', value: on },
    { type: 'pointers' as const, questionId: 'pointers', value: ['Delivered the planned work for the month.', 'Next month, focus on test coverage.'] },
    concern === null
      ? { type: 'concern_flag' as const, questionId: 'concern_flag', value: false }
      : { type: 'concern_flag' as const, questionId: 'concern_flag', value: true, note: concern },
  ];
}

export const key = () => crypto.randomUUID();
