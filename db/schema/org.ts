// org (08 §3.4 with §A1.2): people, departments, pods, reporting lines and manager-kept team changes.
// D10: no sync. People come from HR's go-live load (`import_batch` kind 'people') and from managers'
// team changes; a row says which wrote it in `import_batch_id` or `team_change_id`, never both.
import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, sqliteTable, text, unique, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { bizDate, checks, flag, instant, isDate, isInstant, ref, std, withoutRowid } from './_table.ts';
import {
  DQ_ISSUE_KIND,
  DQ_ISSUE_SEVERITY,
  DQ_ISSUE_STATE,
  EMPLOYMENT_TYPE,
  IDENTITY_LINK_STATE,
  ORG_UNIT_HEAD_SOURCE,
  ORG_UNIT_KIND,
  ORG_UNIT_SOURCE,
  PERSON_ATTRIBUTE,
  PERSON_CREATED_VIA,
  PERSON_ORG_UNIT_KIND,
  PERSON_ORG_UNIT_SOURCE,
  PERSON_STATUS,
  REPORTING_LINE_KIND,
  REPORTING_LINE_SOURCE,
  TEAM_CHANGE_KIND,
  TEAM_CHANGE_REQUESTED_BY_ROLE,
  TEAM_CHANGE_STATE,
} from './enums.ts';

/** §A1.2's provenance pair: written by a people load or by a team change, at most one. */
const provenance = () => ({
  importBatchId: ref('import_batch_id', 'import_batch'),
  teamChangeId: ref('team_change_id', 'team_change'),
});

export const orgUnit = sqliteTable(
  'org_unit',
  {
    id: text('id').primaryKey(),
    kind: text('kind', { enum: ORG_UNIT_KIND }).notNull(),
    name: text('name').notNull(),
    parentId: ref('parent_id', 'org_unit'),
    hrSystemId: text('hr_system_id').unique('uq_org_unit_hr_system_id'), // NULL for pods and the company root
    source: text('source', { enum: ORG_UNIT_SOURCE }).notNull(),
    archived: flag('archived').notNull().default(false),
    ...std(),
  },
  (t) => [
    ...checks(t),
    check('org_unit_name', sql`length(${t.name}) BETWEEN 1 AND 120`),
    check('org_unit_pod_is_app', sql`${t.kind} <> 'pod' OR ${t.source} = 'app'`), // pods are platform-owned (D10)
    check('org_unit_parent', sql`${t.kind} = 'company' OR ${t.parentId} IS NOT NULL`),
    index('ix_org_unit_parent').on(t.parentId, t.kind),
  ],
);

export const person = sqliteTable(
  'person',
  {
    id: text('id').primaryKey(),
    hrSystemId: text('hr_system_id').unique('uq_person_hr_system_id'), // the load's id; NULL for a manager's joiner until a load matches them
    employeeNumber: text('employee_number').unique('uq_person_employee_number'), // the company code, e.g. Keka's employeeNumber
    // The PMS's own employee ID (`PMS-90001`: the pilot's reserved block, see migration 0019), which people see: given by a trigger on insert from `pms_employee_counter`, never
    // typed, changed or reused (migration 0019). `id` stays what every table references.
    pmsEmployeeId: text('pms_employee_id'),
    workEmail: text('work_email').notNull(),
    displayName: text('display_name').notNull(),
    designation: text('designation'), // as shown
    designationKey: text('designation_key'), // trimmed, case-folded: eligibility and the profile default (D36)
    departmentId: ref('department_id', 'org_unit'), // current; history in person_org_unit
    employmentType: text('employment_type', { enum: EMPLOYMENT_TYPE }).notNull(),
    joinedOn: bizDate('joined_on'),
    exitedOn: bizDate('exited_on'),
    onNoticeSince: bizDate('on_notice_since'),
    status: text('status', { enum: PERSON_STATUS }).notNull(),
    suspended: flag('suspended').notNull().default(false), // kill switch (AZ-20)
    sourceHash: text('source_hash'), // SHA-256 of the fields mapped from the HR system's export, which the load diffs
    createdVia: text('created_via', { enum: PERSON_CREATED_VIA }).notNull(), // 'bootstrap' only under §A6 question 1 (a)
    ...std(),
  },
  (t) => [
    ...checks(t),
    check('person_work_email', sql`${t.workEmail} = lower(${t.workEmail}) AND instr(${t.workEmail}, '@') > 1`),
    check('person_display_name', sql`length(${t.displayName}) BETWEEN 1 AND 120`),
    isDate(t.joinedOn),
    isDate(t.exitedOn),
    isDate(t.onNoticeSince),
    check('person_exited', sql`${t.status} <> 'exited' OR ${t.exitedOn} IS NOT NULL`),
    check('person_on_notice', sql`${t.status} <> 'on_notice' OR ${t.onNoticeSince} IS NOT NULL`),
    uniqueIndex('ux_person_email').on(t.workEmail),
    uniqueIndex('ux_person_pms_employee_id').on(t.pmsEmployeeId),
    index('ix_person_department').on(t.departmentId, t.status),
    index('ix_person_name').on(t.displayName), // the person picker's prefix search (LL-16, D85)
  ],
);

/**
 * The last PMS employee number given out: one row. It only goes up, so a number is never reused even if a person's row is
 * deleted.
 */
export const pmsEmployeeCounter = sqliteTable(
  'pms_employee_counter',
  {
    id: integer('id').primaryKey(),
    last: integer('last').notNull(),
  },
  (t) => [check('pms_employee_counter_id', sql`${t.id} = 1`), check('pms_employee_counter_last', sql`${t.last} BETWEEN 90000 AND 99999`)],
);

/** AZ-34: a rehire opens a new period on the same person (Q14). */
export const employmentPeriod = sqliteTable(
  'employment_period',
  {
    id: text('id').primaryKey(),
    personId: ref('person_id', 'person').notNull(),
    joinedOn: bizDate('joined_on').notNull(),
    exitedOn: bizDate('exited_on'),
    hrSystemId: text('hr_system_id'),
    ...provenance(),
    createdAt: instant('created_at').notNull(),
  },
  (t) => [
    ...checks(t),
    isDate(t.joinedOn),
    isDate(t.exitedOn),
    unique('uq_employment_period_person_joined').on(t.personId, t.joinedOn),
    check('employment_period_order', sql`${t.exitedOn} IS NULL OR ${t.exitedOn} >= ${t.joinedOn}`),
    check('employment_period_provenance', sql`${t.importBatchId} IS NULL OR ${t.teamChangeId} IS NULL`),
    uniqueIndex('ux_employment_period_open').on(t.personId).where(sql`${t.exitedOn} IS NULL`),
  ],
);

/** As-of designation, department, type and status (05 §8.1, BR-74). */
export const personAttributeHistory = sqliteTable(
  'person_attribute_history',
  {
    id: text('id').primaryKey(),
    personId: ref('person_id', 'person').notNull(),
    attribute: text('attribute', { enum: PERSON_ATTRIBUTE }).notNull(),
    value: text('value'),
    validFrom: bizDate('valid_from').notNull(),
    validTo: bizDate('valid_to'),
    ...provenance(),
    createdAt: instant('created_at').notNull(),
  },
  (t) => [
    ...checks(t),
    isDate(t.validFrom),
    isDate(t.validTo),
    check('person_attribute_history_order', sql`${t.validTo} IS NULL OR ${t.validTo} > ${t.validFrom}`),
    check('person_attribute_history_provenance', sql`${t.importBatchId} IS NULL OR ${t.teamChangeId} IS NULL`),
    uniqueIndex('ux_pah_open').on(t.personId, t.attribute).where(sql`${t.validTo} IS NULL`),
    index('ix_pah_asof').on(t.personId, t.attribute, t.validFrom),
  ],
);

/** AZ-78: one head per unit per date. */
export const orgUnitHead = sqliteTable(
  'org_unit_head',
  {
    id: text('id').primaryKey(),
    orgUnitId: ref('org_unit_id', 'org_unit').notNull(),
    headPersonId: ref('head_person_id', 'person').notNull(),
    validFrom: bizDate('valid_from').notNull(),
    validTo: bizDate('valid_to'),
    source: text('source', { enum: ORG_UNIT_HEAD_SOURCE }).notNull(),
    createdAt: instant('created_at').notNull(),
  },
  (t) => [
    ...checks(t),
    isDate(t.validFrom),
    isDate(t.validTo),
    check('org_unit_head_order', sql`${t.validTo} IS NULL OR ${t.validTo} > ${t.validFrom}`),
    uniqueIndex('ux_org_unit_head_open').on(t.orgUnitId).where(sql`${t.validTo} IS NULL`),
    index('ix_org_unit_head_person').on(t.headPersonId, t.validTo),
  ],
);

/** Department membership (the load, managers, HR) and pod membership (the programme owner's roster, D25). */
export const personOrgUnit = sqliteTable(
  'person_org_unit',
  {
    id: text('id').primaryKey(),
    personId: ref('person_id', 'person').notNull(),
    orgUnitId: ref('org_unit_id', 'org_unit').notNull(),
    kind: text('kind', { enum: PERSON_ORG_UNIT_KIND }).notNull(),
    validFrom: bizDate('valid_from').notNull(),
    validTo: bizDate('valid_to'),
    source: text('source', { enum: PERSON_ORG_UNIT_SOURCE }).notNull(),
    ...provenance(),
    setByPersonId: ref('set_by_person_id', 'person'),
    createdAt: instant('created_at').notNull(),
  },
  (t) => [
    ...checks(t),
    isDate(t.validFrom),
    isDate(t.validTo),
    check('person_org_unit_order', sql`${t.validTo} IS NULL OR ${t.validTo} > ${t.validFrom}`),
    check('person_org_unit_pod_is_app', sql`${t.kind} <> 'pod' OR ${t.source} = 'app'`),
    check('person_org_unit_department_not_app', sql`${t.kind} <> 'department' OR ${t.source} <> 'app'`),
    check('person_org_unit_provenance', sql`${t.importBatchId} IS NULL OR ${t.teamChangeId} IS NULL`),
    uniqueIndex('ux_pou_open').on(t.personId, t.kind).where(sql`${t.validTo} IS NULL`),
    index('ix_pou_unit').on(t.orgUnitId, t.validFrom),
  ],
);

/** BR-03, BR-04: [valid_from, valid_to) from 00:00 IST; history, never edited (trg_reporting_line_update_rules). */
export const reportingLine = sqliteTable(
  'reporting_line',
  {
    id: text('id').primaryKey(),
    personId: ref('person_id', 'person').notNull(),
    managerPersonId: ref('manager_person_id', 'person').notNull(),
    kind: text('kind', { enum: REPORTING_LINE_KIND }).notNull(),
    validFrom: bizDate('valid_from').notNull(),
    validTo: bizDate('valid_to'),
    voidedAt: instant('voided_at'), // set only when HR back-dates a change (§5.9)
    source: text('source', { enum: REPORTING_LINE_SOURCE }).notNull(), // 'succession': AZ-35
    ...provenance(),
    reasonCode: text('reason_code'),
    createdAt: instant('created_at').notNull(),
  },
  (t) => [
    ...checks(t),
    isDate(t.validFrom),
    isDate(t.validTo),
    isInstant(t.voidedAt),
    check('reporting_line_not_self', sql`${t.personId} <> ${t.managerPersonId}`),
    check('reporting_line_order', sql`${t.validTo} IS NULL OR ${t.validTo} > ${t.validFrom}`),
    check('reporting_line_backdate_reason', sql`${t.source} <> 'hr_backdate' OR ${t.reasonCode} IS NOT NULL`),
    check('reporting_line_load', sql`${t.source} <> 'load' OR ${t.importBatchId} IS NOT NULL`),
    check('reporting_line_team_change', sql`${t.source} NOT IN ('manager','hr_correction') OR ${t.teamChangeId} IS NOT NULL`),
    check('reporting_line_provenance', sql`${t.importBatchId} IS NULL OR ${t.teamChangeId} IS NULL`),
    uniqueIndex('ux_reporting_line_open_primary')
      .on(t.personId)
      .where(sql`${t.kind} = 'primary' AND ${t.validTo} IS NULL AND ${t.voidedAt} IS NULL`),
    index('ix_reporting_line_person').on(t.personId, t.kind, t.validFrom),
    index('ix_reporting_line_manager').on(t.managerPersonId, t.kind, t.validFrom),
  ],
);

/** Today's primary graph only (07 §5.6); anything historical reads reporting_line. */
export const orgAncestor = withoutRowid(
  sqliteTable(
    'org_ancestor',
    {
      ancestorId: ref('ancestor_id', 'person').notNull(),
      descendantId: ref('descendant_id', 'person').notNull(),
      depth: integer('depth').notNull(),
    },
    (t) => [
      primaryKey({ columns: [t.ancestorId, t.descendantId] }),
      check('org_ancestor_depth', sql`${t.depth} >= 0`),
      check('org_ancestor_self', sql`(${t.depth} = 0) = (${t.ancestorId} = ${t.descendantId})`), // every person has a depth-0 self row
      index('ix_org_ancestor_desc').on(t.descendantId, t.depth),
    ],
  ),
);

/** 06's identity_binding (AZ-10, AZ-12). Every new person gets an 'unbound' row in the batch that creates them (§A1.2). */
export const identityLink = sqliteTable(
  'identity_link',
  {
    personId: ref('person_id', 'person').primaryKey(),
    googleSub: text('google_sub'),
    boundEmail: text('bound_email'),
    state: text('state', { enum: IDENTITY_LINK_STATE }).notNull(),
    boundAt: instant('bound_at'),
    disabledAt: instant('disabled_at'),
    disabledReasonCode: text('disabled_reason_code'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isInstant(t.boundAt),
    isInstant(t.disabledAt),
    check('identity_link_active_sub', sql`${t.state} <> 'active' OR ${t.googleSub} IS NOT NULL`),
    uniqueIndex('ux_identity_link_sub').on(t.googleSub).where(sql`${t.googleSub} IS NOT NULL`),
  ],
);

/** RPT-06. §A1.2: 'load_held' and 'move_unanswered' replace the sync's kinds. */
export const dqIssue = sqliteTable(
  'dq_issue',
  {
    id: text('id').primaryKey(),
    kind: text('kind', { enum: DQ_ISSUE_KIND }).notNull(),
    severity: text('severity', { enum: DQ_ISSUE_SEVERITY }).notNull(),
    subjectKey: text('subject_key').notNull(), // a person id, an org unit id or 'global'
    personId: ref('person_id', 'person'),
    orgUnitId: ref('org_unit_id', 'org_unit'),
    detailsJson: text('details_json').notNull().default('{}'),
    state: text('state', { enum: DQ_ISSUE_STATE }).notNull(),
    firstSeenAt: instant('first_seen_at').notNull(),
    lastSeenAt: instant('last_seen_at').notNull(),
    resolvedAt: instant('resolved_at'),
    resolvedByPersonId: ref('resolved_by_person_id', 'person'),
    importBatchId: ref('import_batch_id', 'import_batch'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isInstant(t.resolvedAt),
    uniqueIndex('ux_dq_issue_open').on(t.kind, t.subjectKey).where(sql`${t.state} = 'open'`),
    index('ix_dq_issue_state').on(t.state, t.severity, t.kind),
  ],
);

/**
 * §A1.2 (D10, T-042): one manager or HR change to a person or a line. A move waits for the receiving
 * manager (D50): requested → scheduled or applied, or declined, withdrawn or expired. Other kinds are
 * scheduled or applied when written. HR corrects with its own row; it never approves.
 */
export const teamChange = sqliteTable(
  'team_change',
  {
    id: text('id').primaryKey(),
    kind: text('kind', { enum: TEAM_CHANGE_KIND }).notNull(),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    requestedByPersonId: ref('requested_by_person_id', 'person').notNull(),
    requestedByRole: text('requested_by_role', { enum: TEAM_CHANGE_REQUESTED_BY_ROLE }).notNull(),
    fromManagerPersonId: ref('from_manager_person_id', 'person'), // move: the primary manager on effective_on
    toManagerPersonId: ref('to_manager_person_id', 'person'), // move: the receiving manager
    toDepartmentId: ref('to_department_id', 'org_unit'), // move: NULL keeps the department (D24)
    effectiveOn: bizDate('effective_on').notNull(),
    detailsJson: text('details_json').notNull().default('{}'), // codes, dates and field names only
    reasonCode: text('reason_code'),
    state: text('state', { enum: TEAM_CHANGE_STATE }).notNull(),
    decidedByPersonId: ref('decided_by_person_id', 'person'), // move: the receiving manager
    decidedAt: instant('decided_at'),
    expiresOn: bizDate('expires_on'), // move: an unanswered request lapses (proposal: 14 days)
    appliedAt: instant('applied_at'),
    correctedById: ref('corrected_by_id', 'team_change'), // an HR correction that later changed this result
    ...std(),
  },
  (t) => [
    ...checks(t),
    isDate(t.effectiveOn),
    isInstant(t.decidedAt),
    isDate(t.expiresOn),
    isInstant(t.appliedAt),
    check('team_change_not_self', sql`${t.requestedByPersonId} <> ${t.subjectPersonId}`),
    check('team_change_only_moves_wait', sql`${t.kind} = 'move' OR ${t.state} IN ('scheduled','applied','withdrawn')`),
    check(
      'team_change_move',
      sql`${t.kind} <> 'move' OR (${t.fromManagerPersonId} IS NOT NULL AND ${t.toManagerPersonId} IS NOT NULL
        AND ${t.fromManagerPersonId} <> ${t.toManagerPersonId} AND ${t.toManagerPersonId} <> ${t.subjectPersonId}
        AND ${t.expiresOn} IS NOT NULL)`,
    ),
    check(
      'team_change_receiver_decides', // D50: only the receiver decides
      sql`${t.kind} <> 'move' OR ${t.state} IN ('requested','withdrawn','expired') OR ${t.decidedByPersonId} = ${t.toManagerPersonId}`,
    ),
    check('team_change_decider', sql`${t.decidedByPersonId} IS NULL OR ${t.decidedByPersonId} <> ${t.requestedByPersonId}`),
    check('team_change_hr_correction', sql`${t.kind} <> 'hr_correction' OR (${t.requestedByRole} = 'hr_admin' AND ${t.reasonCode} IS NOT NULL)`),
    check('team_change_exit_reason', sql`${t.kind} <> 'exit' OR ${t.reasonCode} IS NOT NULL`),
    uniqueIndex('ux_team_change_open_move')
      .on(t.subjectPersonId)
      .where(sql`${t.kind} = 'move' AND ${t.state} IN ('requested','scheduled')`),
    index('ix_team_change_receiver').on(t.toManagerPersonId, t.state), // My tasks: moves to accept
    index('ix_team_change_subject').on(t.subjectPersonId, t.effectiveOn),
    index('ix_team_change_due').on(t.state, t.effectiveOn), // JOB-17 and the HR feed
  ],
);
