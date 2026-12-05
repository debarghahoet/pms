// One audit event (06 §13.2, 08 §3.12): its checks, the row it becomes and its de-duplication key.
// Pure: the caller supplies the event id and the instant. People are pseudonymous (AZ-105): the
// actor arrives as its person_ref, which the session principal carries and which an Idempotency-Key
// replay looks up (§7.1); the subject and the on-behalf-of person arrive as person ids and become
// refs inside the statement (dal/events.ts), so a batch that creates a person can audit them too.
import { idemDedupeKey, type Idempotency } from '@pms/platform/db';
import { AppError } from '@pms/platform/errors';
import { isUuid } from '@pms/platform/ids';
import { type IsoInstant, isIsoInstant, istDate } from '@pms/platform/time';
import { type AuditAction, isAuditAction, isReadAction } from './actions.ts';
import { type AuditDetails, detailsJson } from './details.ts';
import { sha256Hex } from './sha256.ts';

export type AuditDecision = 'allow' | 'deny' | 'not_found';

/** The policy engine's `audit_read` obligation for a content read (08 §6.1, §6.2, D71). */
export type ReadDedupe = 'participant_day' | 'per_request';

export type AuditActor =
  /** `onBehalfOfPersonId`: the person a delegate acts for (AZ-68). */
  | { readonly type: 'person'; readonly ref: string; readonly onBehalfOfPersonId?: string }
  | { readonly type: 'break_glass'; readonly ref: string }
  | { readonly type: 'system' };

/** Where an event came from (06 §13.2). Built once per request, or per tick for jobs. */
export interface AuditContext {
  /** X-Request-Id, or the tick's id: joins the event to its log line (§7.1, §15.1). */
  readonly requestId: string;
  /** The session row's `id_hash`: SHA-256 of the session id, as hex. */
  readonly sessionIdHash?: string;
  /** From `ipPrefix()`: /24 for IPv4, /48 for IPv6. */
  readonly ipPrefix?: string;
  /** From `uaHash()`. */
  readonly uaHash?: string;
}

export interface AuditResource {
  /** Lower snake case: `record`, `cycle_window`, `team_change`, … */
  readonly type: string;
  /** The records of the one subject this event covers (06 §13.2), at most 100. */
  readonly ids: readonly string[];
}

export interface AuditEvent {
  /** `occurred_at`: the request's or the tick's now (LL-05). */
  readonly at: IsoInstant;
  readonly actor: AuditActor;
  readonly context: AuditContext;
  readonly action: AuditAction;
  readonly resource: AuditResource;
  /** Whose records these are: one subject per event, so a list writes one event per subject (06 §13.2). */
  readonly subjectPersonId?: string;
  readonly programmeId?: string;
  readonly cycleId?: string;
  /** How access was granted: `self`, `primary_manager`, `case`, `break_glass`, … (06 §13.2). */
  readonly basis?: string;
  /** The case, break-glass, hand-off, split-cycle or delegation grant used. */
  readonly grantId?: string;
  /** `allow` unless given. Denials on protected resources are audited too (AZ-102). */
  readonly decision?: AuditDecision;
  readonly reasonCode?: string;
  readonly details?: AuditDetails;
}

/**
 * How an event is de-duplicated (`dedupe_key`, 08 §3.12):
 * - `idem`: a state-changing request's Idempotency-Key (LL-04). A repeat fails, which is how runBatch spots a replay.
 * - `read`: a content read with the policy's obligation (D71). A participant's repeat the same IST day writes nothing.
 * - `job`: a job's natural key (§5.1, §5.2, §9.3). A re-run of the chunk writes nothing.
 * - `none`: sign-in, denials and other events written once.
 */
export type Dedupe =
  | { readonly kind: 'idem'; readonly idem: Idempotency }
  | { readonly kind: 'read'; readonly mode: ReadDedupe }
  | { readonly kind: 'job'; readonly job: string; readonly parts: readonly string[] }
  | { readonly kind: 'none' };

/** An `audit_event` row before insert. The subject and on-behalf-of person are still person ids. */
export interface AuditRow {
  readonly eventId: string;
  readonly occurredAt: IsoInstant;
  readonly actorType: AuditActor['type'];
  readonly actorRef: string | null;
  readonly onBehalfOfPersonId: string | null;
  readonly sessionIdHash: string | null;
  readonly requestId: string;
  readonly ipPrefix: string | null;
  readonly uaHash: string | null;
  readonly action: AuditAction;
  readonly resourceType: string;
  readonly resourceIdsJson: string;
  readonly subjectPersonId: string | null;
  readonly programmeId: string | null;
  readonly cycleId: string | null;
  readonly basis: string | null;
  readonly grantId: string | null;
  readonly decision: AuditDecision;
  readonly reasonCode: string | null;
  readonly detailsJson: string;
  readonly dedupeKey: string | null;
}

export const MAX_RESOURCE_IDS = 100;

const CODE = /^[a-z][a-z0-9_]{0,59}$/;
const RESOURCE_ID = /^[A-Za-z0-9][A-Za-z0-9._:|-]{0,99}$/;
const REQUEST_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const SHA256_HEX = /^[0-9a-f]{64}$/;
const IPV4_PREFIX = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}0\/24$/;
const IPV6_PREFIX = /^(?:(?:0|[1-9a-f][0-9a-f]{0,3}):){3}:\/48$/;
const JOB_ID = /^JOB-\d{2}$/;
const KEY_PART = /^[A-Za-z0-9][A-Za-z0-9._:+|-]{0,99}$/; // ids, dates and slots such as 2026-12-05T02:00+05:30
const DECISIONS: ReadonlySet<string> = new Set<AuditDecision>(['allow', 'deny', 'not_found']);

function bug(reason: string): AppError {
  return new AppError('INTERNAL', { reason });
}

function uuidOrNull(v: string | undefined, reason: string): string | null {
  if (v === undefined) return null;
  if (!isUuid(v)) throw bug(reason);
  return v;
}

function matchOrNull(v: string | undefined, pattern: RegExp, reason: string): string | null {
  if (v === undefined) return null;
  if (!pattern.test(v)) throw bug(reason);
  return v;
}

function actorFields(actor: AuditActor): Pick<AuditRow, 'actorType' | 'actorRef' | 'onBehalfOfPersonId'> {
  switch (actor.type) {
    case 'person':
      if (!isUuid(actor.ref)) throw bug('audit_actor_ref');
      return { actorType: 'person', actorRef: actor.ref, onBehalfOfPersonId: uuidOrNull(actor.onBehalfOfPersonId, 'audit_person_id') };
    case 'break_glass':
      if (!isUuid(actor.ref)) throw bug('audit_actor_ref');
      return { actorType: 'break_glass', actorRef: actor.ref, onBehalfOfPersonId: null };
    case 'system':
      return { actorType: 'system', actorRef: null, onBehalfOfPersonId: null };
    default:
      throw bug('audit_actor_type');
  }
}

function resourceIdsJson(resource: AuditResource): string {
  const { type, ids } = resource;
  if (!CODE.test(type) || !Array.isArray(ids) || ids.length > MAX_RESOURCE_IDS) throw bug('audit_resource');
  if (!ids.every((id) => typeof id === 'string' && RESOURCE_ID.test(id)) || new Set(ids).size !== ids.length) throw bug('audit_resource');
  return JSON.stringify(ids);
}

/** D71: a participant's own allowed reads of the same records, by the same action, on one IST day. */
function participantDayKey(event: AuditEvent): string {
  // Only the policy's participants collapse: never a delegate, a grant (AZ-60, AZ-62: each view under a
  // case is listed), break-glass, a system actor or a denial.
  const { actor } = event;
  if (actor.type !== 'person' || actor.onBehalfOfPersonId !== undefined || event.grantId !== undefined || (event.decision ?? 'allow') !== 'allow') {
    throw bug('audit_read_not_participant');
  }
  const ids = [...event.resource.ids].sort();
  const [only] = ids;
  if (only === undefined) throw bug('audit_resource');
  // One record is named as it is; a set of records (a history page) by the SHA-256 of its sorted ids.
  const target = ids.length === 1 ? only : `sha256:${sha256Hex(ids.join('\n'))}`;
  return `read:${istDate(event.at)}:${actor.ref}:${event.action}:${event.resource.type}:${target}`;
}

function dedupeKey(event: AuditEvent, actorRef: string | null, dedupe: Dedupe): string | null {
  const read = isReadAction(event.action);
  switch (dedupe.kind) {
    case 'idem':
      if (read) throw bug('audit_read_action');
      if (actorRef === null || actorRef !== dedupe.idem.actorRef) throw bug('audit_idem_actor');
      if (!isUuid(dedupe.idem.key)) throw bug('audit_idem_key');
      return idemDedupeKey(dedupe.idem);
    case 'read':
      if (!read) throw bug('audit_read_action');
      if (dedupe.mode === 'per_request') return null;
      if (dedupe.mode !== 'participant_day') throw bug('audit_read_dedupe');
      return participantDayKey(event);
    case 'job':
      if (read) throw bug('audit_read_action');
      if (event.actor.type !== 'system') throw bug('audit_job_actor');
      if (!JOB_ID.test(dedupe.job) || dedupe.parts.length === 0 || !dedupe.parts.every((p) => KEY_PART.test(p))) throw bug('audit_job_key');
      return `job:${dedupe.job}:${dedupe.parts.join(':')}`;
    case 'none':
      if (read) throw bug('audit_read_action'); // a `.view` is a content read: §6.7 lists it, so D71 decides its grain
      return null;
    default:
      throw bug('audit_dedupe_kind');
  }
}

/** Checks an event and returns its row. Every failure is a caller bug: INTERNAL with an `audit_*` reason. */
export function auditRow(event: AuditEvent, eventId: string, dedupe: Dedupe): AuditRow {
  if (!isUuid(eventId)) throw bug('audit_event_id');
  if (typeof event.at !== 'string' || !isIsoInstant(event.at)) throw bug('audit_instant');
  if (!isAuditAction(event.action)) throw bug('audit_action_unknown');
  const decision = event.decision ?? 'allow';
  if (!DECISIONS.has(decision)) throw bug('audit_decision');
  const actor = actorFields(event.actor);
  const { context } = event;
  if (typeof context.requestId !== 'string' || !REQUEST_ID.test(context.requestId)) throw bug('audit_context');
  const ipPrefix = context.ipPrefix;
  if (ipPrefix !== undefined && !IPV4_PREFIX.test(ipPrefix) && !IPV6_PREFIX.test(ipPrefix)) throw bug('audit_context');
  return {
    eventId,
    occurredAt: event.at,
    ...actor,
    sessionIdHash: matchOrNull(context.sessionIdHash, SHA256_HEX, 'audit_context'),
    requestId: context.requestId,
    ipPrefix: ipPrefix ?? null,
    uaHash: matchOrNull(context.uaHash, SHA256_HEX, 'audit_context'),
    action: event.action,
    resourceType: event.resource.type,
    resourceIdsJson: resourceIdsJson(event.resource),
    subjectPersonId: uuidOrNull(event.subjectPersonId, 'audit_person_id'),
    programmeId: uuidOrNull(event.programmeId, 'audit_id'),
    cycleId: uuidOrNull(event.cycleId, 'audit_id'),
    basis: matchOrNull(event.basis, CODE, 'audit_code'),
    grantId: uuidOrNull(event.grantId, 'audit_id'),
    decision,
    reasonCode: matchOrNull(event.reasonCode, CODE, 'audit_code'),
    detailsJson: detailsJson(event.details),
    dedupeKey: dedupeKey(event, actor.actorRef, dedupe),
  };
}

/** `idem` rows must fail on a repeat: that UNIQUE failure is runBatch's replay signal (§5.0). Read and job keys skip it. */
export function ignoresRepeat(dedupe: Dedupe): boolean {
  return dedupe.kind === 'read' || dedupe.kind === 'job';
}
