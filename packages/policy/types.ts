// The policy contract (08 §6.1), as far as the rows built so far need it. Layer 1: pure TypeScript, no I/O and no
// clock; modules load the facts and apply the decision (§6). WI-LL-08 brought the principal; WI-LL-09 the rest.
import type { AccessMode, Role } from '@pms/contracts/api';
import type { Audience } from '@pms/contracts/config';
import type { RECORD_STATE } from '@pms/contracts/enums';
import type { IsoDate } from '@pms/platform/time';

export type { AccessMode, Role } from '@pms/contracts/api';
export type { Audience } from '@pms/contracts/config';

/** A granted role's scope (`role_grant.scope_kind` and `scope_json`): global has neither list. */
export interface RoleScope {
  readonly departments?: readonly string[];
  readonly programmes?: readonly string[];
}

export interface PrincipalRole {
  readonly role: Role;
  readonly scope: RoleScope;
  /** `role_grant.valid_to`: the last business day of the grant, or null (AZ-02). */
  readonly validTo: string | null;
}

/**
 * 08 §6.1. A signed-in principal is active or on notice: the per-request check (§8.3, AZ-11) ends any other
 * session before a principal exists, so H1's other states never reach `decide` from a session.
 */
export interface Principal {
  readonly personId: string;
  readonly status: 'active' | 'on_notice';
  readonly roles: readonly PrincipalRole[];
  /** The end of the 10-minute step-up window (§8.4), while it is open. */
  readonly stepUpUntil?: string;
  readonly sessionIdHash: string;
  readonly mode: AccessMode;
}

/** 06 §2.1's relationships between a principal and a subject, as far as the rows built so far use them. */
export type Rel = 'primary_manager' | 'skip_level' | 'department_head' | 'assigned_reviewer' | 'delegate';

/** How access was given: Self, a relationship or a granted role (06 §2). The audit row's `basis`. */
export type Basis = 'self' | Rel | Role;

/** 06 §12's codes in 08 §6.2's order: none < tech < agg < M < R < C < E. */
export const LEVELS = ['none', 'tech', 'agg', 'M', 'R', 'C', 'E'] as const;
export type Level = (typeof LEVELS)[number];

/** 08 §6.5's views that the check-in contracts define (`RecordView`). */
export type View = 'full' | 'metadata';

/** 08 §6.1's obligations that the check-in rows raise: a content read is audited (AZ-40, D71). */
export interface Obligation {
  readonly kind: 'audit_read';
  /** D71: a participant's re-reads in one IST day are written once; anyone else's every time. */
  readonly dedupe: 'participant_day' | 'per_request';
}

/** 08 §6.1. A denial carries the error code to answer with (AZ-38, H2). */
export type Decision =
  | {
      readonly effect: 'allow';
      readonly basis: Basis;
      readonly level: Level;
      readonly view: View;
      /** Fields of the view's schema to leave out (AZ-37): the contracts' field names. */
      readonly redact: readonly string[];
      readonly obligations: readonly Obligation[];
    }
  | { readonly effect: 'deny'; readonly code: 'FORBIDDEN' | 'MAINTENANCE' | 'READ_ONLY_MODE'; readonly reason: string }
  | { readonly effect: 'not_found'; readonly code: 'NOT_FOUND'; readonly reason: string };

/** The principal's relationships to one subject today, from `relationshipQuery` (08 §6.3). */
export interface RelationshipFacts {
  /** Never Self: `decide` compares the ids (AZ-03). */
  readonly rels: ReadonlySet<Rel>;
  /** The active delegation's `covers_from`, when the principal is the subject's delegate (06 §8). */
  readonly delegationCoversFrom: IsoDate | null;
  /** The subject's department today, for an HRBP's scope. */
  readonly subjectDepartmentId: string | null;
  /** The subject's current joining date (AZ-34); null when they have none. */
  readonly currentPeriodFrom: IsoDate | null;
}

type RecordState = (typeof RECORD_STATE)[number];

/**
 * The programme's `visibility.checkinContent` for a resource (CFG-120): which audiences beyond Self, the manager,
 * the delegate and the reviewer get content. AZ-36 (d): a widening reaches only records created after it, a narrowing
 * every record at once, so for a record pass the audiences both its own programme version and the current one list.
 */
type ProgrammeList = readonly Audience[] | undefined;

/** A check-in `record`, as API-014 to API-020 load it. */
export interface CheckinRecordFacts {
  readonly type: 'checkin';
  /** `record.subject_person_id`. */
  readonly subjectId: string;
  /** `record.author_person_id`. */
  readonly authorId: string;
  /** `delegation.delegator_person_id` through `record.delegation_id`, when a delegate wrote it: B-08 lets them amend too. */
  readonly delegatorId: string | null;
  readonly programmeId: string;
  /** `record.record_on`, the conversation date (AZ-34 and covers_from compare it), never the period's start. */
  readonly recordOn: IsoDate;
  readonly state: RecordState;
  /** `record.current_seq`: 0 until a version is submitted (AZ-55 a). */
  readonly currentSeq: number;
  readonly checkinContent: ProgrammeList;
}

/** A check-in `assignment`, as API-012 loads it. It is dated today. */
export interface CheckinAssignmentFacts {
  readonly type: 'checkin_assignment';
  readonly subjectId: string;
  readonly programmeId: string;
  readonly checkinContent: ProgrammeList;
}

/** An `action_item`, as API-010 loads it, with its origin record's programme. */
export interface ActionItemFacts {
  readonly type: 'action_item';
  readonly subjectId: string;
  readonly programmeId: string;
  /** `action_item.created_on`. */
  readonly createdOn: IsoDate;
  readonly checkinContent: ProgrammeList;
}

export interface CheckinFacts extends RelationshipFacts {
  readonly resource: CheckinRecordFacts | CheckinAssignmentFacts | ActionItemFacts;
  /** AZ-55 e: the principal is the subject's assigned reviewer and that rating window is open. No loader yet (WI-LL-29). */
  readonly reviewerWindowOpen?: boolean;
}
