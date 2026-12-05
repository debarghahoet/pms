// Manager-kept teams after D10 (08 §A3, WI-LL-11; API-131 to API-139). Managers add joiners, record notice and exits,
// and ask to move someone; only the receiving manager accepts a move (D50); HR is told and corrects, but doesn't
// approve. 08 gives each route, its callers and its effects. The bodies and the TeamChange view are (proposal) until
// 09 adds the team-maintenance flow on SCR-06 (T-042). The schemas check shape only: the guards (allowed email domains,
// BR-04's subtree, one open move, dates against today) answer with 08 §7.2's codes.
import { z } from 'zod';
import { EMPLOYMENT_TYPE, TEAM_CHANGE_KIND, TEAM_CHANGE_REQUESTED_BY_ROLE, TEAM_CHANGE_STATE } from '../enums.ts';
import { BusinessDate, EmptyBody, type Endpoint, Id, Instant, ListQuery, page, ReasonCode } from './http.ts';
import { PersonRef } from './refs.ts';
import { DisplayName } from './session.ts';

/** `person.designation`, as shown; the same bound as a profile's designation defaults (08 §4.3). */
const Designation = z.string().trim().min(1).max(80);
/** A type a manager knows; `unknown` exists only for rows the people load couldn't map (08 §A3). */
const KnownEmploymentType = z.enum(EMPLOYMENT_TYPE).exclude(['unknown']);

/**
 * API-131. A joiner is `pre_joining` until `joinedOn`. A manager adds to their own team: the first primary line goes to
 * them, and the department defaults to theirs. `managerId` is for an HR admin, who names the manager (proposal: 08
 * sends the line "to the requester", which doesn't fit an HR admin). The work email is lower-cased here, as
 * `person.work_email` requires.
 */
export const JoinerBody = z.strictObject({
  displayName: DisplayName,
  workEmail: z.email().max(254).toLowerCase(),
  employeeNumber: z.string().trim().min(1).max(40).optional(), // NULL until a later load matches it (§A1.2)
  designation: Designation.optional(),
  departmentId: Id.optional(),
  employmentType: KnownEmploymentType,
  joinedOn: BusinessDate,
  managerId: Id.optional(),
});
export type JoinerBody = z.infer<typeof JoinerBody>;

/** API-132: notice from `effectiveOn` (`on_notice_since`), with AZ-19's effects; a later date is `scheduled`. */
export const NoticeBody = z.strictObject({ effectiveOn: BusinessDate });
/** API-134: `effectiveOn` is the exit date; access ends at 23:59:59 IST that day (AZ-11). A reason is required. */
export const ExitBody = z.strictObject({ effectiveOn: BusinessDate, reasonCode: ReasonCode });
/** API-135: a move to `toManagerId` from `effectiveOn`. The department stays unless the request names one (D24). */
export const MoveBody = z.strictObject({ toManagerId: Id, effectiveOn: BusinessDate, toDepartmentId: Id.optional() });
/** API-136: the receiving manager's answer (D50). */
export const MoveDecisionBody = z.strictObject({ decision: z.enum(['accept', 'decline']) });

/**
 * API-139: what an HR correction may change, limited to what the schema records with a `team_change_id`: the primary
 * line (`reporting_line`), the department, designation and employment type (`person_attribute_history`), and the
 * employment period's dates (`employment_period`). Notice and exit stay with API-132 to API-134, which HR admins may
 * also call (proposal).
 */
export const CorrectionChanges = z
  .strictObject({
    managerId: Id.optional(),
    departmentId: Id.optional(),
    designation: Designation.optional(),
    employmentType: KnownEmploymentType.optional(),
    joinedOn: BusinessDate.optional(),
    exitedOn: BusinessDate.optional(),
  })
  .refine((c) => Object.values(c).some((v) => v !== undefined), 'change at least one thing');
export const CorrectionBody = z.strictObject({ effectiveOn: BusinessDate, reasonCode: ReasonCode, changes: CorrectionChanges });
export type CorrectionBody = z.infer<typeof CorrectionBody>;

/**
 * API-138's `role`: the caller's side of a change, as API-027's `role` is (proposal). `receiver` lists moves to the
 * caller; `requester` lists the changes they asked for. Without it, the caller's whole scope: both sides for a
 * manager, every change for an HR admin, and the changes in scope for an HRBP.
 */
export const TEAM_CHANGE_ROLES = ['requester', 'receiver'] as const;
export const TeamChangeQuery = ListQuery.extend({ state: z.enum(TEAM_CHANGE_STATE).optional(), role: z.enum(TEAM_CHANGE_ROLES).optional() });

/**
 * One `team_change` row as metadata (06 §7.1), for the HR feed and each write's answer (proposal). `details_json`'s
 * codes stay on the server; a correction's new values live on the person.
 */
export const TeamChange = z.strictObject({
  id: Id,
  kind: z.enum(TEAM_CHANGE_KIND),
  state: z.enum(TEAM_CHANGE_STATE),
  subject: PersonRef,
  requestedBy: PersonRef,
  requestedByRole: z.enum(TEAM_CHANGE_REQUESTED_BY_ROLE),
  fromManager: PersonRef.nullable(), // a move: the primary manager on the effective date
  toManager: PersonRef.nullable(), // a move: the receiver, who alone decides (D50)
  toDepartmentId: Id.nullable(),
  effectiveOn: BusinessDate,
  expiresOn: BusinessDate.nullable(), // a move unanswered by then expires (proposal: 14 days)
  reasonCode: ReasonCode.nullable(),
  decidedAt: Instant.nullable(),
  appliedAt: Instant.nullable(),
  correctedById: Id.nullable(), // the HR correction that later changed this result
});
export type TeamChange = z.infer<typeof TeamChange>;

const PersonParams = z.strictObject({ id: Id });
const TeamChangeParams = z.strictObject({ id: Id });

export const TEAM_ENDPOINTS = {
  'API-131': { id: 'API-131', method: 'POST', path: '/api/v1/team/joiners', body: JoinerBody, response: TeamChange },
  'API-132': { id: 'API-132', method: 'POST', path: '/api/v1/people/:id/notice', params: PersonParams, body: NoticeBody, response: TeamChange },
  'API-133': { id: 'API-133', method: 'POST', path: '/api/v1/people/:id/notice/withdraw', params: PersonParams, body: EmptyBody, response: TeamChange },
  'API-134': { id: 'API-134', method: 'POST', path: '/api/v1/people/:id/exit', params: PersonParams, body: ExitBody, response: TeamChange },
  'API-135': { id: 'API-135', method: 'POST', path: '/api/v1/people/:id/moves', params: PersonParams, body: MoveBody, response: TeamChange },
  'API-136': { id: 'API-136', method: 'POST', path: '/api/v1/team-changes/:id/decide', params: TeamChangeParams, body: MoveDecisionBody, response: TeamChange },
  'API-137': { id: 'API-137', method: 'POST', path: '/api/v1/team-changes/:id/withdraw', params: TeamChangeParams, body: EmptyBody, response: TeamChange },
  'API-138': { id: 'API-138', method: 'GET', path: '/api/v1/team-changes', query: TeamChangeQuery, response: page(TeamChange) },
  'API-139': { id: 'API-139', method: 'POST', path: '/api/v1/people/:id/corrections', params: PersonParams, body: CorrectionBody, response: TeamChange },
} as const satisfies Record<string, Endpoint>;
