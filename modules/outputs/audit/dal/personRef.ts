// person_ref (AZ-105, 08 §3.12): audit events name people by a random reference, mapped to the person
// only here. Every new person gets one in the batch that creates them, after the person row, whose key
// it references (§A1.2: a person from the load, a manager's joiner or an HR correction). D23's
// anonymisation deletes the mapping (WI-LL-50, Later): the events then identify no one, and the digest
// chain still verifies, because events hold refs, never person ids.
import { chunkInsert, type Stmt } from '@pms/platform/db';
import { AppError } from '@pms/platform/errors';
import { isUuid, uuid } from '@pms/platform/ids';
import { type IsoInstant, isIsoInstant } from '@pms/platform/time';

/**
 * INSERTs giving each person a new random ref, for the `changes` of the batch that creates them.
 * A person who already has a ref keeps it, so a re-run of the batch writes nothing (LL-04).
 */
export function personRefInserts(db: D1Database, personIds: readonly string[], at: IsoInstant): Stmt[] {
  if (typeof at !== 'string' || !isIsoInstant(at)) throw new AppError('INTERNAL', { reason: 'audit_instant' });
  if (!personIds.every((id) => isUuid(id)) || new Set(personIds).size !== personIds.length) {
    throw new AppError('INTERNAL', { reason: 'audit_person_id' });
  }
  const rows = personIds.map((id) => [uuid(), id, at]);
  return chunkInsert(db, 'person_ref', ['ref', 'person_id', 'created_at'], rows, { onConflictDoNothing: true });
}
