// scoring (08 §3.10 with §A1.9): the company rating contract, targets, weekly actuals and scores, and
// scorecard profiles. §A1.9 (D10): pod managers set their reports' targets and enter actuals.
import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, real, sqliteTable, text, unique, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { bizDate, checks, flag, instant, isDate, isInstant, ref, std, withoutRowid } from './_table.ts';
import {
  METRIC_ACTUAL_SOURCE,
  PROFILE_SOURCE,
  RATING_DEFINITION_VERSION_STATE,
  SCORE_STATE,
  TARGET_SOURCE,
} from './enums.ts';

/** The company rating contract (PM-03, D64's second kind). */
export const ratingDefinition = sqliteTable(
  'rating_definition',
  {
    id: text('id').primaryKey(),
    key: text('key').notNull().unique('uq_rating_definition_key'),
    currentVersionId: ref('current_version_id', 'rating_definition_version'),
    ...std(),
  },
  (t) => [...checks(t), check('rating_definition_key', sql`${t.key} = 'company_rating'`)],
);

/** Immutable once published (LL-22). */
export const ratingDefinitionVersion = sqliteTable(
  'rating_definition_version',
  {
    id: text('id').primaryKey(),
    ratingDefinitionId: ref('rating_definition_id', 'rating_definition').notNull(),
    seq: integer('seq').notNull(),
    schemaVersion: integer('schema_version').notNull(),
    definitionJson: text('definition_json').notNull(),
    sha256: text('sha256').notNull(),
    sourceCommit: text('source_commit').notNull(),
    authoredByEmail: text('authored_by_email').notNull(),
    state: text('state', { enum: RATING_DEFINITION_VERSION_STATE }).notNull(),
    effectiveFromOn: bizDate('effective_from_on'),
    publishedByPersonId: ref('published_by_person_id', 'person'),
    publishedAt: instant('published_at'),
    createdAt: instant('created_at').notNull(),
  },
  (t) => [
    ...checks(t),
    check('rating_definition_version_seq', sql`${t.seq} >= 1`),
    check('rating_definition_version_sha256', sql`length(${t.sha256}) = 64`),
    isDate(t.effectiveFromOn),
    isInstant(t.publishedAt),
    unique('uq_rating_definition_version_definition_seq').on(t.ratingDefinitionId, t.seq),
    unique('uq_rating_definition_version_definition_sha256').on(t.ratingDefinitionId, t.sha256),
  ],
);

/** BR-42: locks when the window opens (D25). */
export const target = withoutRowid(
  sqliteTable(
    'target',
    {
      cycleId: ref('cycle_id', 'cycle').notNull(),
      subjectPersonId: ref('subject_person_id', 'person').notNull(),
      metricKey: text('metric_key').notNull(), // from the programme definition (zod-checked)
      valueMilli: integer('value_milli').notNull(),
      source: text('source', { enum: TARGET_SOURCE }).notNull(), // §A1.9: the owner's default or the pod manager's (CFG-175, CFG-176)
      locked: flag('locked').notNull().default(false),
      setByPersonId: ref('set_by_person_id', 'person'),
      ...std(),
    },
    (t) => [
      ...checks(t),
      check('target_value_milli', sql`${t.valueMilli} > 0`),
      primaryKey({ columns: [t.cycleId, t.subjectPersonId, t.metricKey] }),
      index('ix_target_subject').on(t.subjectPersonId, t.cycleId),
    ],
  ),
);

/**
 * One versioned row per person-week (07 §9.1); immutable. §A1.9: the pod manager enters or confirms
 * actuals; the sheet upload is optional (CFG-171).
 * values_json: {"ad_spend_milli":…, "revenue_milli":…, "ads_produced":…, "ads":[[spend_milli, revenue_milli], …]}
 */
export const metricActual = withoutRowid(
  sqliteTable(
    'metric_actual',
    {
      subjectPersonId: ref('subject_person_id', 'person').notNull(),
      weekOn: bizDate('week_on').notNull(), // the week's Monday (D8 proposal)
      seq: integer('seq').notNull(),
      cycleId: ref('cycle_id', 'cycle').notNull(),
      programmeId: ref('programme_id', 'programme').notNull(),
      importBatchId: ref('import_batch_id', 'import_batch'),
      source: text('source', { enum: METRIC_ACTUAL_SOURCE }).notNull(),
      enteredByPersonId: ref('entered_by_person_id', 'person').notNull(),
      valuesJson: text('values_json').notNull(),
      correctionReasonCode: text('correction_reason_code'),
      createdAt: instant('created_at').notNull(),
    },
    (t) => [
      ...checks(t),
      isDate(t.weekOn),
      check('metric_actual_seq', sql`${t.seq} >= 1`),
      primaryKey({ columns: [t.subjectPersonId, t.weekOn, t.seq] }),
      check('metric_actual_correction_reason', sql`${t.seq} = 1 OR ${t.correctionReasonCode} IS NOT NULL`),
      check('metric_actual_upload_batch', sql`${t.source} <> 'upload' OR ${t.importBatchId} IS NOT NULL`),
      index('ix_metric_actual_cycle').on(t.cycleId, t.subjectPersonId),
      index('ix_metric_actual_batch').on(t.importBatchId),
    ],
  ),
);

/** The current computed weekly score (PM-16, D74). */
export const score = withoutRowid(
  sqliteTable(
    'score',
    {
      subjectPersonId: ref('subject_person_id', 'person').notNull(),
      weekOn: bizDate('week_on').notNull(),
      cycleId: ref('cycle_id', 'cycle').notNull(),
      profileKey: text('profile_key').notNull(),
      actualSeq: integer('actual_seq'),
      inputsJson: text('inputs_json').notNull().default('{}'), // the parameter and target seqs used
      pointsJson: text('points_json').notNull().default('{}'), // KPI → {achNum, achDen, point}
      state: text('state', { enum: SCORE_STATE }).notNull(),
      num: integer('num'),
      den: integer('den'),
      real: real('real'),
      computedAt: instant('computed_at'),
      version: integer('version').notNull().default(1),
    },
    (t) => [
      ...checks(t),
      check('score_den', sql`${t.den} IS NULL OR ${t.den} > 0`),
      isInstant(t.computedAt),
      primaryKey({ columns: [t.subjectPersonId, t.weekOn] }),
      check('score_computed', sql`${t.state} <> 'computed' OR (${t.num} IS NOT NULL AND ${t.den} IS NOT NULL)`),
      index('ix_score_cycle').on(t.cycleId, t.state),
    ],
  ),
);

/** PM-15, D36. */
export const scorecardProfileAssignment = sqliteTable(
  'scorecard_profile_assignment',
  {
    id: text('id').primaryKey(),
    programmeId: ref('programme_id', 'programme').notNull(),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    profileKey: text('profile_key').notNull(),
    source: text('source', { enum: PROFILE_SOURCE }).notNull(),
    validFrom: bizDate('valid_from').notNull(),
    validTo: bizDate('valid_to'),
    setByPersonId: ref('set_by_person_id', 'person'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isDate(t.validFrom),
    isDate(t.validTo),
    uniqueIndex('ux_spa_open').on(t.programmeId, t.subjectPersonId).where(sql`${t.validTo} IS NULL`),
    index('ix_spa_subject').on(t.subjectPersonId, t.validFrom),
  ],
);
