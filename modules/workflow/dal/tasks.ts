// My tasks' reads (API-007; 08 §3.15, §7.3): metadata only, so the home works without the content keys. One
// statement for the check-ins to hold, one for the acknowledgements due; the caller runs both in one read batch.
import { prepare, type Stmt } from '@pms/platform/db';
import type { IsoDate, IsoInstant } from '@pms/platform/time';

/** The contract's bound: each statement reads at most this many, and the answer keeps the earliest due. */
export const TASK_LIMIT = 500;

/** A delegation in force today (AZ-63 to AZ-69), as B-03's guard reads it. */
const ACTIVE = `d.state = 'active' AND d.valid_from <= :today AND d.valid_to >= :today`;

/**
 * "Hold the check-in with [person]" (09 §3.4), in a window B-03 lets one act in: open, and not yet closed (the
 * grace period included; the assignment's `close_at` moves with extensions). Three sources:
 * - pending, as the accountable reviewer, unless a delegate runs it (09 §4.2: the task is the delegate's then);
 * - pending, as the active delegate of the accountable reviewer;
 * - in progress, as the author of its draft, since a draft is its author's alone (AZ-55 a) and API-012 doesn't
 *   resume one. A delegate's draft counts while its delegation is active, as B-04's guard has it; ending the
 *   delegation discards it (AZ-67). An in-progress check-in whose draft someone else holds is nobody else's task.
 */
export function checkinTasksRead(db: D1Database, p: { me: string; now: IsoInstant; today: IsoDate }): Stmt {
  return prepare(
    db,
    `WITH mine (assignment_id, record_id, on_behalf_of_id) AS (
       SELECT a.id, NULL, NULL FROM assignment a
        WHERE a.accountable_person_id = :me AND a.kind = 'checkin' AND a.state = 'pending'
          AND NOT EXISTS (SELECT 1 FROM delegation d
                           WHERE d.subject_person_id = a.subject_person_id AND d.delegator_person_id = a.accountable_person_id AND ${ACTIVE})
       UNION ALL
       SELECT a.id, NULL, a.accountable_person_id FROM delegation d
         JOIN assignment a ON a.subject_person_id = d.subject_person_id AND a.accountable_person_id = d.delegator_person_id
        WHERE d.delegate_person_id = :me AND ${ACTIVE} AND a.kind = 'checkin' AND a.state = 'pending'
       UNION ALL
       SELECT a.id, r.id, d.delegator_person_id FROM record r
         JOIN assignment a ON a.id = r.assignment_id AND a.record_id = r.id
         LEFT JOIN delegation d ON d.id = r.delegation_id
        WHERE r.author_person_id = :me AND r.state = 'draft' AND r.kind = 'checkin' AND a.state = 'in_progress'
          AND (r.delegation_id IS NULL OR d.state = 'active')
     )
     SELECT m.assignment_id, m.record_id, a.state, a.due_at, a.close_at, a.subject_person_id, s.display_name AS subject_name,
            c.programme_id, json_extract(pv.definition_json, '$.title') AS programme_title, c.id AS cycle_id, c.period_key,
            m.on_behalf_of_id, o.display_name AS on_behalf_of_name
       FROM mine m
       JOIN assignment a ON a.id = m.assignment_id
       JOIN cycle_window w ON w.id = a.window_id
       JOIN cycle c ON c.id = a.cycle_id
       JOIN programme_version pv ON pv.id = c.programme_version_id
       JOIN person s ON s.id = a.subject_person_id
       LEFT JOIN person o ON o.id = m.on_behalf_of_id
      WHERE w.open_at <= :now AND :now <= a.close_at
      ORDER BY a.due_at, programme_title, subject_name, a.id
      LIMIT ${TASK_LIMIT}`,
    p,
  );
}

export interface CheckinTaskRow {
  readonly assignment_id: string;
  readonly record_id: string | null;
  readonly state: string;
  readonly due_at: IsoInstant;
  readonly close_at: IsoInstant;
  readonly subject_person_id: string;
  readonly subject_name: string;
  readonly programme_id: string;
  readonly programme_title: string | null;
  readonly cycle_id: string;
  readonly period_key: string;
  readonly on_behalf_of_id: string | null;
  readonly on_behalf_of_name: string | null;
}

/**
 * "Acknowledge your check-in" (D88): the subject's shared versions still awaiting them, overdue or not, within
 * their current employment (AZ-34, D23: an earlier stint's records are HR's alone).
 */
export function ackTasksRead(db: D1Database, me: string): Stmt {
  return prepare(
    db,
    `SELECT r.id, r.record_on, r.ack_due_on, r.programme_id, json_extract(pv.definition_json, '$.title') AS programme_title
       FROM record r
       JOIN programme_version pv ON pv.id = r.programme_version_id
      WHERE r.subject_person_id = :me AND r.kind = 'checkin' AND r.state = 'submitted' AND r.ack_state = 'awaiting'
        AND NOT EXISTS (SELECT 1 FROM employment_period e WHERE e.person_id = :me AND e.exited_on IS NULL AND e.joined_on > r.record_on)
      ORDER BY r.ack_due_on, r.record_on, r.id
      LIMIT ${TASK_LIMIT}`,
    { me },
  );
}

export interface AckTaskRow {
  readonly id: string;
  readonly record_on: IsoDate;
  readonly ack_due_on: IsoDate | null;
  readonly programme_id: string;
  readonly programme_title: string | null;
}

export const rowsOf = <T>(result: D1Result | undefined): readonly T[] => (result?.results ?? []) as T[];
