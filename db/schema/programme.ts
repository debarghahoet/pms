// programme (08 §3.6 with §A1.3 and §A1.9): programmes, their versions and settings, feature flags and
// the Company settings versions. §A1.1 drops guide_block: SOP text lives in the programme version (D64).
import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, sqliteTable, text, unique, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { bizDate, checks, flag, instant, isDate, isInstant, ref, std, withoutRowid } from './_table.ts';
import {
  COMPANY_SETTINGS_STATE,
  FEATURE_FLAG_KEY,
  PROGRAMME_KIND,
  PROGRAMME_SETTING_KEY,
  PROGRAMME_STATE,
  PROGRAMME_VERSION_KIND,
  PROGRAMME_VERSION_STATE,
} from './enums.ts';

export const programme = sqliteTable(
  'programme',
  {
    id: text('id').primaryKey(),
    key: text('key').notNull().unique('uq_programme_key'), // e.g. 'tech-growth-checkins'
    kind: text('kind', { enum: PROGRAMME_KIND }).notNull(),
    state: text('state', { enum: PROGRAMME_STATE }).notNull(), // 07 §12.4
    currentVersionId: ref('current_version_id', 'programme_version'),
    ...std(),
  },
  (t) => [...checks(t), check('programme_key', sql`length(${t.key}) BETWEEN 3 AND 60`)],
);

/** D64, 07 §7.9: immutable once published (LL-22). */
export const programmeVersion = sqliteTable(
  'programme_version',
  {
    id: text('id').primaryKey(),
    programmeId: ref('programme_id', 'programme').notNull(),
    seq: integer('seq').notNull(),
    kind: text('kind', { enum: PROGRAMME_VERSION_KIND }).notNull(),
    parentVersionId: ref('parent_version_id', 'programme_version'),
    schemaVersion: integer('schema_version').notNull(),
    definitionJson: text('definition_json').notNull(),
    sha256: text('sha256').notNull(),
    sourceCommit: text('source_commit').notNull(), // git SHA of the YAML
    authoredByEmail: text('authored_by_email').notNull(), // the PR's author, who may not publish (D64)
    validationJson: text('validation_json').notNull(), // codes from the 5 layers (§4.10)
    widensVisibility: flag('widens_visibility').notNull().default(false), // AZ-36
    changesPopulation: flag('changes_population').notNull().default(false),
    approvalId: ref('approval_id', 'approval'),
    state: text('state', { enum: PROGRAMME_VERSION_STATE }).notNull(),
    effectiveFromOn: bizDate('effective_from_on'), // applies to cycles opening on or after it (AZ-36)
    publishedByPersonId: ref('published_by_person_id', 'person'),
    publishedAt: instant('published_at'),
    createdAt: instant('created_at').notNull(),
  },
  (t) => [
    ...checks(t),
    check('programme_version_seq', sql`${t.seq} >= 1`),
    check('programme_version_schema_version', sql`${t.schemaVersion} >= 1`),
    check('programme_version_sha256', sql`length(${t.sha256}) = 64`),
    isDate(t.effectiveFromOn),
    isInstant(t.publishedAt),
    unique('uq_programme_version_programme_seq').on(t.programmeId, t.seq),
    unique('uq_programme_version_programme_sha256').on(t.programmeId, t.sha256),
    check('programme_version_hotfix_parent', sql`${t.kind} = 'full' OR ${t.parentVersionId} IS NOT NULL`),
    check(
      'programme_version_published',
      sql`${t.state} <> 'published' OR (${t.publishedByPersonId} IS NOT NULL AND ${t.publishedAt} IS NOT NULL)`,
    ),
    check(
      'programme_version_approval',
      sql`NOT (${t.widensVisibility} = 1 OR ${t.changesPopulation} = 1) OR ${t.state} NOT IN ('published','superseded')
        OR ${t.approvalId} IS NOT NULL`,
    ),
    index('ix_pv_state').on(t.programmeId, t.state),
  ],
);

/** SCR-20: the operational values D64 puts in the UI, within the structure's limits. */
export const programmeSetting = withoutRowid(
  sqliteTable(
    'programme_setting',
    {
      programmeId: ref('programme_id', 'programme').notNull(),
      key: text('key', { enum: PROGRAMME_SETTING_KEY }).notNull(), // §A1.9 adds 'ack_due_days' (CFG-102)
      seq: integer('seq').notNull(), // append-only: the latest applies from the next cycle (BR-10)
      valueJson: text('value_json').notNull(), // zod-checked against the live version (§4.10)
      reasonCode: text('reason_code').notNull(),
      setByPersonId: ref('set_by_person_id', 'person').notNull(),
      createdAt: instant('created_at').notNull(),
    },
    (t) => [
      ...checks(t),
      check('programme_setting_seq', sql`${t.seq} >= 1`),
      primaryKey({ columns: [t.programmeId, t.key, t.seq] }),
    ],
  ),
);

/** Every flag is off until its decision says otherwise (§A1.8: the seed turns d34_counts_per_level on). */
export const featureFlag = withoutRowid(
  sqliteTable(
    'feature_flag',
    {
      key: text('key', { enum: FEATURE_FLAG_KEY }).primaryKey(),
      enabled: flag('enabled').notNull().default(false),
      scopeJson: text('scope_json').notNull().default('{}'), // e.g. programme ids
      decisionRef: text('decision_ref'), // e.g. 'D8'
      setByPersonId: ref('set_by_person_id', 'person'),
      ...std(),
    },
    (t) => [...checks(t)],
  ),
);

/** §A1.3, 13 §2.1 home (a): one row per change set. An approved version never changes. */
export const companySettingsVersion = sqliteTable(
  'company_settings_version',
  {
    id: text('id').primaryKey(),
    seq: integer('seq').notNull().unique('uq_company_settings_version_seq'),
    schemaVersion: integer('schema_version').notNull(),
    valuesJson: text('values_json').notNull(), // the whole CompanySettings document (zod, packages/contracts)
    changedJson: text('changed_json').notNull().default('[]'), // CFG-IDs with old and new values
    baseVersionId: ref('base_version_id', 'company_settings_version'), // the version this change set edits
    state: text('state', { enum: COMPANY_SETTINGS_STATE }).notNull(),
    effectiveFromOn: bizDate('effective_from_on'), // set on approval (13 §5.3)
    reason: text('reason').notNull(), // company data, not person data: plaintext
    editedByPersonId: ref('edited_by_person_id', 'person').notNull(),
    needsHrSponsor: flag('needs_hr_sponsor').notNull().default(false), // touches CFG-001, CFG-002 or CFG-003 (13 §2.4)
    approvalId: ref('approval_id', 'approval'),
    bootstrap: flag('bootstrap').notNull().default(false), // version 1, seeded with D5's and D6's values
    approvedAt: instant('approved_at'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    check('company_settings_version_seq', sql`${t.seq} >= 1`),
    check('company_settings_version_schema_version', sql`${t.schemaVersion} >= 1`),
    isDate(t.effectiveFromOn),
    check('company_settings_version_reason', sql`length(${t.reason}) BETWEEN 1 AND 300`),
    isInstant(t.approvedAt),
    check('company_settings_version_bootstrap_first', sql`${t.bootstrap} = 0 OR ${t.seq} = 1`),
    check(
      'company_settings_version_approved',
      sql`${t.state} <> 'approved' OR ${t.approvalId} IS NOT NULL OR ${t.bootstrap} = 1`,
    ),
    check('company_settings_version_effective', sql`${t.state} <> 'approved' OR ${t.effectiveFromOn} IS NOT NULL`),
    // one open change set at a time (inferred); bootstrap is 0 on every such row
    uniqueIndex('ux_csv_one_open').on(t.bootstrap).where(sql`${t.state} IN ('draft','pending_approval')`),
    index('ix_csv_effective').on(t.state, t.effectiveFromOn, t.seq),
  ],
);
