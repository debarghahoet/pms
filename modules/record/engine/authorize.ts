// The record module's adapter to the policy's check-in rows (06 §12.1, §12.2; 08 §6): `record.read` is decided by
// packages/policy's `decide` (WI-LL-09), so the matrix has one source. Default deny. A principal with no basis at all
// gets NOT_FOUND, so the record's existence doesn't leak; one with a basis who may not do this gets FORBIDDEN (08
// §6.2, AZ-38). Relationships are today's (AZ-33). Two rules stay here, ahead of the policy: a discarded draft is
// gone, and a draft is its author's whatever their relationship today (AZ-55 a). The writes and the start keep their
// identity rules below (B-03 to B-08); the guards check the rest. Not applied yet: H2 and H11, as the request's
// context carries neither the access mode nor the principal's status; the assigned reviewer (no window loader).
import { ROLES, type Role } from '@pms/contracts/api';
import { type Audience, CONTENT_CEILING } from '@pms/contracts/config';
import { AppError } from '@pms/platform/errors';
import type { IsoDate, IsoInstant } from '@pms/platform/time';
import { type CheckinFacts, decide, type Basis as PolicyBasis, type Principal, type PrincipalRole, type Rel, type RoleScope } from '@pms/policy';

/** A role grant in force today (role_grant, active and within its dates). */
export interface ActiveRole {
  readonly role: string;
  readonly scopeKind: 'global' | 'departments' | 'programme';
  /** Department or programme ids. */
  readonly scope: readonly string[];
}

/** The principal's relationships to one subject, read at request time (dal/facts.ts). */
export interface Relations {
  readonly self: boolean;
  readonly primaryManager: boolean;
  readonly skipLevel: boolean;
  readonly departmentHead: boolean;
  /** The principal's active delegation for this subject (AZ-63 to AZ-69). */
  readonly delegation: { readonly id: string; readonly delegatorPersonId: string; readonly coversFrom: IsoDate } | null;
  /** The subject's current employment period: content before it is a former employment's (AZ-34). */
  readonly subjectJoinedOn: IsoDate | null;
  readonly subjectDepartmentId: string | null;
  readonly roles: readonly ActiveRole[];
}

/** The audit's basis: the policy's, and `author` for a draft its author reads, edits or submits. */
export type Basis = PolicyBasis | 'author';

export interface ReadAccess {
  readonly view: 'full' | 'metadata';
  readonly basis: Basis;
  /** The delegation a delegate reads through: the audit's grant (AZ-60, AZ-68). */
  readonly delegationId?: string;
}

/** `record.read` as the module uses it: the access, and the rest of the policy's answer. */
export interface ReadDecision {
  /** Null when the principal reads nothing of the record. */
  readonly access: ReadAccess | null;
  /** Whether the principal may know the record exists: a refusal is then FORBIDDEN, otherwise NOT_FOUND (AZ-38). */
  readonly known: boolean;
  /** Fields the view leaves out (AZ-37), by the contracts' names: on metadata, the concern flag (06 §7.1, AZ-54). */
  readonly redact: readonly string[];
  /** D71's grain for a full view's `.view` event: a participant's re-reads in an IST day once, anyone else's each time. */
  readonly dedupe: 'participant_day' | 'per_request' | null;
}

/** What the rules need of a record. */
export interface RecordFacts {
  readonly state: 'draft' | 'submitted' | 'discarded';
  readonly subjectPersonId: string;
  readonly authorPersonId: string;
  readonly programmeId: string;
  readonly recordOn: IsoDate;
  /** The record's delegation's delegator, who may amend what their delegate wrote (B-08). */
  readonly delegatorPersonId: string | null;
}

/** 06 §12.2: "M" on check-ins and action items for HR admin, HRBP in scope and the programme's owner. */
function metadataRole(rel: Relations, programmeId: string): Basis | null {
  for (const r of rel.roles) {
    if (r.role === 'hr_admin') return 'hr_admin';
    if (r.role === 'hrbp' && rel.subjectDepartmentId !== null && r.scope.includes(rel.subjectDepartmentId)) return 'hrbp';
    if (r.role === 'programme_owner' && r.scope.includes(programmeId)) return 'programme_owner';
  }
  return null;
}

/** 06 §12.1 "Check-in metadata and completion": every relationship reads it; delegates for their named reports. */
function metadataRelation(rel: Relations): Basis | null {
  if (rel.self) return 'self';
  if (rel.primaryManager) return 'primary_manager';
  if (rel.delegation) return 'delegate';
  if (rel.departmentHead) return 'department_head';
  if (rel.skipLevel) return 'skip_level';
  return null;
}

const KNOWN_ROLES: ReadonlySet<string> = new Set<string>(ROLES);

/** A grant as the policy reads it: its scope by kind; the loader has already kept only grants in force today. */
function principalRole(g: ActiveRole): PrincipalRole[] {
  if (!KNOWN_ROLES.has(g.role)) return [];
  const scope: RoleScope = g.scopeKind === 'departments' ? { departments: g.scope } : g.scopeKind === 'programme' ? { programmes: g.scope } : {};
  return [{ role: g.role as Role, scope, validTo: null }];
}

/** The principal as far as the module knows it: H2's mode and H11's status aren't in the request's context yet. */
function principalOf(me: string, rel: Relations): Principal {
  return { personId: me, status: 'active', roles: rel.roles.flatMap(principalRole), sessionIdHash: '', mode: 'normal' };
}

/**
 * The record and today's relationships as the policy's facts. `rel.self` makes the principal the subject. A check-in
 * is a draft exactly until its first submission (B-04), so its state gives AZ-55 a's `current_seq` of 0.
 */
function checkinFacts(me: string, r: RecordFacts, rel: Relations, audiences: readonly Audience[]): CheckinFacts {
  const rels = new Set<Rel>();
  if (rel.primaryManager) rels.add('primary_manager');
  if (rel.skipLevel) rels.add('skip_level');
  if (rel.departmentHead) rels.add('department_head');
  if (rel.delegation !== null) rels.add('delegate');
  return {
    rels,
    delegationCoversFrom: rel.delegation?.coversFrom ?? null,
    subjectDepartmentId: rel.subjectDepartmentId,
    currentPeriodFrom: rel.subjectJoinedOn,
    resource: {
      type: 'checkin',
      subjectId: rel.self ? me : r.subjectPersonId,
      authorId: r.authorPersonId,
      delegatorId: r.delegatorPersonId,
      programmeId: r.programmeId,
      recordOn: r.recordOn,
      state: r.state,
      currentSeq: r.state === 'draft' ? 0 : 1,
      checkinContent: audiences,
    },
  };
}

/** The policy dates a record by its `record_on` (AZ-34, covers_from); only an assignment is dated by the clock. */
const datedOn = (r: RecordFacts): IsoInstant => `${r.recordOn}T00:00:00.000Z` as IsoInstant;

const GONE: ReadDecision = { access: null, known: false, redact: [], dedupe: null };

/**
 * `record.read` for a check-in, decided by the policy (06 §12.1, §12.2; AZ-34, AZ-36, AZ-55 a, AZ-65): a submitted
 * check-in's content goes to the audiences the programme lists (`checkinContent`, within 06 §7.1's ceiling, D56);
 * the rest of the matrix reads metadata; a record from an earlier employment period is an HR admin's metadata alone.
 */
export function readDecision(me: string, r: RecordFacts, rel: Relations, audiences: readonly Audience[] = CONTENT_CEILING.checkinContent): ReadDecision {
  if (r.state === 'discarded') return GONE; // B-06: a discarded draft is gone
  if (r.state === 'draft' && r.authorPersonId === me) return { access: { view: 'full', basis: 'author' }, known: true, redact: [], dedupe: 'participant_day' };
  const d = decide(principalOf(me, rel), 'record.read', checkinFacts(me, r, rel, audiences), datedOn(r));
  if (d.effect !== 'allow') return { ...GONE, known: d.effect === 'deny' };
  const delegationId = d.basis === 'delegate' ? rel.delegation?.id : undefined;
  const access: ReadAccess = { view: d.view, basis: d.basis, ...(delegationId === undefined ? {} : { delegationId }) };
  const audit = d.obligations.find((o) => o.kind === 'audit_read');
  return { access, known: true, redact: d.redact, dedupe: audit?.dedupe ?? null };
}

/** `readDecision`'s access alone. */
export function readAccess(me: string, r: RecordFacts, rel: Relations, audiences: readonly Audience[] = CONTENT_CEILING.checkinContent): ReadAccess | null {
  return readDecision(me, r, rel, audiences).access;
}

/** A refusal: FORBIDDEN when the principal may read the record, NOT_FOUND when not even that (08 §6.1). */
export function refusal(readable: boolean, reason: string): AppError {
  return readable ? new AppError('FORBIDDEN', { reason }) : new AppError('NOT_FOUND', { reason });
}

export type WriteAction = 'record.edit' | 'record.submit' | 'record.amend' | 'record.acknowledge';

/**
 * Who may write (06 §12.1, 08 §5.4): the author edits, saves and submits their draft (a delegate's ends with the
 * delegation, which the batch's guard checks); the author or the delegator they acted for amends (B-08); the subject
 * acknowledges (B-07). Throws the refusal; the state each write needs is its batch's guard.
 */
export function assertMayWrite(action: WriteAction, me: string, r: RecordFacts, readable: boolean): void {
  const allowed =
    action === 'record.acknowledge'
      ? r.subjectPersonId === me
      : action === 'record.amend'
        ? r.authorPersonId === me || r.delegatorPersonId === me
        : r.authorPersonId === me;
  if (!allowed) throw refusal(readable, `policy:${action}`);
}

/** `assignment.start` (B-03): the accountable reviewer, or a delegate acting for them (BR-35, AZ-65). */
export function startBasis(me: string, accountablePersonId: string, rel: Relations): { readonly basis: Basis; readonly delegation: Relations['delegation'] } | null {
  if (accountablePersonId === me) return { basis: 'primary_manager', delegation: null };
  if (rel.delegation?.delegatorPersonId === accountablePersonId) return { basis: 'delegate', delegation: rel.delegation };
  return null;
}

/** Whether the principal may know a subject's assignment or item exists: any relationship or an "M" role. */
export const knowsSubject = (rel: Relations, programmeId: string): boolean => metadataRelation(rel) !== null || metadataRole(rel, programmeId) !== null;
