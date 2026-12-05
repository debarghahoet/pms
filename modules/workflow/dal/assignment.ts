// An assignment's moves inside a record's batch (08 §5.4 B-03, B-04, B-06): the statements only; the record module
// puts them in its plan, after the rows they reference (foreign keys are checked per statement). Every UPDATE bumps
// `version` by one, which trg_assignment_version holds it to (§3.14); each move also names the state it leaves, so
// a lost race changes nothing and the batch's guard has already failed it.
import { prepare, type Stmt } from '@pms/platform/db';
import { uuid } from '@pms/platform/ids';
import type { IsoInstant } from '@pms/platform/time';

/** B-03: pending → in_progress, holding the new draft. `expected` is the version read before the batch. */
export function assignmentStarted(db: D1Database, assignmentId: string, recordId: string, expected: number, now: IsoInstant): Stmt {
  return prepare(
    db,
    `UPDATE assignment SET state = 'in_progress', record_id = :r, updated_at = :now, version = :v + 1
      WHERE id = :a AND state = 'pending'`,
    { a: assignmentId, r: recordId, v: expected, now },
  );
}

/** B-06: in_progress → pending, with no record, when the author discards the draft. */
export function assignmentReleased(db: D1Database, assignmentId: string, now: IsoInstant): Stmt {
  return prepare(
    db,
    `UPDATE assignment SET state = 'pending', record_id = NULL, updated_at = :now, version = version + 1
      WHERE id = :a AND state = 'in_progress'`,
    { a: assignmentId, now },
  );
}

/** B-04 statement 4: in_progress → submitted. */
export function assignmentSubmitted(db: D1Database, assignmentId: string, now: IsoInstant): Stmt {
  return prepare(
    db,
    `UPDATE assignment SET state = 'submitted', submitted_at = :now, updated_at = :now, version = version + 1
      WHERE id = :a AND state = 'in_progress'`,
    { a: assignmentId, now },
  );
}

export interface AssignmentEventInput {
  readonly assignmentId: string;
  readonly event: 'started' | 'submitted' | 'discarded';
  /** The person who acted. */
  readonly actorPersonId: string;
  /** The delegator a delegate acted for (AZ-68). */
  readonly onBehalfOfPersonId: string | null;
  readonly at: IsoInstant;
}

/** The append-only history row (trg_assignment_event_no_update); the subject is the assignment's. */
export function assignmentEvent(db: D1Database, e: AssignmentEventInput): Stmt {
  return prepare(
    db,
    `INSERT INTO assignment_event (id, assignment_id, subject_person_id, event, actor_type, actor_person_id, on_behalf_of_person_id, occurred_at)
     SELECT :id, a.id, a.subject_person_id, :event, 'person', :actor, :obo, :at FROM assignment a WHERE a.id = :a`,
    { id: uuid(), a: e.assignmentId, event: e.event, actor: e.actorPersonId, obo: e.onBehalfOfPersonId, at: e.at },
  );
}
