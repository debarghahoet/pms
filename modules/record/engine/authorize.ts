// The check-in rows of the policy matrix (06 §12.1, §12.2; 08 §6), as one small adapter until packages/policy has
// them (WI-LL-09). Default deny. A principal who may read nothing of the record gets NOT_FOUND, so its existence
// doesn't leak; one who may read it but not do this gets FORBIDDEN (08 §6.1). Relationships are today's (AZ-33).
// Not here, and the policy's to add: H1 to H7, step-up, sessions on notice, the assigned reviewer during a rating
// window (PM-17), hand-off grants (AZ-72) and cases (HR content through a case).
import { type Audience, CONTENT_CEILING } from '@pms/contracts/config';
import { AppError } from '@pms/platform/errors';
import type { IsoDate } from '@pms/platform/time';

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

export type Basis = 'self' | 'author' | 'primary_manager' | 'delegate' | 'department_head' | 'skip_level' | 'hr_admin' | 'hrbp' | 'programme_owner';

export interface ReadAccess {
  readonly view: 'full' | 'metadata';
  readonly basis: Basis;
  /** The delegation a delegate reads through: the audit's grant (AZ-60, AZ-68). */
  readonly delegationId?: string;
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

/**
 * `record.read` for a check-in (06 §12.1, AZ-55 a, AZ-34, AZ-65). A draft is its author's alone; others with a
 * relationship see that it exists. A submitted check-in's content goes to the audiences the programme lists
 * (`checkinContent`, within 06 §7.1's ceiling, D56): self, then the manager, the delegate from `covers_from`, the
 * department head and the skip-level. The rest of 06 §12.1 and §12.2 reads metadata. A record from an earlier
 * employment period is HR's alone, as metadata (AZ-34, D23). A discarded draft is gone.
 */
export function readAccess(me: string, r: RecordFacts, rel: Relations, audiences: readonly Audience[] = CONTENT_CEILING.checkinContent): ReadAccess | null {
  if (r.state === 'discarded') return null;
  if (r.state === 'draft' && r.authorPersonId === me) return { view: 'full', basis: 'author' };
  if (rel.subjectJoinedOn !== null && r.recordOn < rel.subjectJoinedOn) {
    return rel.roles.some((x) => x.role === 'hr_admin') ? { view: 'metadata', basis: 'hr_admin' } : null;
  }
  if (r.state === 'submitted') {
    const listed = new Set(audiences);
    if (rel.self && listed.has('self')) return { view: 'full', basis: 'self' };
    if (rel.primaryManager && listed.has('primary_manager')) return { view: 'full', basis: 'primary_manager' };
    if (rel.delegation && listed.has('delegate') && r.recordOn >= rel.delegation.coversFrom) {
      return { view: 'full', basis: 'delegate', delegationId: rel.delegation.id };
    }
    if (rel.departmentHead && listed.has('department_head')) return { view: 'full', basis: 'department_head' };
    if (rel.skipLevel && listed.has('skip_level')) return { view: 'full', basis: 'skip_level' };
  }
  const basis = metadataRelation(rel) ?? metadataRole(rel, r.programmeId);
  if (basis === null) return null;
  return basis === 'delegate' && rel.delegation ? { view: 'metadata', basis, delegationId: rel.delegation.id } : { view: 'metadata', basis };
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
