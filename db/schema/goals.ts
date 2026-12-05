// goals (08 §A1.4, D26, T-043): business objectives per half, team key results per quarter, people's
// outcome goals with their agreed versions, and KPI links. No progress maths anywhere (CFG-055).
// Objectives and key results are planning data, so plaintext; goals are person data, so encrypted (D62).
import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core';
import { bizDate, checks, instant, isDate, isInstant, ref, std, withoutRowid } from './_table.ts';
import { GOAL_STATE, PLAN_STATE } from './enums.ts';

/** A business objective for one half (CFG-053). */
export const objective = sqliteTable(
  'objective',
  {
    id: text('id').primaryKey(),
    periodKey: text('period_key').notNull(), // 'FY2026-H1', 'FY2026-H2' (CFG-009)
    periodFrom: bizDate('period_from').notNull(),
    periodTo: bizDate('period_to').notNull(),
    companySettingsVersionId: ref('company_settings_version_id', 'company_settings_version').notNull(), // the calendar that cut the half
    ordinal: integer('ordinal').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    state: text('state', { enum: PLAN_STATE }).notNull(),
    setByPersonId: ref('set_by_person_id', 'person').notNull(),
    publishedAt: instant('published_at'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isDate(t.periodFrom),
    isDate(t.periodTo),
    check('objective_ordinal', sql`${t.ordinal} >= 1`),
    check('objective_title', sql`length(${t.title}) BETWEEN 1 AND 120`),
    check('objective_description', sql`${t.description} IS NULL OR length(${t.description}) <= 600`),
    isInstant(t.publishedAt),
    unique('uq_objective_period_ordinal').on(t.periodKey, t.ordinal),
    check('objective_period_order', sql`${t.periodTo} > ${t.periodFrom}`),
    index('ix_objective_period').on(t.periodKey, t.state),
  ],
);

/** A team's key result for one quarter, under exactly one objective (CFG-055; trg_key_result_in_half). */
export const keyResult = sqliteTable(
  'key_result',
  {
    id: text('id').primaryKey(),
    objectiveId: ref('objective_id', 'objective').notNull(),
    orgUnitId: ref('org_unit_id', 'org_unit').notNull(), // the team: a department or a pod (inferred; §A6 question 5)
    periodKey: text('period_key').notNull(), // 'FY2026-Q1'
    periodFrom: bizDate('period_from').notNull(),
    periodTo: bizDate('period_to').notNull(),
    ordinal: integer('ordinal').notNull(), // the count per team and quarter is CFG-054, checked by the engine
    title: text('title').notNull(),
    state: text('state', { enum: PLAN_STATE }).notNull(),
    setByPersonId: ref('set_by_person_id', 'person').notNull(),
    publishedAt: instant('published_at'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isDate(t.periodFrom),
    isDate(t.periodTo),
    check('key_result_ordinal', sql`${t.ordinal} >= 1`),
    check('key_result_title', sql`length(${t.title}) BETWEEN 1 AND 200`),
    isInstant(t.publishedAt),
    unique('uq_key_result_unit_period_ordinal').on(t.orgUnitId, t.periodKey, t.ordinal),
    check('key_result_period_order', sql`${t.periodTo} > ${t.periodFrom}`),
    index('ix_key_result_objective').on(t.objectiveId, t.state),
    index('ix_key_result_period').on(t.periodKey, t.orgUnitId),
  ],
);

/** One outcome goal for one person and quarter (Product, Tech). Judged on an anchored scale, never computed. */
export const goal = sqliteTable(
  'goal',
  {
    id: text('id').primaryKey(),
    programmeId: ref('programme_id', 'programme').notNull(),
    programmeVersionId: ref('programme_version_id', 'programme_version').notNull(), // CFG-056 to CFG-058 as published
    cycleId: ref('cycle_id', 'cycle'), // the quarter's goals cycle (family 'goals')
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    accountablePersonId: ref('accountable_person_id', 'person').notNull(), // the manager who agrees and judges (§5.3)
    periodKey: text('period_key').notNull(), // 'FY2026-Q1'
    ordinal: integer('ordinal').notNull(), // goals per person are CFG-056, checked by the engine
    keyResultId: ref('key_result_id', 'key_result'), // CFG-059; a missing link warns (proposal)
    state: text('state', { enum: GOAL_STATE }).notNull(),
    currentSeq: integer('current_seq').notNull().default(0),
    draftCt: text('draft_ct'), // {problem, value, howWeKnow} (CFG-057)
    draftAuthorPersonId: ref('draft_author_person_id', 'person'),
    deliveryPoint: integer('delivery_point'), // CFG-058's anchored scale
    judgementCt: text('judgement_ct'),
    judgedByPersonId: ref('judged_by_person_id', 'person'),
    judgedAt: instant('judged_at'),
    dropReasonCode: text('drop_reason_code'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    check('goal_ordinal', sql`${t.ordinal} >= 1`),
    check('goal_current_seq', sql`${t.currentSeq} >= 0`),
    check('goal_delivery_point', sql`${t.deliveryPoint} IS NULL OR ${t.deliveryPoint} BETWEEN 1 AND 9`),
    isInstant(t.judgedAt),
    unique('uq_goal_programme_subject_period_ordinal').on(t.programmeId, t.subjectPersonId, t.periodKey, t.ordinal),
    check('goal_not_self', sql`${t.accountablePersonId} <> ${t.subjectPersonId}`),
    check('goal_agreed_seq', sql`${t.state} IN ('draft','proposed') OR ${t.currentSeq} >= 1 OR ${t.state} = 'dropped'`),
    check('goal_judged', sql`${t.state} <> 'judged' OR (${t.deliveryPoint} IS NOT NULL AND ${t.judgedByPersonId} IS NOT NULL)`),
    check('goal_judge_not_subject', sql`${t.judgedByPersonId} IS NULL OR ${t.judgedByPersonId} <> ${t.subjectPersonId}`),
    check('goal_dropped_reason', sql`${t.state} <> 'dropped' OR ${t.dropReasonCode} IS NOT NULL`),
    index('ix_goal_subject').on(t.subjectPersonId, t.periodKey),
    index('ix_goal_accountable').on(t.accountablePersonId, t.state),
    index('ix_goal_key_result').on(t.keyResultId), // the alignment view (05, T-043)
  ],
);

/** Immutable (trg_goal_version_no_update, _no_delete): one per agreement or agreed change (BR-32's pattern). */
export const goalVersion = withoutRowid(
  sqliteTable(
    'goal_version',
    {
      goalId: ref('goal_id', 'goal').notNull(),
      seq: integer('seq').notNull(),
      subjectPersonId: ref('subject_person_id', 'person').notNull(),
      contentCt: text('content_ct').notNull(), // D62, D75: one encrypted document per version
      keyResultId: ref('key_result_id', 'key_result'),
      agreedByPersonId: ref('agreed_by_person_id', 'person').notNull(),
      agreedAt: instant('agreed_at').notNull(),
      changeReasonCode: text('change_reason_code'),
    },
    (t) => [
      ...checks(t),
      check('goal_version_seq', sql`${t.seq} >= 1`),
      primaryKey({ columns: [t.goalId, t.seq] }),
      check('goal_version_change_reason', sql`${t.seq} = 1 OR ${t.changeReasonCode} IS NOT NULL`),
      check('goal_version_not_self', sql`${t.agreedByPersonId} <> ${t.subjectPersonId}`),
      index('ix_goal_version_subject').on(t.subjectPersonId, t.agreedAt),
    ],
  ),
);

/** A pod member's KPI linked to a team key result for a quarter. */
export const kpiLink = withoutRowid(
  sqliteTable(
    'kpi_link',
    {
      subjectPersonId: ref('subject_person_id', 'person').notNull(),
      programmeId: ref('programme_id', 'programme').notNull(),
      periodKey: text('period_key').notNull(),
      metricKey: text('metric_key').notNull(), // from the programme definition (zod-checked)
      keyResultId: ref('key_result_id', 'key_result').notNull(),
      setByPersonId: ref('set_by_person_id', 'person').notNull(),
      ...std(),
    },
    (t) => [
      ...checks(t),
      primaryKey({ columns: [t.subjectPersonId, t.periodKey, t.metricKey] }),
      index('ix_kpi_link_key_result').on(t.keyResultId),
    ],
  ),
);
