// access (08 §3.5 with §A1.2 and §A1.7): sessions, approvals, grants, delegation and the global mode.
import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text, unique, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { bizDate, checks, flag, instant, isDate, isInstant, oneOf, ref, std, withoutRowid } from './_table.ts';
import {
  ACCESS_MODE,
  APPROVAL_KIND,
  APPROVAL_STATE,
  APPROVER_SLOT,
  BREAK_GLASS_MODE,
  BREAK_GLASS_STATE,
  CASE_GRANT_STATE,
  CASE_OUTCOME,
  CASE_REASON_CATEGORY,
  DELEGATION_CREATED_BY_ROLE,
  DELEGATION_STATE,
  HANDOFF_GRANT_STATE,
  ROLE,
  ROLE_GRANT_STATE,
  ROLE_SCOPE_KIND,
  SESSION_VIA,
  SPLIT_RATING_GRANT_STATE,
} from './enums.ts';

/** AZ-13, AZ-14; hot (LL-08). §A1.9: `via` says how the session signed in (§A4.1a: 'persona' on staging only). */
export const session = withoutRowid(
  sqliteTable(
    'session',
    {
      idHash: text('id_hash').primaryKey(), // hex SHA-256(session id ‖ SESSION_PEPPER)
      personId: ref('person_id', 'person').notNull(),
      createdAt: instant('created_at').notNull(),
      lastActivityAt: instant('last_activity_at').notNull(), // written at most every 5 minutes
      absoluteExpiresAt: instant('absolute_expires_at').notNull(), // created + 8 h
      idleLimitS: integer('idle_limit_s').notNull(),
      privileged: flag('privileged').notNull(),
      stepUpAt: instant('step_up_at'),
      authTimeAt: instant('auth_time_at'),
      ipPrefix: text('ip_prefix').notNull(), // /24 or /48
      uaHash: text('ua_hash').notNull(),
      via: text('via', { enum: SESSION_VIA }).notNull().default('google'),
    },
    (t) => [
      ...checks(t),
      oneOf(t.idleLimitS, [900, 1800]),
      isInstant(t.stepUpAt),
      isInstant(t.authTimeAt),
      index('ix_session_person').on(t.personId, t.createdAt),
    ],
  ),
);

/** SCR-18: one row per pending decision. §A1.7: each approver fills a named slot, perhaps as a stand-in. */
export const approval = sqliteTable(
  'approval',
  {
    id: text('id').primaryKey(),
    kind: text('kind', { enum: APPROVAL_KIND }).notNull(),
    targetId: text('target_id').notNull(),
    subjectPersonId: ref('subject_person_id', 'person'), // whose data it concerns, if any
    requestedByPersonId: ref('requested_by_person_id', 'person').notNull(),
    approverRolesJson: text('approver_roles_json').notNull(),
    approvalsNeeded: integer('approvals_needed').notNull(),
    firstApproverPersonId: ref('first_approver_person_id', 'person'),
    firstApprovedAt: instant('first_approved_at'),
    firstApproverSlot: text('first_approver_slot', { enum: APPROVER_SLOT }),
    firstApproverStandin: flag('first_approver_standin').notNull().default(false), // a Leadership member standing in (D53)
    secondApproverPersonId: ref('second_approver_person_id', 'person'),
    secondApprovedAt: instant('second_approved_at'),
    secondApproverSlot: text('second_approver_slot', { enum: APPROVER_SLOT }),
    secondApproverStandin: flag('second_approver_standin').notNull().default(false),
    state: text('state', { enum: APPROVAL_STATE }).notNull(),
    decidedReasonCode: text('decided_reason_code'),
    expiresAt: instant('expires_at').notNull(),
    ...std(),
  },
  (t) => [
    ...checks(t),
    oneOf(t.approvalsNeeded, [1, 2]),
    isInstant(t.firstApprovedAt),
    isInstant(t.secondApprovedAt),
    check(
      'approval_first_approver',
      sql`${t.firstApproverPersonId} IS NULL OR ${t.firstApproverPersonId} NOT IN (${t.requestedByPersonId}, COALESCE(${t.subjectPersonId}, ''))`,
    ),
    check(
      'approval_second_approver', // H10
      sql`${t.secondApproverPersonId} IS NULL OR ${t.secondApproverPersonId} NOT IN
        (${t.requestedByPersonId}, ${t.firstApproverPersonId}, COALESCE(${t.subjectPersonId}, ''))`,
    ),
    check('approval_case_two', sql`${t.kind} NOT IN ('case_grant','case_extend') OR ${t.approvalsNeeded} = 2`),
    check(
      'approval_case_first_slot',
      sql`${t.kind} NOT IN ('case_grant','case_extend') OR ${t.firstApproverSlot} IS NULL
        OR ${t.firstApproverSlot} IN ('hr_sponsor','department_head')`,
    ),
    check(
      'approval_case_second_slot',
      sql`${t.kind} NOT IN ('case_grant','case_extend') OR ${t.secondApproverSlot} IS NULL
        OR ${t.secondApproverSlot} IN ('hr_sponsor','department_head')`,
    ),
    check(
      'approval_slots_differ',
      sql`${t.firstApproverSlot} IS NULL OR ${t.secondApproverSlot} IS NULL OR ${t.firstApproverSlot} <> ${t.secondApproverSlot}`,
    ),
    uniqueIndex('ux_approval_pending').on(t.kind, t.targetId).where(sql`${t.state} = 'pending'`),
    index('ix_approval_state').on(t.state, t.kind, t.createdAt),
  ],
);

/** 06 §4; reviewed quarterly (AZ-05). §A1.2: no data steward (D10). */
export const roleGrant = sqliteTable(
  'role_grant',
  {
    id: text('id').primaryKey(),
    personId: ref('person_id', 'person').notNull(),
    role: text('role', { enum: ROLE }).notNull(),
    scopeKind: text('scope_kind', { enum: ROLE_SCOPE_KIND }).notNull(),
    scopeJson: text('scope_json').notNull().default('[]'), // department or programme ids
    state: text('state', { enum: ROLE_GRANT_STATE }).notNull(),
    validFrom: bizDate('valid_from').notNull(),
    validTo: bizDate('valid_to'),
    requestedByPersonId: ref('requested_by_person_id', 'person').notNull(),
    approvalId: ref('approval_id', 'approval'),
    suspendedReasonCode: text('suspended_reason_code'), // 'on_notice' (AZ-19)
    bootstrap: flag('bootstrap').notNull().default(false), // AZ-04: the first HR admin (§13.4)
    ...std(),
  },
  (t) => [
    ...checks(t),
    isDate(t.validFrom),
    isDate(t.validTo),
    check('role_grant_programme_owner', sql`${t.role} <> 'programme_owner' OR ${t.scopeKind} = 'programme'`),
    check('role_grant_hrbp', sql`${t.role} <> 'hrbp' OR ${t.scopeKind} = 'departments'`),
    check('role_grant_bootstrap_role', sql`${t.bootstrap} = 0 OR ${t.role} IN ('system_admin','hr_admin')`),
    check('role_grant_active', sql`${t.state} <> 'active' OR ${t.approvalId} IS NOT NULL OR ${t.bootstrap} = 1`), // §13.4
    uniqueIndex('ux_role_grant_bootstrap').on(t.role).where(sql`${t.bootstrap} = 1`), // one bootstrap grant per role (AZ-04)
    index('ix_role_grant_person').on(t.personId, t.state),
    index('ix_role_grant_role').on(t.role, t.state),
  ],
);

/** AZ-63 to AZ-69. §A1.9: covers_from uses the year start from the pinned Company settings. */
export const delegation = sqliteTable(
  'delegation',
  {
    id: text('id').primaryKey(),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    delegatorPersonId: ref('delegator_person_id', 'person').notNull(), // the primary manager when created
    delegatePersonId: ref('delegate_person_id', 'person').notNull(),
    createdByRole: text('created_by_role', { enum: DELEGATION_CREATED_BY_ROLE }).notNull(),
    validFrom: bizDate('valid_from').notNull(),
    validTo: bizDate('valid_to').notNull(),
    coversFrom: bizDate('covers_from').notNull(), // the year start or the joining date
    state: text('state', { enum: DELEGATION_STATE }).notNull(),
    endReasonCode: text('end_reason_code'),
    endedAt: instant('ended_at'),
    endWarnedAt: instant('end_warned_at'), // AZ-67 errata: the 3-day warning was sent
    ...std(),
  },
  (t) => [
    ...checks(t),
    isDate(t.validFrom),
    isDate(t.validTo),
    isDate(t.coversFrom),
    isInstant(t.endedAt),
    isInstant(t.endWarnedAt),
    check('delegation_delegate', sql`${t.delegatePersonId} NOT IN (${t.subjectPersonId}, ${t.delegatorPersonId})`),
    check('delegation_length', sql`julianday(${t.validTo}) - julianday(${t.validFrom}) BETWEEN 1 AND 183`),
    uniqueIndex('ux_delegation_active').on(t.subjectPersonId).where(sql`${t.state} = 'active'`),
    index('ix_delegation_delegate').on(t.delegatePersonId, t.state),
    index('ix_delegation_delegator').on(t.delegatorPersonId, t.state),
  ],
);

/** M4, D7; precedence in AZ-73. */
export const reviewerOverride = sqliteTable(
  'reviewer_override',
  {
    id: text('id').primaryKey(),
    programmeId: ref('programme_id', 'programme').notNull(),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    reviewerPersonId: ref('reviewer_person_id', 'person').notNull(),
    validFrom: bizDate('valid_from').notNull(),
    validTo: bizDate('valid_to'),
    reasonCode: text('reason_code').notNull(),
    setByPersonId: ref('set_by_person_id', 'person').notNull(),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isDate(t.validFrom),
    isDate(t.validTo),
    check('reviewer_override_not_self', sql`${t.subjectPersonId} <> ${t.reviewerPersonId}`),
    uniqueIndex('ux_reviewer_override_open').on(t.programmeId, t.subjectPersonId).where(sql`${t.validTo} IS NULL`),
    index('ix_reviewer_override_reviewer').on(t.reviewerPersonId, t.validTo),
  ],
);

/** AZ-72: 14 days, or until the note is submitted. */
export const handoffGrant = sqliteTable(
  'handoff_grant',
  {
    id: text('id').primaryKey(),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    oldManagerPersonId: ref('old_manager_person_id', 'person').notNull(),
    newManagerPersonId: ref('new_manager_person_id', 'person').notNull(),
    effectiveOn: bizDate('effective_on').notNull(),
    expiresOn: bizDate('expires_on').notNull(),
    handoffRecordId: ref('handoff_record_id', 'record'),
    state: text('state', { enum: HANDOFF_GRANT_STATE }).notNull(),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isDate(t.effectiveOn),
    isDate(t.expiresOn),
    unique('uq_handoff_grant_subject_effective').on(t.subjectPersonId, t.effectiveOn),
    check('handoff_grant_managers', sql`${t.oldManagerPersonId} <> ${t.newManagerPersonId}`),
    index('ix_handoff_old').on(t.oldManagerPersonId, t.state),
    index('ix_handoff_state').on(t.state, t.expiresOn),
  ],
);

/** AZ-73: the manager who doesn't rate keeps read access. */
export const splitRatingGrant = sqliteTable(
  'split_rating_grant',
  {
    id: text('id').primaryKey(),
    cycleId: ref('cycle_id', 'cycle').notNull(),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    granteePersonId: ref('grantee_person_id', 'person').notNull(),
    periodFrom: bizDate('period_from').notNull(), // the grantee's overlap with the period
    periodTo: bizDate('period_to').notNull(),
    state: text('state', { enum: SPLIT_RATING_GRANT_STATE }).notNull(),
    expiresOn: bizDate('expires_on').notNull(),
    ...std(),
  },
  (t) => [
    ...checks(t),
    unique('uq_split_rating_grant_cycle_subject_grantee').on(t.cycleId, t.subjectPersonId, t.granteePersonId),
    index('ix_split_grant_grantee').on(t.granteePersonId, t.state),
  ],
);

/** AZ-58 to AZ-62. §A1.7 (D53): the HR sponsor and the subject's department head both approve. */
export const caseGrant = sqliteTable(
  'case_grant',
  {
    id: text('id').primaryKey(),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    requesterPersonId: ref('requester_person_id', 'person').notNull(),
    reasonCategory: text('reason_category', { enum: CASE_REASON_CATEGORY }).notNull(),
    justificationCt: text('justification_ct').notNull(),
    recordTypesJson: text('record_types_json').notNull(),
    rangeFrom: bizDate('range_from').notNull(),
    rangeTo: bizDate('range_to').notNull(),
    earlierPeriod: flag('earlier_period').notNull().default(false), // AZ-60, HR admin only
    approvalId: ref('approval_id', 'approval'),
    deptHeadPersonId: ref('dept_head_person_id', 'person'), // the subject's department head on the request date; NULL when vacant
    state: text('state', { enum: CASE_GRANT_STATE }).notNull(),
    activatedAt: instant('activated_at'),
    expiresAt: instant('expires_at'), // 30 days; 90 at most in total
    outcomeCode: text('outcome_code', { enum: CASE_OUTCOME }),
    subjectNotifiedAt: instant('subject_notified_at'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isDate(t.rangeFrom),
    isDate(t.rangeTo),
    isInstant(t.activatedAt),
    isInstant(t.expiresAt),
    isInstant(t.subjectNotifiedAt),
    check('case_grant_not_self', sql`${t.requesterPersonId} <> ${t.subjectPersonId}`), // H3
    check('case_grant_range', sql`${t.rangeTo} >= ${t.rangeFrom}`),
    check('case_grant_closed_outcome', sql`${t.state} <> 'closed' OR ${t.outcomeCode} IS NOT NULL`),
    index('ix_case_requester').on(t.requesterPersonId, t.state),
    index('ix_case_subject').on(t.subjectPersonId, t.state),
  ],
);

/** AZ-82 to AZ-88. Two approvers: the HR sponsor and the Tech lead (§A1.7's slots). */
export const breakGlassGrant = sqliteTable(
  'break_glass_grant',
  {
    id: text('id').primaryKey(),
    requesterPersonId: ref('requester_person_id', 'person').notNull(),
    justificationCt: text('justification_ct').notNull(),
    scopeJson: text('scope_json').notNull(), // subjects and record types
    mode: text('mode', { enum: BREAK_GLASS_MODE }).notNull(),
    approvalId: ref('approval_id', 'approval'),
    state: text('state', { enum: BREAK_GLASS_STATE }).notNull(),
    startsAt: instant('starts_at'),
    expiresAt: instant('expires_at'), // at most 4 h after the start
    disclosureDueOn: bizDate('disclosure_due_on'), // 5 working days after close
    deferredUntil: bizDate('deferred_until'), // at most 90 days: both approvers plus Leadership
    disclosedAt: instant('disclosed_at'),
    reviewedAt: instant('reviewed_at'),
    reviewedByPersonId: ref('reviewed_by_person_id', 'person'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isInstant(t.startsAt),
    isInstant(t.expiresAt),
    isDate(t.deferredUntil),
    isInstant(t.disclosedAt),
    isInstant(t.reviewedAt),
    check(
      'break_glass_grant_four_hours',
      sql`${t.expiresAt} IS NULL OR ${t.startsAt} IS NULL OR julianday(${t.expiresAt}) - julianday(${t.startsAt}) <= 4.0 / 24`,
    ),
    uniqueIndex('ux_break_glass_active').on(t.requesterPersonId).where(sql`${t.state} = 'active'`),
    index('ix_break_glass_state').on(t.state, t.disclosureDueOn),
  ],
);

/** AZ-21's global mode: one row. */
export const accessMode = sqliteTable(
  'access_mode',
  {
    id: integer('id').primaryKey(),
    mode: text('mode', { enum: ACCESS_MODE }).notNull(),
    reasonCode: text('reason_code'),
    setByPersonId: ref('set_by_person_id', 'person'),
    ...std(),
  },
  (t) => [...checks(t), check('access_mode_one_row', sql`${t.id} = 1`)],
);

/** 09 Handback d: server-side UI flags only. */
export const personPref = withoutRowid(
  sqliteTable(
    'person_pref',
    {
      personId: ref('person_id', 'person').primaryKey(),
      firstRunSeenAt: instant('first_run_seen_at'),
      guideSeenJson: text('guide_seen_json').notNull().default('{}'), // programme id → version seq
      ...std(),
    },
    (t) => [...checks(t), isInstant(t.firstRunSeenAt)],
  ),
);
