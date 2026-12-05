// The check-in batches' own statements (08 §5.4 B-03 to B-08, and API-010's): guards, version bumps and changes.
// The service assembles each plan in LL-01's order (guard → version bump → changes → audit → outbox), so a guard
// that fails, or a `stale` from a version trigger, changes nothing. Guards are 08's text.
import { chunkInsert, type Guard, guardExists, prepare, type Stmt } from '@pms/platform/db';
import { uuid } from '@pms/platform/ids';
import type { IsoDate, IsoInstant } from '@pms/platform/time';
import type { NewItem } from '../engine/rules.ts';

// --- B-03 start (API-012) -------------------------------------------------------------------------------------

/** The assignment is a pending check-in, its window is open, and the principal is accountable or an active delegate. */
export function startGuard(db: D1Database, p: { assignmentId: string; me: string; delegationId: string | null; now: IsoInstant; today: IsoDate }): Guard {
  return guardExists(
    db,
    'not_startable',
    `SELECT 1 FROM assignment a JOIN cycle_window w ON w.id = a.window_id
      WHERE a.id = :a AND a.kind = 'checkin' AND a.state = 'pending' AND w.open_at <= :now AND :now <= a.close_at
        AND (a.accountable_person_id = :me OR EXISTS (
              SELECT 1 FROM delegation d WHERE d.id = :d AND d.subject_person_id = a.subject_person_id
                 AND d.delegator_person_id = a.accountable_person_id
                 AND d.delegate_person_id = :me AND d.state = 'active' AND d.valid_from <= :today AND d.valid_to >= :today))`,
    { a: p.assignmentId, me: p.me, d: p.delegationId, now: p.now, today: p.today },
  );
}

export interface NewRecord {
  readonly id: string;
  readonly programmeId: string;
  readonly programmeVersionId: string;
  readonly cycleId: string;
  readonly assignmentId: string;
  readonly componentKey: string;
  readonly subjectPersonId: string;
  readonly authorPersonId: string;
  readonly accountablePersonId: string;
  readonly delegationId: string | null;
  readonly recordOn: IsoDate;
}

/** A draft with nothing saved yet: `draft_ct` waits for the first autosave. */
export function recordInsert(db: D1Database, r: NewRecord, now: IsoInstant): Stmt {
  return prepare(
    db,
    `INSERT INTO record (id, kind, programme_id, programme_version_id, cycle_id, assignment_id, component_key, subject_person_id,
       author_person_id, accountable_person_id, delegation_id, record_on, state, current_seq, created_at, updated_at, version)
     VALUES (:id, 'checkin', :p, :pv, :c, :a, :ck, :s, :author, :acc, :d, :on, 'draft', 0, :now, :now, 1)`,
    {
      id: r.id,
      p: r.programmeId,
      pv: r.programmeVersionId,
      c: r.cycleId,
      a: r.assignmentId,
      ck: r.componentKey,
      s: r.subjectPersonId,
      author: r.authorPersonId,
      acc: r.accountablePersonId,
      d: r.delegationId,
      on: r.recordOn,
      now,
    },
  );
}

// --- B-05 autosave (API-015) and B-06 discard (API-016) -------------------------------------------------------------

/** The record is a draft and the principal wrote it. */
export function draftGuard(db: D1Database, code: 'not_editable' | 'not_discardable', recordId: string, me: string): Guard {
  return guardExists(db, code, `SELECT 1 FROM record WHERE id = :r AND state = 'draft' AND author_person_id = :me`, { r: recordId, me });
}

/** The draft is re-sealed under its new version (§12.2), so the version moves only here while a record is a draft. */
export function draftSave(db: D1Database, recordId: string, expected: number, draftCt: string, recordOn: IsoDate, now: IsoInstant): Stmt {
  return prepare(
    db,
    `UPDATE record SET draft_ct = :ct, draft_saved_at = :now, record_on = :on, updated_at = :now, version = :v + 1 WHERE id = :r`,
    { r: recordId, v: expected, ct: draftCt, on: recordOn, now },
  );
}

/** The draft goes, and its assignment is free to start again (`assignment_id` is unique). */
export function draftDiscard(db: D1Database, recordId: string, expected: number, now: IsoInstant): Stmt {
  return prepare(
    db,
    `UPDATE record SET state = 'discarded', assignment_id = NULL, draft_ct = NULL, draft_saved_at = NULL, updated_at = :now, version = :v + 1
      WHERE id = :r`,
    { r: recordId, v: expected, now },
  );
}

// --- B-04 submit (API-017) --------------------------------------------------------------------------------------

/** 08 B-04 statement 1, as written. */
export function submitGuard(db: D1Database, recordId: string, me: string, now: IsoInstant): Guard {
  return guardExists(
    db,
    'not_submittable',
    `SELECT 1 FROM record r LEFT JOIN assignment a ON a.id = r.assignment_id LEFT JOIN delegation d ON d.id = r.delegation_id
      WHERE r.id = :r AND r.state = 'draft' AND r.author_person_id = :me
        AND (a.id IS NULL OR r.current_seq >= 1 OR (a.state = 'in_progress' AND :now <= a.close_at))
        AND (r.delegation_id IS NULL OR d.state = 'active')`,
    { r: recordId, me, now },
  );
}

export interface Shared {
  readonly recordOn: IsoDate;
  readonly concern: boolean;
  /** `awaiting` with its due date when the component asks for acknowledgement (D83, D88); else `none`. */
  readonly ackState: 'awaiting' | 'none';
  readonly ackDueOn: IsoDate | null;
}

/** Statement 2. */
export function recordSubmit(db: D1Database, recordId: string, expected: number, s: Shared, now: IsoInstant): Stmt {
  return prepare(
    db,
    `UPDATE record SET state = 'submitted', current_seq = 1, draft_ct = NULL, draft_saved_at = NULL, record_on = :on,
       concern_flag = :flag, ack_state = :ack, ack_due_on = :due, first_submitted_at = COALESCE(first_submitted_at, :now),
       updated_at = :now, version = :v + 1
     WHERE id = :r`,
    { r: recordId, v: expected, on: s.recordOn, flag: s.concern ? 1 : 0, ack: s.ackState, due: s.ackDueOn, now },
  );
}

export interface NewVersion {
  readonly recordId: string;
  readonly seq: number;
  readonly subjectPersonId: string;
  readonly recordOn: IsoDate;
  readonly contentCt: string;
  readonly concern: boolean;
  readonly submittedBy: string;
  /** AZ-68: the delegator a delegate wrote for, and the delegation. */
  readonly onBehalfOf: string | null;
  readonly delegationId: string | null;
  readonly amendReasonCode: string | null;
}

/**
 * Statement 3, and B-08's insert. `action_items_open` counts the open items the version lists: on submit the caller
 * knows it (the batch closes some later on); an amend counts the listed items open now.
 */
export function versionInsert(db: D1Database, v: NewVersion, open: number | { readonly listed: readonly string[] }, now: IsoInstant): Stmt {
  const counted = typeof open === 'number';
  return prepare(
    db,
    `INSERT INTO record_version (record_id, seq, subject_person_id, record_on, content_ct, concern_flag, action_items_open,
       submitted_by_person_id, on_behalf_of_person_id, delegation_id, submitted_at, amend_reason_code)
     VALUES (:r, :seq, :s, :on, :ct, :flag,
       ${counted ? ':open' : `(SELECT count(*) FROM action_item WHERE state = 'open' AND id IN (SELECT value FROM json_each(:open)))`},
       :by, :obo, :d, :now, :reason)`,
    {
      r: v.recordId,
      seq: v.seq,
      s: v.subjectPersonId,
      on: v.recordOn,
      ct: v.contentCt,
      flag: v.concern ? 1 : 0,
      open: counted ? open : JSON.stringify(open.listed),
      by: v.submittedBy,
      obo: v.onBehalfOf,
      d: v.delegationId,
      now,
      reason: v.amendReasonCode,
    },
  );
}

export interface ItemToInsert extends NewItem {
  readonly id: string;
  readonly textCt: string;
}

/** Statement 6: the new items, chunked (LL-14). */
export function itemInserts(db: D1Database, p: { recordId: string; seq: number; subjectPersonId: string; createdOn: IsoDate; now: IsoInstant }, items: readonly ItemToInsert[]): Stmt[] {
  if (items.length === 0) return [];
  const cols = ['id', 'subject_person_id', 'origin_record_id', 'origin_seq', 'owner', 'text_ct', 'due_on', 'state', 'created_on', 'created_at', 'updated_at'];
  return chunkInsert(
    db,
    'action_item',
    cols,
    items.map((i) => [i.id, p.subjectPersonId, p.recordId, p.seq, i.owner, i.textCt, i.dueOn, 'open', p.createdOn, p.now, p.now]),
  );
}

/** Statement 7 for `done`, and its twin for `dropped`: carried items this check-in closes. */
export function itemsClose(db: D1Database, state: 'done' | 'dropped', p: { recordId: string; subjectPersonId: string; now: IsoInstant }, ids: readonly string[]): Stmt[] {
  if (ids.length === 0) return [];
  return [
    prepare(
      db,
      `UPDATE action_item SET state = :state, closed_in_record_id = :r, updated_at = :now, version = version + 1
        WHERE subject_person_id = :s AND state = 'open' AND id IN (SELECT value FROM json_each(:ids))`,
      { state, r: p.recordId, s: p.subjectPersonId, ids: JSON.stringify(ids), now: p.now },
    ),
  ];
}

/** Statement 8: every other open item of the subject's is carried once more; the ones just closed are not. */
export function itemsCarry(db: D1Database, p: { recordId: string; subjectPersonId: string; now: IsoInstant }, closed: readonly string[]): Stmt {
  return prepare(
    db,
    `UPDATE action_item SET carried_count = carried_count + 1, updated_at = :now, version = version + 1
      WHERE subject_person_id = :s AND state = 'open' AND origin_record_id <> :r AND id NOT IN (SELECT value FROM json_each(:closed))`,
    { r: p.recordId, s: p.subjectPersonId, closed: JSON.stringify(closed), now: p.now },
  );
}

// --- B-07 acknowledge (API-019) ---------------------------------------------------------------------------------

export function acknowledgeGuard(db: D1Database, recordId: string, me: string): Guard {
  return guardExists(
    db,
    'not_acknowledgeable',
    `SELECT 1 FROM record WHERE id = :r AND state = 'submitted' AND ack_state = 'awaiting' AND subject_person_id = :me`,
    { r: recordId, me },
  );
}

export function recordAcknowledged(db: D1Database, recordId: string, expected: number, now: IsoInstant): Stmt {
  return prepare(db, `UPDATE record SET ack_state = 'acknowledged', updated_at = :now, version = :v + 1 WHERE id = :r`, { r: recordId, v: expected, now });
}

/** One acknowledgement per version (uq_acknowledgement_target, D87); late after the due date (D88). */
export function acknowledgementInsert(db: D1Database, p: { id: string; recordId: string; commentCt: string | null; now: IsoInstant; today: IsoDate }): Stmt {
  return prepare(
    db,
    `INSERT INTO acknowledgement (id, target_type, target_id, target_seq, subject_person_id, comment_ct, acknowledged_at, due_on, late)
     SELECT :id, 'record', r.id, r.current_seq, r.subject_person_id, :ct, :now, r.ack_due_on, CASE WHEN :today > r.ack_due_on THEN 1 ELSE 0 END
       FROM record r WHERE r.id = :r`,
    { id: p.id, r: p.recordId, ct: p.commentCt, now: p.now, today: p.today },
  );
}

// --- B-08 amend (API-018) ---------------------------------------------------------------------------------------

export function amendGuard(db: D1Database, recordId: string, me: string): Guard {
  return guardExists(
    db,
    'not_amendable',
    `SELECT 1 FROM record r LEFT JOIN delegation d ON d.id = r.delegation_id
      WHERE r.id = :r AND r.state = 'submitted' AND (r.author_person_id = :me OR d.delegator_person_id = :me)`,
    { r: recordId, me },
  );
}

/** The next version is current, and acknowledgement opens again (D87, CFG-104). */
export function recordAmend(db: D1Database, recordId: string, expected: number, seq: number, s: Shared, now: IsoInstant): Stmt {
  return prepare(
    db,
    `UPDATE record SET current_seq = :seq, record_on = :on, concern_flag = :flag, ack_state = :ack, ack_due_on = :due,
       updated_at = :now, version = :v + 1
     WHERE id = :r`,
    { r: recordId, v: expected, seq, on: s.recordOn, flag: s.concern ? 1 : 0, ack: s.ackState, due: s.ackDueOn, now },
  );
}

// --- API-010: the subject closes their own item -------------------------------------------------------------------

export function ownItemGuard(db: D1Database, itemId: string, me: string): Guard {
  return guardExists(
    db,
    'not_own_open_item',
    `SELECT 1 FROM action_item WHERE id = :i AND subject_person_id = :me AND owner = 'self' AND state = 'open'`,
    { i: itemId, me },
  );
}

export function itemDone(db: D1Database, itemId: string, expected: number, now: IsoInstant): Stmt {
  return prepare(db, `UPDATE action_item SET state = 'done', updated_at = :now, version = :v + 1 WHERE id = :i`, { i: itemId, v: expected, now });
}

export const newId = uuid;
