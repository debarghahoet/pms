// The workspace (migration 0004; docs/dev/workspace.md): goals, quantitative targets, one-on-ones, 360 feedback,
// reviews with grades, comments, change logs, invitations, per-person preferences, admin view-as sessions and a
// small settings table. Every table is prefixed `ws_` and is keyed only on
// person and org_unit, so it works on a database that holds no programme or cycle.
// Conventions here: ids are UUIDv4 text; `_on` is a business date and `_at` an instant; `_ct` is sealed content;
// numbers that people enter are integers in thousandths (12.5 is 12500), never floats; `created_at` and `updated_at`
// are set by the writer. There is no `version` column, so no version trigger: the last write wins.
import { sql } from 'drizzle-orm';
import { type AnySQLiteColumn, check, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import {
  WS_ACTIVITY_ENTITY_KIND,
  WS_COMMENT_ENTITY_KIND,
  WS_FEEDBACK_ANONYMITY,
  WS_FEEDBACK_RELATIONSHIP,
  WS_FEEDBACK_REQUEST_KIND,
  WS_FEEDBACK_REQUEST_STATE,
  WS_FEEDBACK_REVIEWER_STATE,
  WS_INVITATION_SEND_STATE,
  WS_KEY_RESULT_METRIC,
  WS_KEY_RESULT_STATE,
  WS_MEETING_CADENCE,
  WS_MEETING_ITEM_KIND,
  WS_MEETING_NOTE_VISIBILITY,
  WS_MEETING_STATE,
  WS_OBJECTIVE_APPROVAL_STATE,
  WS_OBJECTIVE_LEVEL,
  WS_OBJECTIVE_STATE,
  WS_POTENTIAL,
  WS_PROGRESS_STATUS,
  WS_REVIEW_CYCLE_STATE,
  WS_TARGET_AGGREGATION,
  WS_TARGET_CADENCE,
  WS_TARGET_DIRECTION,
  WS_TARGET_STATE,
  WS_TARGET_UNIT,
} from '../../packages/contracts/api/ws-enums.ts';
import { bizDate, checks, flag, instant, isDate, isInstant, ref } from './_table.ts';

/** created_at and updated_at, both set by the writer. */
const stamps = () => ({
  createdAt: instant('created_at').notNull(),
  updatedAt: instant('updated_at').notNull(),
});
const stampChecks = (t: { createdAt: AnySQLiteColumn; updatedAt: AnySQLiteColumn }) => [isInstant(t.createdAt), isInstant(t.updatedAt)];

/** Small workspace-wide values an admin may change: the grade scale and the default question sets. */
export const wsSetting = sqliteTable(
  'ws_setting',
  {
    key: text('key').primaryKey(),
    valueJson: text('value_json').notNull(),
    updatedByPersonId: ref('updated_by_person_id', 'person'),
    updatedAt: instant('updated_at').notNull(),
  },
  (t) => [...checks(t), isInstant(t.updatedAt)],
);

/**
 * An objective at company, department or individual level; `parent_objective_id` aligns it under another. `weight` is
 * its share of its owner's objectives for the period, a whole percent. The approval fields hold the manager's
 * agreement where one is asked for: who decided, when, and a short plain note.
 */
export const wsObjective = sqliteTable(
  'ws_objective',
  {
    id: text('id').primaryKey(),
    level: text('level', { enum: WS_OBJECTIVE_LEVEL }).notNull(),
    orgUnitId: ref('org_unit_id', 'org_unit'), // the department, for a department objective
    ownerPersonId: ref('owner_person_id', 'person').notNull(),
    parentObjectiveId: ref('parent_objective_id', 'ws_objective'),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    periodKey: text('period_key').notNull(), // such as 2026-Q4, 2026-H2 or 2026
    periodFrom: bizDate('period_from').notNull(),
    periodTo: bizDate('period_to').notNull(),
    state: text('state', { enum: WS_OBJECTIVE_STATE }).notNull().default('draft'),
    status: text('status', { enum: WS_PROGRESS_STATUS }).notNull().default('on_track'),
    weight: integer('weight').notNull().default(0), // a whole percent, 0 to 100
    approvalState: text('approval_state', { enum: WS_OBJECTIVE_APPROVAL_STATE }).notNull().default('not_required'),
    submittedAt: instant('submitted_at'),
    decidedByPersonId: ref('decided_by_person_id', 'person'),
    decidedAt: instant('decided_at'),
    decisionNote: text('decision_note'), // plain text, not sealed
    createdByPersonId: ref('created_by_person_id', 'person').notNull(),
    ...stamps(),
  },
  (t) => [
    ...checks(t),
    ...stampChecks(t),
    isDate(t.periodFrom),
    isDate(t.periodTo),
    isInstant(t.submittedAt),
    isInstant(t.decidedAt),
    check('ws_objective_weight', sql`${t.weight} BETWEEN 0 AND 100`),
    check('ws_objective_decision_note_len', sql`${t.decisionNote} IS NULL OR length(${t.decisionNote}) <= 500`),
    check('ws_objective_title', sql`length(${t.title}) BETWEEN 1 AND 200`),
    check('ws_objective_description_len', sql`length(${t.description}) <= 4000`),
    check('ws_objective_period_key', sql`length(${t.periodKey}) BETWEEN 1 AND 20`),
    check('ws_objective_period', sql`${t.periodTo} >= ${t.periodFrom}`),
    check('ws_objective_department', sql`${t.level} <> 'department' OR ${t.orgUnitId} IS NOT NULL`),
    check('ws_objective_not_own_parent', sql`${t.parentObjectiveId} IS NULL OR ${t.parentObjectiveId} <> ${t.id}`),
    index('ix_ws_objective_owner').on(t.ownerPersonId, t.periodKey),
    index('ix_ws_objective_period').on(t.periodKey, t.level, t.state),
    index('ix_ws_objective_unit').on(t.orgUnitId, t.periodKey),
    index('ix_ws_objective_parent').on(t.parentObjectiveId),
    index('ix_ws_objective_approval').on(t.approvalState, t.ownerPersonId),
  ],
);

/** A key result: a measured outcome under an objective. Values and weight are in thousandths. */
export const wsKeyResult = sqliteTable(
  'ws_key_result',
  {
    id: text('id').primaryKey(),
    objectiveId: ref('objective_id', 'ws_objective').notNull(),
    title: text('title').notNull(),
    metric: text('metric', { enum: WS_KEY_RESULT_METRIC }).notNull(),
    unit: text('unit'), // a short label such as "leads"; null when the metric says enough
    startValue: integer('start_value').notNull().default(0),
    targetValue: integer('target_value').notNull(),
    currentValue: integer('current_value').notNull().default(0), // a boolean metric holds 0 or 1000
    weight: integer('weight').notNull().default(1000),
    ownerPersonId: ref('owner_person_id', 'person').notNull(),
    dueOn: bizDate('due_on'),
    ordinal: integer('ordinal').notNull().default(0),
    state: text('state', { enum: WS_KEY_RESULT_STATE }).notNull().default('active'),
    ...stamps(),
  },
  (t) => [
    ...checks(t),
    ...stampChecks(t),
    isDate(t.dueOn),
    check('ws_key_result_title', sql`length(${t.title}) BETWEEN 1 AND 200`),
    check('ws_key_result_unit', sql`${t.unit} IS NULL OR length(${t.unit}) BETWEEN 1 AND 20`),
    check('ws_key_result_weight', sql`${t.weight} > 0`),
    index('ix_ws_key_result_objective').on(t.objectiveId, t.ordinal),
    index('ix_ws_key_result_owner').on(t.ownerPersonId, t.state),
  ],
);

/** One progress update of a key result: the value then, how it was going, and a short note. Never edited. */
export const wsKrUpdate = sqliteTable(
  'ws_kr_update',
  {
    id: text('id').primaryKey(),
    keyResultId: ref('key_result_id', 'ws_key_result').notNull(),
    value: integer('value').notNull(),
    status: text('status', { enum: WS_PROGRESS_STATUS }).notNull(),
    note: text('note').notNull().default(''),
    authorPersonId: ref('author_person_id', 'person').notNull(),
    createdAt: instant('created_at').notNull(),
  },
  (t) => [
    ...checks(t),
    isInstant(t.createdAt),
    check('ws_kr_update_note_len', sql`length(${t.note}) <= 2000`),
    index('ix_ws_kr_update_key_result').on(t.keyResultId, t.createdAt),
  ],
);

/** A quantitative target a manager sets for a person over a period, such as leads a month. */
export const wsTarget = sqliteTable(
  'ws_target',
  {
    id: text('id').primaryKey(),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    metricName: text('metric_name').notNull(),
    unit: text('unit', { enum: WS_TARGET_UNIT }).notNull(),
    direction: text('direction', { enum: WS_TARGET_DIRECTION }).notNull(), // whether a higher or a lower value is better
    aggregation: text('aggregation', { enum: WS_TARGET_AGGREGATION }).notNull(), // how entries become the achieved value
    cadence: text('cadence', { enum: WS_TARGET_CADENCE }).notNull(), // how often an entry is expected
    periodLabel: text('period_label').notNull(),
    periodFrom: bizDate('period_from').notNull(),
    periodTo: bizDate('period_to').notNull(),
    targetValue: integer('target_value').notNull(),
    setByPersonId: ref('set_by_person_id', 'person').notNull(),
    state: text('state', { enum: WS_TARGET_STATE }).notNull().default('active'),
    objectiveId: ref('objective_id', 'ws_objective'), // the goal this target counts toward, if any: at most one
    ...stamps(),
  },
  (t) => [
    ...checks(t),
    ...stampChecks(t),
    isDate(t.periodFrom),
    isDate(t.periodTo),
    check('ws_target_metric_name', sql`length(${t.metricName}) BETWEEN 1 AND 120`),
    check('ws_target_period_label', sql`length(${t.periodLabel}) BETWEEN 1 AND 40`),
    check('ws_target_period', sql`${t.periodTo} >= ${t.periodFrom}`),
    index('ix_ws_target_subject').on(t.subjectPersonId, t.state, t.periodFrom),
    index('ix_ws_target_set_by').on(t.setByPersonId, t.state),
    index('ix_ws_target_objective').on(t.objectiveId, t.state),
  ],
);

/** One day's value against a target; one row per target and date, replaced when re-entered. */
export const wsTargetEntry = sqliteTable(
  'ws_target_entry',
  {
    id: text('id').primaryKey(),
    targetId: ref('target_id', 'ws_target').notNull(),
    entryOn: bizDate('entry_on').notNull(),
    value: integer('value').notNull(),
    note: text('note').notNull().default(''),
    enteredByPersonId: ref('entered_by_person_id', 'person').notNull(),
    ...stamps(),
  },
  (t) => [
    ...checks(t),
    ...stampChecks(t),
    isDate(t.entryOn),
    check('ws_target_entry_note_len', sql`length(${t.note}) <= 500`),
    uniqueIndex('ux_ws_target_entry_day').on(t.targetId, t.entryOn),
  ],
);

/** A one-on-one between two people on a date. A recurring one is a row per occurrence, sharing `series_id`. */
export const wsMeeting = sqliteTable(
  'ws_meeting',
  {
    id: text('id').primaryKey(),
    organizerPersonId: ref('organizer_person_id', 'person').notNull(),
    participantPersonId: ref('participant_person_id', 'person').notNull(),
    scheduledOn: bizDate('scheduled_on').notNull(),
    startTime: text('start_time'), // HH:MM in IST, optional
    cadence: text('cadence', { enum: WS_MEETING_CADENCE }).notNull().default('none'),
    seriesId: text('series_id'), // a UUID shared by the occurrences of one recurring meeting
    state: text('state', { enum: WS_MEETING_STATE }).notNull().default('scheduled'),
    completedAt: instant('completed_at'),
    ...stamps(),
  },
  (t) => [
    ...checks(t),
    ...stampChecks(t),
    isDate(t.scheduledOn),
    isInstant(t.completedAt),
    check('ws_meeting_two_people', sql`${t.organizerPersonId} <> ${t.participantPersonId}`),
    check('ws_meeting_start_time', sql`${t.startTime} IS NULL OR ${t.startTime} GLOB '[0-2][0-9]:[0-5][0-9]'`),
    index('ix_ws_meeting_organizer').on(t.organizerPersonId, t.scheduledOn),
    index('ix_ws_meeting_participant').on(t.participantPersonId, t.scheduledOn),
    index('ix_ws_meeting_series').on(t.seriesId, t.scheduledOn),
  ],
);

/** A talking point or an action item of a meeting. The text is sealed. */
export const wsMeetingItem = sqliteTable(
  'ws_meeting_item',
  {
    id: text('id').primaryKey(),
    meetingId: ref('meeting_id', 'ws_meeting').notNull(),
    kind: text('kind', { enum: WS_MEETING_ITEM_KIND }).notNull(),
    textCt: text('text_ct').notNull(),
    authorPersonId: ref('author_person_id', 'person').notNull(),
    ownerPersonId: ref('owner_person_id', 'person'), // an action item's owner
    dueOn: bizDate('due_on'), // an action item's due date
    done: flag('done').notNull().default(false),
    ordinal: integer('ordinal').notNull().default(0),
    carriedFromItemId: ref('carried_from_item_id', 'ws_meeting_item'), // the open item of the last meeting it continues
    ...stamps(),
  },
  (t) => [
    ...checks(t),
    ...stampChecks(t),
    isDate(t.dueOn),
    index('ix_ws_meeting_item_meeting').on(t.meetingId, t.kind, t.ordinal),
    index('ix_ws_meeting_item_owner').on(t.ownerPersonId, t.done),
  ],
);

/** Notes on a meeting: shared with the other person, or private to their author. The body is sealed. */
export const wsMeetingNote = sqliteTable(
  'ws_meeting_note',
  {
    id: text('id').primaryKey(),
    meetingId: ref('meeting_id', 'ws_meeting').notNull(),
    authorPersonId: ref('author_person_id', 'person').notNull(),
    visibility: text('visibility', { enum: WS_MEETING_NOTE_VISIBILITY }).notNull(),
    bodyCt: text('body_ct').notNull(),
    ...stamps(),
  },
  (t) => [...checks(t), ...stampChecks(t), index('ix_ws_meeting_note_meeting').on(t.meetingId, t.visibility, t.authorPersonId)],
);

/**
 * A 360 feedback request about one person, with the questions as they were when it was made. `kind` is `given` for
 * feedback a person wrote without being asked: the same rows, with its author as the one reviewer.
 */
export const wsFeedbackRequest = sqliteTable(
  'ws_feedback_request',
  {
    id: text('id').primaryKey(),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    requestedByPersonId: ref('requested_by_person_id', 'person').notNull(),
    kind: text('kind', { enum: WS_FEEDBACK_REQUEST_KIND }).notNull().default('request'),
    title: text('title').notNull(),
    questionsJson: text('questions_json').notNull(),
    dueOn: bizDate('due_on'),
    anonymity: text('anonymity', { enum: WS_FEEDBACK_ANONYMITY }).notNull(),
    state: text('state', { enum: WS_FEEDBACK_REQUEST_STATE }).notNull().default('open'),
    releasedAt: instant('released_at'), // when the subject may read the answers
    releasedByPersonId: ref('released_by_person_id', 'person'),
    ...stamps(),
  },
  (t) => [
    ...checks(t),
    ...stampChecks(t),
    isDate(t.dueOn),
    isInstant(t.releasedAt),
    check('ws_feedback_request_title', sql`length(${t.title}) BETWEEN 1 AND 200`),
    check('ws_feedback_request_released', sql`${t.state} <> 'released' OR ${t.releasedAt} IS NOT NULL`),
    index('ix_ws_feedback_request_subject').on(t.subjectPersonId, t.state),
    index('ix_ws_feedback_request_requested_by').on(t.requestedByPersonId, t.createdAt),
  ],
);

/** One person asked to answer a 360 request. Their answers are sealed JSON. */
export const wsFeedbackReviewer = sqliteTable(
  'ws_feedback_reviewer',
  {
    id: text('id').primaryKey(),
    requestId: ref('request_id', 'ws_feedback_request').notNull(),
    reviewerPersonId: ref('reviewer_person_id', 'person').notNull(),
    relationship: text('relationship', { enum: WS_FEEDBACK_RELATIONSHIP }).notNull(),
    state: text('state', { enum: WS_FEEDBACK_REVIEWER_STATE }).notNull().default('pending'),
    answersCt: text('answers_ct'),
    declineReason: text('decline_reason'),
    submittedAt: instant('submitted_at'),
    ...stamps(),
  },
  (t) => [
    ...checks(t),
    ...stampChecks(t),
    isInstant(t.submittedAt),
    check('ws_feedback_reviewer_submitted', sql`${t.state} <> 'submitted' OR (${t.answersCt} IS NOT NULL AND ${t.submittedAt} IS NOT NULL)`),
    check('ws_feedback_reviewer_decline_reason', sql`${t.declineReason} IS NULL OR length(${t.declineReason}) <= 500`),
    uniqueIndex('ux_ws_feedback_reviewer').on(t.requestId, t.reviewerPersonId),
    index('ix_ws_feedback_reviewer_person').on(t.reviewerPersonId, t.state),
  ],
);

/** A review cycle, with the grade scale and questions as they were when it was made. */
export const wsReviewCycle = sqliteTable(
  'ws_review_cycle',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    periodFrom: bizDate('period_from').notNull(),
    periodTo: bizDate('period_to').notNull(),
    selfDueOn: bizDate('self_due_on'),
    managerDueOn: bizDate('manager_due_on'),
    gradeScaleJson: text('grade_scale_json').notNull(),
    questionsJson: text('questions_json').notNull(),
    state: text('state', { enum: WS_REVIEW_CYCLE_STATE }).notNull().default('draft'),
    createdByPersonId: ref('created_by_person_id', 'person').notNull(),
    ...stamps(),
  },
  (t) => [
    ...checks(t),
    ...stampChecks(t),
    isDate(t.periodFrom),
    isDate(t.periodTo),
    isDate(t.selfDueOn),
    isDate(t.managerDueOn),
    check('ws_review_cycle_name', sql`length(${t.name}) BETWEEN 1 AND 120`),
    check('ws_review_cycle_period', sql`${t.periodTo} >= ${t.periodFrom}`),
    index('ix_ws_review_cycle_state').on(t.state, t.periodFrom),
  ],
);

/**
 * One person's review in a cycle: self review, manager review, grades, potential, a promotion recommendation, and the
 * acknowledgement. Free text is sealed.
 */
export const wsReview = sqliteTable(
  'ws_review',
  {
    id: text('id').primaryKey(),
    cycleId: ref('cycle_id', 'ws_review_cycle').notNull(),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    managerPersonId: ref('manager_person_id', 'person'), // the manager when the review was created; null at the top
    selfCt: text('self_ct'),
    selfSubmittedAt: instant('self_submitted_at'),
    managerCt: text('manager_ct'),
    managerSubmittedAt: instant('manager_submitted_at'),
    proposedGrade: text('proposed_grade'), // a key of the cycle's grade scale
    finalGrade: text('final_grade'),
    proposedPotential: text('proposed_potential', { enum: WS_POTENTIAL }),
    finalPotential: text('final_potential', { enum: WS_POTENTIAL }),
    promotionRecommended: flag('promotion_recommended').notNull().default(false),
    promotionNoteCt: text('promotion_note_ct'),
    calibrationNoteCt: text('calibration_note_ct'),
    publishedAt: instant('published_at'),
    acknowledgedAt: instant('acknowledged_at'),
    ackNoteCt: text('ack_note_ct'),
    ...stamps(),
  },
  (t) => [
    ...checks(t),
    ...stampChecks(t),
    isInstant(t.selfSubmittedAt),
    isInstant(t.managerSubmittedAt),
    isInstant(t.publishedAt),
    isInstant(t.acknowledgedAt),
    check('ws_review_not_own_manager', sql`${t.managerPersonId} IS NULL OR ${t.managerPersonId} <> ${t.subjectPersonId}`),
    uniqueIndex('ux_ws_review_subject').on(t.cycleId, t.subjectPersonId),
    index('ix_ws_review_manager').on(t.managerPersonId, t.cycleId),
    index('ix_ws_review_person').on(t.subjectPersonId, t.publishedAt),
  ],
);

/**
 * A comment on a workspace thing, such as an objective: plain text, shown to whoever may see the thing. `entity_id` is
 * the thing's id and has no foreign key, since the kind decides the table. A deleted comment keeps its row.
 */
export const wsComment = sqliteTable(
  'ws_comment',
  {
    id: text('id').primaryKey(),
    entityKind: text('entity_kind', { enum: WS_COMMENT_ENTITY_KIND }).notNull(),
    entityId: text('entity_id').notNull(),
    authorPersonId: ref('author_person_id', 'person').notNull(),
    body: text('body').notNull(),
    createdAt: instant('created_at').notNull(),
    deletedAt: instant('deleted_at'),
  },
  (t) => [
    ...checks(t),
    isInstant(t.createdAt),
    isInstant(t.deletedAt),
    check('ws_comment_body', sql`length(${t.body}) BETWEEN 1 AND 2000`),
    index('ix_ws_comment_entity').on(t.entityKind, t.entityId, t.createdAt),
  ],
);

/**
 * One line of a thing's change log: who did what, when, in a short plain summary. Never edited, and never holds
 * sealed content: a summary names what changed ("Changed the due date"), not what a sealed field says.
 */
export const wsActivity = sqliteTable(
  'ws_activity',
  {
    id: text('id').primaryKey(),
    entityKind: text('entity_kind', { enum: WS_ACTIVITY_ENTITY_KIND }).notNull(),
    entityId: text('entity_id').notNull(),
    actorPersonId: ref('actor_person_id', 'person').notNull(),
    action: text('action').notNull(), // a short machine name such as `created` or `status_changed`
    summary: text('summary').notNull().default(''),
    createdAt: instant('created_at').notNull(),
  },
  (t) => [
    ...checks(t),
    isInstant(t.createdAt),
    check('ws_activity_action', sql`length(${t.action}) BETWEEN 1 AND 40`),
    check('ws_activity_summary_len', sql`length(${t.summary}) <= 300`),
    index('ix_ws_activity_entity').on(t.entityKind, t.entityId, t.createdAt),
  ],
);

/** The invitation of a person an admin added: one row a person, updated when it is sent again. */
export const wsInvitation = sqliteTable(
  'ws_invitation',
  {
    id: text('id').primaryKey(),
    personId: ref('person_id', 'person').notNull(),
    email: text('email').notNull(),
    invitedByPersonId: ref('invited_by_person_id', 'person').notNull(),
    invitedAt: instant('invited_at').notNull(),
    lastSentAt: instant('last_sent_at'),
    sendState: text('send_state', { enum: WS_INVITATION_SEND_STATE }).notNull(),
    acceptedAt: instant('accepted_at'), // their first sign-in
  },
  (t) => [
    ...checks(t),
    isInstant(t.invitedAt),
    isInstant(t.lastSentAt),
    isInstant(t.acceptedAt),
    check('ws_invitation_email', sql`${t.email} = lower(${t.email}) AND instr(${t.email}, '@') > 1`),
    uniqueIndex('ux_ws_invitation_person').on(t.personId),
    index('ix_ws_invitation_email').on(t.email),
  ],
);

/**
 * One preference of one person, such as which guided tours they have finished: a short key and a JSON value, replaced
 * when it is set again. Nothing here is sealed, so nothing private belongs in a value.
 */
export const wsPref = sqliteTable(
  'ws_pref',
  {
    personId: ref('person_id', 'person').notNull(),
    key: text('key').notNull(),
    valueJson: text('value_json').notNull(),
    updatedAt: instant('updated_at').notNull(),
  },
  (t) => [
    ...checks(t),
    isInstant(t.updatedAt),
    check('ws_pref_key', sql`length(${t.key}) BETWEEN 1 AND 60`),
    primaryKey({ columns: [t.personId, t.key] }),
  ],
);

/**
 * An admin looking at the workspace as another person, read-only: one row per session, replaced when the same session
 * starts again. `session_id_hash` is `session.id_hash` and has no foreign key, since a session row is deleted when it
 * ends and this row is the record that stays. It is in force while `ended_at` is null and `expires_at` is later than now.
 */
export const wsViewAs = sqliteTable(
  'ws_view_as',
  {
    sessionIdHash: text('session_id_hash').primaryKey(),
    adminPersonId: ref('admin_person_id', 'person').notNull(),
    targetPersonId: ref('target_person_id', 'person').notNull(),
    reason: text('reason').notNull(), // plain text, not sealed
    startedAt: instant('started_at').notNull(),
    expiresAt: instant('expires_at').notNull(),
    endedAt: instant('ended_at'),
  },
  (t) => [
    ...checks(t),
    isInstant(t.startedAt),
    isInstant(t.expiresAt),
    isInstant(t.endedAt),
    check('ws_view_as_reason', sql`length(${t.reason}) BETWEEN 5 AND 300`),
    check('ws_view_as_not_self', sql`${t.adminPersonId} <> ${t.targetPersonId}`),
    check('ws_view_as_expires', sql`${t.expiresAt} > ${t.startedAt}`),
    index('ix_ws_view_as_admin').on(t.adminPersonId, t.startedAt),
  ],
);
