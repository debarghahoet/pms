// The KPI-and-feedback pilot (migration 0006; docs/dev/pilot.md; pilot branch only, never merged into main): KPIs
// written as a title and a description, the person's note and the manager's rating of each KPI for each month, and
// self feedback. Free text is sealed (`_ct`). Levels are stored 1 to 4; their labels live in the contracts' PILOT_LEVELS
// (decision P2), so a label is never a database change.
// Unlike the `ws_` tables these have a `version` column (the contracts' updates carry it), so each has a version
// trigger: EVERY UPDATE on a pilot table must set `version = version + 1`, or it fails as CONFLICT_STALE. An upsert's
// DO UPDATE branch is an UPDATE too.
import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { PILOT_KPI_ORIGIN, PILOT_KPI_STATE, PILOT_SELF_FEEDBACK_STATE, PILOT_SF_QUESTION_MAX } from '../../packages/contracts/api/pilot.ts';
import { PILOT_KEKA_MISMATCH_KINDS } from '../../packages/contracts/api/pilot-keka.ts';
import { PILOT_NOTIFICATION_KIND, PILOT_SETTING_KEY } from '../../packages/contracts/api/pilot-notify.ts';
import { PILOT_KEKA_EVENT_STATUS, PILOT_OVERRIDE_FIELDS, PILOT_POSITION_SOURCES, PILOT_SIGNIN_PROBLEMS } from '../../packages/contracts/api/pilot-org.ts';
import { PILOT_CHECKIN, PILOT_PERIOD } from '../../packages/contracts/api/pilot-periods.ts';
import { bizDate, checks, flag, id, instant, isDate, isInstant, ref, std } from './_table.ts';

/**
 * One KPI of one person. `origin` says who made it: 'assigned' by their direct manager (`created_by` is not the person),
 * or 'own' by the person (`created_by` is the person). Closing keeps the history; a closed KPI can be reopened.
 */
export const pilotKpi = sqliteTable(
  'pilot_kpi',
  {
    id: id(),
    personId: ref('person_id', 'person').notNull(),
    origin: text('origin', { enum: PILOT_KPI_ORIGIN }).notNull(),
    createdBy: ref('created_by', 'person').notNull(),
    title: text('title').notNull(), // plain text, as goal titles are
    descriptionCt: text('description_ct'), // sealed
    state: text('state', { enum: PILOT_KPI_STATE }).notNull().default('active'),
    /** How often the manager rates it (decision P9); the department's default unless the creator chose another. */
    period: text('period', { enum: PILOT_PERIOD }).notNull().default('monthly'),
    /** How often the person writes a check-in (P12); the department's default unless the creator chose another. Added by migration 0016. */
    checkin: text('checkin', { enum: PILOT_CHECKIN }).notNull().default('monthly'),
    /**
     * The month (`YYYY-MM`, IST) the check-in cadence applies from: set when the KPI is made and whenever its cadence changes. NULL (a KPI
     * made before migration 0018) is the month it was made. A block that began before it is never asked for (review R3).
     */
    checkinFrom: text('checkin_from'),
    closedAt: instant('closed_at'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isInstant(t.closedAt),
    check('pilot_kpi_title', sql`length(${t.title}) BETWEEN 1 AND 120`),
    check('pilot_kpi_origin_creator', sql`(${t.origin} = 'own') = (${t.createdBy} = ${t.personId})`),
    check('pilot_kpi_closed', sql`(${t.state} = 'closed') = (${t.closedAt} IS NOT NULL)`),
    check('pilot_kpi_checkin_from', sql`${t.checkinFrom} IS NULL OR (${t.checkinFrom} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]' AND substr(${t.checkinFrom}, 6, 2) BETWEEN '01' AND '12')`),
    index('ix_pilot_kpi_person').on(t.personId, t.state),
    index('ix_pilot_kpi_created_by').on(t.createdBy),
  ],
);

/**
 * One month of one KPI: the person's note. (`self_level` is left over from before 21 Dec, when the person also said how they thought they did; old rows keep it, new writes leave it NULL, and no screen shows it.) `month` is `YYYY-MM`. The sealed column is bound to this row by `kpi_id` and `month`.
 * (Migration 0008 dropped the manager's columns: the manager rates once for each period, in `pilot_kpi_rating`.)
 */
export const pilotKpiMonth = sqliteTable(
  'pilot_kpi_month',
  {
    kpiId: ref('kpi_id', 'pilot_kpi').notNull(),
    month: text('month').notNull(),
    selfCt: text('self_ct'), // sealed
    selfLevel: integer('self_level'), // legacy: new writes leave it NULL
    selfAt: instant('self_at'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isInstant(t.selfAt),
    primaryKey({ columns: [t.kpiId, t.month] }),
    check('pilot_kpi_month_month', sql`${t.month} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]' AND substr(${t.month}, 6, 2) BETWEEN '01' AND '12'`),
    check('pilot_kpi_month_self_level', sql`${t.selfLevel} IS NULL OR ${t.selfLevel} BETWEEN 1 AND 4`),
    check('pilot_kpi_month_self_whole', sql`(${t.selfCt} IS NULL) = (${t.selfAt} IS NULL)`),
  ],
);

/**
 * The manager's rating of a KPI for one period (decision P9). `period_id` is `YYYY-MM`, `YYYY-Qn`, `YYYY-Hn` or `YYYY`
 * (packages/contracts/api/pilot-periods.ts says what each is and when it can be rated). The comment is sealed, and null when none was written.
 */
export const pilotKpiRating = sqliteTable(
  'pilot_kpi_rating',
  {
    kpiId: ref('kpi_id', 'pilot_kpi').notNull(),
    periodId: text('period_id').notNull(),
    level: integer('level').notNull(),
    commentCt: text('comment_ct'), // sealed
    ratedBy: ref('rated_by', 'person').notNull(),
    ratedAt: instant('rated_at').notNull(),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isInstant(t.ratedAt),
    primaryKey({ columns: [t.kpiId, t.periodId] }),
    check('pilot_kpi_rating_period_id', sql`${t.periodId} GLOB '[0-9][0-9][0-9][0-9]' OR ${t.periodId} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]' OR ${t.periodId} GLOB '[0-9][0-9][0-9][0-9]-Q[1-4]' OR ${t.periodId} GLOB '[0-9][0-9][0-9][0-9]-H[1-2]'`),
    check('pilot_kpi_rating_level', sql`${t.level} BETWEEN 1 AND 4`),
  ],
);

/**
 * A department's default KPI period and check-in cadence (P12), set by an admin; a department with no row is monthly for both. Keyed on
 * the department's `org_unit` id. `checkin` was added by migration 0016.
 */
export const pilotDepartmentPeriod = sqliteTable(
  'pilot_department_period',
  {
    orgUnitId: ref('org_unit_id', 'org_unit').primaryKey(),
    period: text('period', { enum: PILOT_PERIOD }).notNull(),
    checkin: text('checkin', { enum: PILOT_CHECKIN }).notNull().default('monthly'),
    updatedBy: ref('updated_by', 'person').notNull(),
    ...std(),
  },
  (t) => [...checks(t)],
);

/**
 * Self feedback: asked for by the person's direct manager (`requested`, until answered or `cancelled` by the asker), or
 * given unasked (created already `submitted`, with no `requested_by`). The answers are one sealed JSON; the manager's
 * reply is written once and may be edited.
 */
export const pilotSelfFeedback = sqliteTable(
  'pilot_self_feedback',
  {
    id: id(),
    personId: ref('person_id', 'person').notNull(),
    requestedBy: ref('requested_by', 'person'),
    requestNoteCt: text('request_note_ct'), // sealed
    requestedAt: instant('requested_at'),
    state: text('state', { enum: PILOT_SELF_FEEDBACK_STATE }).notNull(),
    answersCt: text('answers_ct'), // sealed JSON
    selfLevel: integer('self_level'), // legacy: new writes leave it NULL
    submittedAt: instant('submitted_at'),
    replyCt: text('reply_ct'), // sealed
    repliedBy: ref('replied_by', 'person'),
    repliedAt: instant('replied_at'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isInstant(t.requestedAt),
    isInstant(t.submittedAt),
    isInstant(t.repliedAt),
    check('pilot_self_feedback_level', sql`${t.selfLevel} IS NULL OR ${t.selfLevel} BETWEEN 1 AND 4`),
    check(
      'pilot_self_feedback_submitted',
      sql`${t.state} <> 'submitted' OR (${t.answersCt} IS NOT NULL AND ${t.submittedAt} IS NOT NULL)`,
    ),
    check('pilot_self_feedback_requested', sql`${t.state} <> 'requested' OR (${t.requestedBy} IS NOT NULL AND ${t.requestedAt} IS NOT NULL)`),
    check('pilot_self_feedback_reply_whole', sql`(${t.replyCt} IS NULL) = (${t.repliedBy} IS NULL) AND (${t.replyCt} IS NULL) = (${t.repliedAt} IS NULL)`),
    index('ix_pilot_self_feedback_person').on(t.personId, t.state),
    index('ix_pilot_self_feedback_requested_by').on(t.requestedBy, t.state),
  ],
);

/**
 * One self feedback question (decision P10). `department_id` NULL is the company set; a department that has at least one active
 * question of its own uses those, otherwise the company set. A question is never deleted: an admin archives it (`archived`), and
 * what a person answered keeps the text they saw (the answers are sealed with it). `position` orders a set, from 1.
 * The company set is inserted by migration 0014.
 */
export const pilotSfQuestion = sqliteTable(
  'pilot_sf_question',
  {
    id: id(),
    departmentId: ref('department_id', 'org_unit'),
    text: text('text').notNull(), // plain
    position: integer('position').notNull(),
    archived: flag('archived').notNull().default(false),
    createdBy: ref('created_by', 'person'),
    updatedBy: ref('updated_by', 'person'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    check('pilot_sf_question_text', sql`length(${t.text}) BETWEEN 1 AND ${sql.raw(String(PILOT_SF_QUESTION_MAX))}`),
    check('pilot_sf_question_position', sql`${t.position} >= 1`),
    index('ix_pilot_sf_question_dept').on(t.departmentId, t.archived, t.position),
  ],
);

/**
 * Department-level configurable position definitions (D-P4). Each department owns its own reusable set of
 * position labels (e.g. Department Head, Pod Lead, Engineering Manager) with a configurable tier (1 = top) and
 * free-form JSON metadata for future rules.
 */
export const pilotPosition = sqliteTable(
  'pilot_position',
  {
    id: id(),
    departmentId: ref('department_id', 'org_unit').notNull(),
    name: text('name').notNull(),
    tier: integer('tier').notNull().default(2),
    description: text('description'),
    metadataJson: text('metadata_json').notNull().default('{}'),
    archived: flag('archived').notNull().default(false),
    ...std(),
  },
  (t) => [
    ...checks(t),
    check('pilot_position_name', sql`length(${t.name}) BETWEEN 1 AND 80`),
    check('pilot_position_tier', sql`${t.tier} BETWEEN 1 AND 20`),
    check('pilot_position_desc', sql`${t.description} IS NULL OR length(${t.description}) <= 300`),
    index('ix_pilot_position_dept').on(t.departmentId, t.archived, t.tier),
  ],
);

/**
 * Attaches a department-level `pilot_position` to a person (optionally scoped to a pod inside that department).
 * Tracks whether the assignment came from Keka or was manually overridden by an admin.
 */
export const pilotPositionAssignment = sqliteTable(
  'pilot_position_assignment',
  {
    id: id(),
    personId: ref('person_id', 'person').notNull(),
    departmentId: ref('department_id', 'org_unit').notNull(),
    orgUnitId: ref('org_unit_id', 'org_unit'),
    positionId: ref('position_id', 'pilot_position').notNull(),
    source: text('source', { enum: PILOT_POSITION_SOURCES }).notNull().default('app'),
    isOverride: flag('is_override').notNull().default(false),
    overrideBy: ref('override_by', 'person'),
    overrideAt: instant('override_at'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isInstant(t.overrideAt),
    uniqueIndex('ux_pilot_pos_assign_person_dept').on(t.personId, t.departmentId),
    index('ix_pilot_pos_assign_position').on(t.positionId),
    index('ix_pilot_pos_assign_unit').on(t.orgUnitId),
  ],
);

/**
 * Records manual admin overrides per person per field (D-P5). Incoming Keka webhooks skip any field present here,
 * storing the latest Keka value in `keka_value` so the admin UI can show the divergence and offer "Reset to Keka".
 */
export const pilotOrgOverride = sqliteTable(
  'pilot_org_override',
  {
    personId: ref('person_id', 'person').notNull(),
    field: text('field', { enum: PILOT_OVERRIDE_FIELDS }).notNull(),
    setBy: ref('set_by', 'person').notNull(),
    setAt: instant('set_at').notNull(),
    reason: text('reason'),
    kekaValue: text('keka_value'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isInstant(t.setAt),
    primaryKey({ columns: [t.personId, t.field] }),
    check('pilot_org_override_reason', sql`${t.reason} IS NULL OR length(${t.reason}) <= 200`),
  ],
);

/**
 * Idempotent log & review queue for incoming Keka employee ingestion webhooks (D10 pilot exception).
 * Never stores secrets or full PII dumps — only non-PII summary, field keys, and status.
 */
export const pilotKekaEvent = sqliteTable(
  'pilot_keka_event',
  {
    id: id(),
    eventId: text('event_id').notNull().unique('uq_pilot_keka_event_id'),
    eventType: text('event_type').notNull(),
    hrSystemId: text('hr_system_id'),
    status: text('status', { enum: PILOT_KEKA_EVENT_STATUS }).notNull(),
    summary: text('summary').notNull(),
    detailsJson: text('details_json').notNull().default('{}'),
    receivedAt: instant('received_at').notNull(),
    processedAt: instant('processed_at'),
  },
  (t) => [
    ...checks(t),
    isInstant(t.receivedAt),
    isInstant(t.processedAt),
    check('pilot_keka_event_summary', sql`length(${t.summary}) <= 300`),
    index('ix_pilot_keka_event_status').on(t.status, t.receivedAt),
  ],
);

/**
 * One inbox item (P12; packages/contracts/api/pilot-notify.ts): for `person_id`, of a kind, made once (`dedupe_key` is unique, and
 * `notify` inserts with ON CONFLICT DO NOTHING). `subject_id` is the KPI or self feedback it is about (no foreign key: either table).
 * `params_json` holds ids, period ids, months and counts only, never text. `due_on` is a reminder's deadline (IST). `done_at` is set when
 * its condition clears; a reminder past `due_on` reads as done without it. Items older than 90 days are deleted.
 */
export const pilotNotification = sqliteTable(
  'pilot_notification',
  {
    id: id(),
    personId: ref('person_id', 'person').notNull(),
    kind: text('kind', { enum: PILOT_NOTIFICATION_KIND }).notNull(),
    dedupeKey: text('dedupe_key').notNull(),
    subjectId: text('subject_id'),
    paramsJson: text('params_json').notNull().default('{}'),
    dueOn: bizDate('due_on'),
    readAt: instant('read_at'),
    doneAt: instant('done_at'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isInstant(t.readAt),
    isInstant(t.doneAt),
    isDate(t.dueOn),
    check('pilot_notification_dedupe_key', sql`length(${t.dedupeKey}) BETWEEN 1 AND 200`),
    check('pilot_notification_subject_id', sql`${t.subjectId} IS NULL OR length(${t.subjectId}) BETWEEN 1 AND 64`),
    uniqueIndex('ux_pilot_notification_dedupe').on(t.dedupeKey),
    index('ix_pilot_notification_inbox').on(t.personId, t.doneAt, t.readAt),
    index('ix_pilot_notification_recent').on(t.personId, t.createdAt),
  ],
);

/** The pilot's own settings (P12): one row per key, the value as JSON. `email_paused` (a boolean) pauses all of the pilot's email; no row is false. */
export const pilotSetting = sqliteTable(
  'pilot_setting',
  {
    key: text('key', { enum: PILOT_SETTING_KEY }).primaryKey(),
    valueJson: text('value_json').notNull(),
    updatedBy: ref('updated_by', 'person').notNull(),
    ...std(),
  },
  (t) => [...checks(t)],
);

/**
 * The Keka matching mismatches still open (migration 0019): one per Keka employee and kind, refreshed by each import and
 * webhook and cleared when a later one no longer finds it or an admin fixes it. Only HR admins read them; they change no
 * one's sign-in, access, KPIs or notifications. `person_id` is the PMS person it is about, if there is one.
 */
export const pilotKekaMismatch = sqliteTable(
  'pilot_keka_mismatch',
  {
    hrSystemId: text('hr_system_id').notNull(),
    kind: text('kind', { enum: PILOT_KEKA_MISMATCH_KINDS }).notNull(),
    personId: ref('person_id', 'person'),
    /** Keka's name, company code and work email, so an admin can tell who it is and fix it. */
    displayName: text('display_name').notNull(),
    kekaCode: text('keka_code'),
    kekaEmail: text('keka_email'),
    foundAt: instant('found_at').notNull(),
  },
  (t) => [...checks(t), isInstant(t.foundAt), primaryKey({ columns: [t.hrSystemId, t.kind] }), index('ix_pilot_keka_mismatch_person').on(t.personId)],
);

/**
 * Sign-ins of a known person that were refused (migration 0020; AZ-12): one per person and reason with the latest time,
 * removed when they next sign in or an admin resets their Google sign-in. Nothing about who tried is kept, and an unknown
 * address is never stored. Only HR admins read them.
 */
export const pilotSigninProblem = sqliteTable(
  'pilot_signin_problem',
  {
    personId: ref('person_id', 'person').notNull(),
    reason: text('reason', { enum: PILOT_SIGNIN_PROBLEMS }).notNull(),
    lastAt: instant('last_at').notNull(),
  },
  (t) => [...checks(t), isInstant(t.lastAt), primaryKey({ columns: [t.personId, t.reason] })],
);
