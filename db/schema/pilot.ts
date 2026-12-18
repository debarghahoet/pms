// The KPI-and-feedback pilot (migration 0006; docs/dev/pilot.md; pilot branch only, never merged into main): KPIs
// written as a title and a description, the person's note and the manager's rating of each KPI for each month, and
// self feedback. Free text is sealed (`_ct`). Levels are stored 1 to 4; their labels live in the contracts' PILOT_LEVELS
// (decision P2), so a label is never a database change.
// Unlike the `ws_` tables these have a `version` column (the contracts' updates carry it), so each has a version
// trigger: EVERY UPDATE on a pilot table must set `version = version + 1`, or it fails as CONFLICT_STALE. An upsert's
// DO UPDATE branch is an UPDATE too.
import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { PILOT_KPI_ORIGIN, PILOT_KPI_STATE, PILOT_SELF_FEEDBACK_STATE } from '../../packages/contracts/api/pilot.ts';
import { checks, id, instant, isInstant, ref, std } from './_table.ts';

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
    closedAt: instant('closed_at'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isInstant(t.closedAt),
    check('pilot_kpi_title', sql`length(${t.title}) BETWEEN 1 AND 120`),
    check('pilot_kpi_origin_creator', sql`(${t.origin} = 'own') = (${t.createdBy} = ${t.personId})`),
    check('pilot_kpi_closed', sql`(${t.state} = 'closed') = (${t.closedAt} IS NOT NULL)`),
    index('ix_pilot_kpi_person').on(t.personId, t.state),
    index('ix_pilot_kpi_created_by').on(t.createdBy),
  ],
);

/**
 * One month of one KPI: the person's note and level (`self_*`), and the manager's rating (`manager_*`), either of which
 * may come first. `month` is `YYYY-MM`. The sealed columns are bound to this row by `kpi_id` and `month`.
 */
export const pilotKpiMonth = sqliteTable(
  'pilot_kpi_month',
  {
    kpiId: ref('kpi_id', 'pilot_kpi').notNull(),
    month: text('month').notNull(),
    selfCt: text('self_ct'), // sealed
    selfLevel: integer('self_level'),
    selfAt: instant('self_at'),
    managerLevel: integer('manager_level'),
    managerCt: text('manager_ct'), // sealed; null when the manager wrote no comment
    managerBy: ref('manager_by', 'person'),
    managerAt: instant('manager_at'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isInstant(t.selfAt),
    isInstant(t.managerAt),
    primaryKey({ columns: [t.kpiId, t.month] }),
    check('pilot_kpi_month_month', sql`${t.month} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]' AND substr(${t.month}, 6, 2) BETWEEN '01' AND '12'`),
    check('pilot_kpi_month_self_level', sql`${t.selfLevel} IS NULL OR ${t.selfLevel} BETWEEN 1 AND 4`),
    check('pilot_kpi_month_manager_level', sql`${t.managerLevel} IS NULL OR ${t.managerLevel} BETWEEN 1 AND 4`),
    check('pilot_kpi_month_self_whole', sql`(${t.selfCt} IS NULL) = (${t.selfLevel} IS NULL) AND (${t.selfLevel} IS NULL) = (${t.selfAt} IS NULL)`),
    check(
      'pilot_kpi_month_manager_whole',
      sql`(${t.managerLevel} IS NULL) = (${t.managerBy} IS NULL) AND (${t.managerLevel} IS NULL) = (${t.managerAt} IS NULL) AND (${t.managerLevel} IS NOT NULL OR ${t.managerCt} IS NULL)`,
    ),
  ],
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
    selfLevel: integer('self_level'),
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
      sql`${t.state} <> 'submitted' OR (${t.answersCt} IS NOT NULL AND ${t.selfLevel} IS NOT NULL AND ${t.submittedAt} IS NOT NULL)`,
    ),
    check('pilot_self_feedback_requested', sql`${t.state} <> 'requested' OR (${t.requestedBy} IS NOT NULL AND ${t.requestedAt} IS NOT NULL)`),
    check('pilot_self_feedback_reply_whole', sql`(${t.replyCt} IS NULL) = (${t.repliedBy} IS NULL) AND (${t.replyCt} IS NULL) = (${t.repliedAt} IS NULL)`),
    index('ix_pilot_self_feedback_person').on(t.personId, t.state),
    index('ix_pilot_self_feedback_requested_by').on(t.requestedBy, t.state),
  ],
);
