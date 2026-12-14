// The audit writer (08 §3.12, §5.0, LL-01, LL-27). Each function returns statements and never runs
// them: the caller puts them in its BatchPlan's `audit` list, so the change and its event commit
// together, and a content read commits its event before the content leaves the Worker (AZ-40).
// The subject and on-behalf-of person become refs here, from person_ref (AZ-105). A person with no
// person_ref row gets NULL there: every person has one from the batch that creates them (§A1.2).
import type { Idempotency, Stmt } from '@pms/platform/db';
import { prepare, type SqlValue } from '@pms/platform/db';
import { AppError } from '@pms/platform/errors';
import { uuid } from '@pms/platform/ids';
import { type AuditEvent, type AuditRow, auditRow, type Dedupe, ignoresRepeat } from '../engine/event.ts';

const REF_OF = (param: string) => `(SELECT ref FROM person_ref WHERE person_id = :${param})`;

/** A condition the event waits on: it is written only when `sql` holds as the batch runs (`:name` parameters, bound from `params`). */
export interface AuditWhen {
  readonly sql: string;
  readonly params?: Readonly<Record<string, SqlValue>>;
}

function insertSql(row: AuditRow, ignoreRepeat: boolean, when: AuditWhen | undefined): string {
  const onBehalfOf = row.onBehalfOfPersonId === null ? 'NULL' : REF_OF('onBehalfOfPersonId');
  const subject = row.subjectPersonId === null ? 'NULL' : REF_OF('subjectPersonId');
  const values = `:eventId, :occurredAt, :actorType, :actorRef, ${onBehalfOf}, :sessionIdHash,
  :requestId, :ipPrefix, :uaHash, :action, :resourceType, :resourceIdsJson, ${subject}, :programmeId, :cycleId,
  :basis, :grantId, :decision, :reasonCode, :detailsJson, :dedupeKey`;
  return `INSERT INTO audit_event (event_id, occurred_at, actor_type, actor_person_ref, on_behalf_of_ref, session_id_hash,
  request_id, ip_prefix, ua_hash, action, resource_type, resource_ids_json, subject_person_ref, programme_id, cycle_id,
  basis, grant_id, decision, reason_code, details_json, dedupe_key)
${when === undefined ? `VALUES (${values})` : `SELECT ${values}\nWHERE ${when.sql}`}${
    ignoreRepeat ? '\nON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING' : ''
  }`;
}

function insert(db: D1Database, row: AuditRow, ignoreRepeat: boolean, when: AuditWhen | undefined): Stmt {
  const { onBehalfOfPersonId, subjectPersonId, ...rest } = row;
  const params: Record<string, SqlValue> = { ...rest };
  if (onBehalfOfPersonId !== null) params.onBehalfOfPersonId = onBehalfOfPersonId;
  if (subjectPersonId !== null) params.subjectPersonId = subjectPersonId;
  for (const [name, value] of Object.entries(when?.params ?? {})) {
    if (Object.hasOwn(params, name)) throw new AppError('INTERNAL', { reason: 'audit_when_param_clash' });
    params[name] = value;
  }
  return prepare(db, insertSql(row, ignoreRepeat, when), params);
}

/**
 * One event as one INSERT. Throws INTERNAL (reason `audit_*`) for an event that breaks a rule (AZ-103, D71, LL-04).
 * With `when`, the row is written only if that condition holds when the statement runs, such as `changes() > 0` straight
 * after the UPDATE it records: an event for a write that matched nothing is never made.
 */
export function auditInsert(db: D1Database, event: AuditEvent, dedupe: Dedupe, when?: AuditWhen): Stmt {
  return insert(db, auditRow(event, uuid(), dedupe), ignoresRepeat(dedupe), when);
}

/**
 * The events of one state-changing request with its Idempotency-Key (LL-04, §7.1), such as a bulk
 * release with one event per subject. Only the first carries the key, so a replay fails on that row alone.
 */
export function auditWrite(db: D1Database, idem: Idempotency, events: readonly AuditEvent[]): Stmt[] {
  return events.map((event, i) => auditInsert(db, event, i === 0 ? { kind: 'idem', idem } : { kind: 'none' }));
}
