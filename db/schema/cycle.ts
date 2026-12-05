// cycle (08 §3.7 with §A1.3 and §A1.4): cycles, their windows and parameters, and the frozen roster.
import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core';
import { bizDate, checks, flag, instant, isDate, isInstant, ref, std, withoutRowid } from './_table.ts';
import {
  CYCLE_KIND,
  CYCLE_PARAMETER_KEY,
  CYCLE_STATE,
  DEPT_HEAD_STEP,
  ELIGIBILITY,
  type EMPLOYMENT_TYPE,
  WINDOW_KEY,
  WINDOW_STATE,
} from './enums.ts';

/** 02 §5.1, plus Finalising for talent (05). §A1.4: a 'goals' family, cut by quarter. */
export const cycle = sqliteTable(
  'cycle',
  {
    id: text('id').primaryKey(),
    programmeId: ref('programme_id', 'programme').notNull(),
    programmeVersionId: ref('programme_version_id', 'programme_version').notNull(), // frozen at open (BR-10)
    // §A1.3, 13 §2.2: set when scheduled and again at open; never after (trg_cycle_settings_pinned)
    companySettingsVersionId: ref('company_settings_version_id', 'company_settings_version').notNull(),
    familyKey: text('family_key').notNull(), // §5.2: 'monthly', 'quarterly', 'weekly', 'mid_year', 'annual', 'talent', 'goals'
    kind: text('kind', { enum: CYCLE_KIND }).notNull(),
    periodKey: text('period_key').notNull(), // '2027-01', 'FY2026-Q4', 'FY2026-H1', 'FY2026', '2027-W03'
    periodFrom: bizDate('period_from').notNull(),
    periodTo: bizDate('period_to').notNull(), // inclusive
    referenceOn: bizDate('reference_on').notNull(), // the eligibility date (BR-20)
    state: text('state', { enum: CYCLE_STATE }).notNull(),
    rosterFrozenAt: instant('roster_frozen_at'),
    releaseOn: bizDate('release_on'), // the common release date (PM-13)
    releaseOpenedAt: instant('release_opened_at'), // set by JOB-13
    transition: flag('transition').notNull().default(false), // PM-14
    needsExtension: flag('needs_extension').notNull().default(false), // D78
    openedAt: instant('opened_at'),
    closedAt: instant('closed_at'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isDate(t.periodFrom),
    isDate(t.periodTo),
    isDate(t.referenceOn),
    isInstant(t.rosterFrozenAt),
    isDate(t.releaseOn),
    isInstant(t.releaseOpenedAt),
    isInstant(t.openedAt),
    isInstant(t.closedAt),
    unique('uq_cycle_programme_family_period').on(t.programmeId, t.familyKey, t.periodKey),
    check('cycle_period_order', sql`${t.periodTo} >= ${t.periodFrom}`),
    check('cycle_release', sql`${t.kind} IN ('rating','review') OR ${t.releaseOn} IS NULL`),
    index('ix_cycle_state').on(t.state, t.programmeId),
    index('ix_cycle_period').on(t.programmeId, t.kind, t.periodFrom),
  ],
);

/** open ≤ due ≤ grace ≤ close (07 §7.9 layer 3). §A1.4 adds 'goal_setting' and 'goal_review'. */
export const cycleWindow = sqliteTable(
  'cycle_window',
  {
    id: text('id').primaryKey(),
    cycleId: ref('cycle_id', 'cycle').notNull(),
    windowKey: text('window_key', { enum: WINDOW_KEY }).notNull(),
    openAt: instant('open_at').notNull(),
    dueAt: instant('due_at').notNull(),
    graceUntil: instant('grace_until'),
    closeAt: instant('close_at').notNull(),
    state: text('state', { enum: WINDOW_STATE }).notNull(),
    extendedCount: integer('extended_count').notNull().default(0),
    lastReasonCode: text('last_reason_code'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isInstant(t.graceUntil),
    unique('uq_cycle_window_cycle_window_key').on(t.cycleId, t.windowKey),
    check(
      'cycle_window_order',
      sql`${t.openAt} <= ${t.dueAt} AND ${t.dueAt} <= COALESCE(${t.graceUntil}, ${t.dueAt})
        AND COALESCE(${t.graceUntil}, ${t.dueAt}) <= ${t.closeAt}`,
    ),
    index('ix_window_open').on(t.state, t.openAt),
    index('ix_window_close').on(t.state, t.closeAt),
  ],
);

/** M6: a change after lock is a new seq (BR-43, E11). */
export const cycleParameter = withoutRowid(
  sqliteTable(
    'cycle_parameter',
    {
      cycleId: ref('cycle_id', 'cycle').notNull(),
      key: text('key', { enum: CYCLE_PARAMETER_KEY }).notNull(),
      seq: integer('seq').notNull(),
      valueMilli: integer('value_milli').notNull(),
      locked: flag('locked').notNull().default(false),
      reasonCode: text('reason_code'),
      setByPersonId: ref('set_by_person_id', 'person').notNull(),
      setAt: instant('set_at').notNull(),
    },
    (t) => [
      ...checks(t),
      check('cycle_parameter_seq', sql`${t.seq} >= 1`),
      check('cycle_parameter_value_milli', sql`${t.valueMilli} >= 0`),
      primaryKey({ columns: [t.cycleId, t.key, t.seq] }),
      check('cycle_parameter_reason', sql`${t.seq} = 1 OR ${t.reasonCode} IS NOT NULL`),
    ],
  ),
);

/** The frozen roster (BR-20 to BR-23, 07 §9.2, RT-02). */
export const cycleParticipant = withoutRowid(
  sqliteTable(
    'cycle_participant',
    {
      cycleId: ref('cycle_id', 'cycle').notNull(),
      subjectPersonId: ref('subject_person_id', 'person').notNull(),
      departmentId: ref('department_id', 'org_unit'),
      podId: ref('pod_id', 'org_unit'),
      primaryManagerId: ref('primary_manager_id', 'person'),
      accountablePersonId: ref('accountable_person_id', 'person'), // the reviewer or conductor at freeze (AZ-79)
      departmentHeadId: ref('department_head_id', 'person'),
      designationKey: text('designation_key'),
      employmentType: text('employment_type').$type<(typeof EMPLOYMENT_TYPE)[number]>().notNull(), // copied; 08 puts no CHECK here
      joinedOn: bizDate('joined_on'),
      tenureDays: integer('tenure_days'),
      profileKey: text('profile_key'), // pods (PM-15, D36)
      eligibility: text('eligibility', { enum: ELIGIBILITY }).notNull(),
      deptHeadStep: text('dept_head_step', { enum: DEPT_HEAD_STEP }).notNull().default('off'), // PM-12, AZ-55 b
      addedAfterFreeze: flag('added_after_freeze').notNull().default(false),
      frozenAt: instant('frozen_at').notNull(),
      ...std(),
    },
    (t) => [
      ...checks(t),
      isDate(t.joinedOn),
      primaryKey({ columns: [t.cycleId, t.subjectPersonId] }),
      index('ix_cp_subject').on(t.subjectPersonId, t.cycleId),
      index('ix_cp_accountable').on(t.accountablePersonId, t.cycleId),
      index('ix_cp_department').on(t.cycleId, t.departmentId),
    ],
  ),
);
