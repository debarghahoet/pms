// component (08 §3.11): 360 feedback. §A1.5: no DDL change for 360 twice a year (D26).
import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, sqliteTable, text, unique, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { bizDate, checks, flag, instant, isDate, isInstant, ref, std, withoutRowid } from './_table.ts';
import { FEEDBACK_MODE, FEEDBACK_REQUEST_STATE, NOMINATION_ADDED_BY, NOMINATION_STATE } from './enums.ts';

/** T13, D54: one per subject per feedback component. */
export const feedbackRequest = sqliteTable(
  'feedback_request',
  {
    id: text('id').primaryKey(),
    cycleId: ref('cycle_id', 'cycle').notNull(),
    componentKey: text('component_key').notNull(),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    reviewerPersonId: ref('reviewer_person_id', 'person').notNull(),
    mode: text('mode', { enum: FEEDBACK_MODE }).notNull(), // fixed before open (D54)
    k: integer('k').notNull(),
    minNominations: integer('min_nominations').notNull(),
    maxNominations: integer('max_nominations').notNull(),
    state: text('state', { enum: FEEDBACK_REQUEST_STATE }).notNull(),
    nSubmitted: integer('n_submitted'), // written only at close
    closedAt: instant('closed_at'),
    deleteAfterOn: bizDate('delete_after_on'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    check('feedback_request_k', sql`${t.k} >= 3`),
    check('feedback_request_min_nominations', sql`${t.minNominations} >= 2`),
    isInstant(t.closedAt),
    isDate(t.deleteAfterOn),
    unique('uq_feedback_request_cycle_component_subject').on(t.cycleId, t.componentKey, t.subjectPersonId),
    check('feedback_request_anonymous_k', sql`${t.mode} = 'reviewer_visible' OR ${t.minNominations} >= ${t.k}`),
    check('feedback_request_nominations', sql`${t.maxNominations} >= ${t.minNominations}`),
    index('ix_feedback_request_reviewer').on(t.reviewerPersonId, t.state),
  ],
);

/** Each nominee's status: rater and job only (06). */
export const feedbackNomination = sqliteTable(
  'feedback_nomination',
  {
    id: text('id').primaryKey(),
    requestId: ref('request_id', 'feedback_request').notNull(),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    raterPersonId: ref('rater_person_id', 'person').notNull(),
    addedBy: text('added_by', { enum: NOMINATION_ADDED_BY }).notNull(),
    state: text('state', { enum: NOMINATION_STATE }).notNull(),
    responded: flag('responded').notNull().default(false),
    replacedById: ref('replaced_by_id', 'feedback_nomination'),
    declineReasonCt: text('decline_reason_ct'), // SCR-36: kept only here
    ...std(),
  },
  (t) => [
    ...checks(t),
    unique('uq_feedback_nomination_request_rater').on(t.requestId, t.raterPersonId),
    check('feedback_nomination_not_self', sql`${t.raterPersonId} <> ${t.subjectPersonId}`),
    index('ix_feedback_nomination_rater').on(t.raterPersonId, t.state),
  ],
);

/**
 * D72: no timestamps, no actor, no sequence; stored under a random id. subject_person_id is a deliberate
 * exception to LL-03: no record date. answers_json is {questionId: "v1.…"} with AAD request|question.
 */
export const feedbackResponse = withoutRowid(
  sqliteTable(
    'feedback_response',
    {
      id: text('id').primaryKey(),
      requestId: ref('request_id', 'feedback_request').notNull(),
      subjectPersonId: ref('subject_person_id', 'person').notNull(),
      handle: text('handle'), // HMAC-SHA256(K_anon, nomination_id) while open; NULL after close
      raterPersonId: ref('rater_person_id', 'person'), // reviewer-visible mode only
      answersJson: text('answers_json').notNull(),
    },
    (t) => [
      ...checks(t),
      check('feedback_response_handle_or_rater', sql`${t.handle} IS NULL OR ${t.raterPersonId} IS NULL`),
      uniqueIndex('ux_feedback_response_handle').on(t.requestId, t.handle).where(sql`${t.handle} IS NOT NULL`),
      uniqueIndex('ux_feedback_response_named')
        .on(t.requestId, t.raterPersonId)
        .where(sql`${t.raterPersonId} IS NOT NULL`),
    ],
  ),
);

/** n ≥ k at close: shuffled ciphertext per question. */
export const feedbackAggregate = withoutRowid(
  sqliteTable(
    'feedback_aggregate',
    {
      requestId: ref('request_id', 'feedback_request').notNull(),
      questionId: text('question_id').notNull(),
      subjectPersonId: ref('subject_person_id', 'person').notNull(),
      n: integer('n').notNull(),
      itemsJson: text('items_json').notNull(), // ["v1.…", …] in shuffled order
      createdOn: bizDate('created_on').notNull(), // the close date
      deleteAfterOn: bizDate('delete_after_on').notNull(),
    },
    (t) => [
      ...checks(t),
      check('feedback_aggregate_n', sql`${t.n} >= 0`),
      isDate(t.createdOn),
      isDate(t.deleteAfterOn),
      primaryKey({ columns: [t.requestId, t.questionId] }),
      index('ix_feedback_aggregate_subject').on(t.subjectPersonId),
    ],
  ),
);
