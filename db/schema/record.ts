// record (08 §3.9): conversations and reviews, their immutable versions, action items,
// acknowledgements, ratings and scores (outcomes) and the talent board's placements.
import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, real, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core';
import { bizDate, checks, flag, instant, isDate, isInstant, ref, std, withoutRowid } from './_table.ts';
import {
  ACK_STATE,
  ACK_TARGET_TYPE,
  ACTION_ITEM_OWNER,
  ACTION_ITEM_STATE,
  DEPT_HEAD_STATE,
  GUARDRAIL_STATE,
  OUTCOME_KIND,
  OUTCOME_MOMENT,
  OUTCOME_STATE,
  RECORD_KIND,
  RECORD_STATE,
  SUGGESTION_BASIS,
  TALENT_BAND,
  TALENT_PLACEMENT_STATE,
  WORK_ETHICS_CHECK,
} from './enums.ts';

/** D75: content is one encrypted JSON document per version. */
export const record = sqliteTable(
  'record',
  {
    id: text('id').primaryKey(),
    kind: text('kind', { enum: RECORD_KIND }).notNull(),
    programmeId: ref('programme_id', 'programme').notNull(),
    programmeVersionId: ref('programme_version_id', 'programme_version').notNull(), // renders the right form version
    cycleId: ref('cycle_id', 'cycle'),
    assignmentId: ref('assignment_id', 'assignment').unique('uq_record_assignment_id'), // NULL for an ad hoc check-in (SCR-04)
    componentKey: text('component_key').notNull(),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    authorPersonId: ref('author_person_id', 'person').notNull(), // the conductor: a delegate when delegated
    accountablePersonId: ref('accountable_person_id', 'person').notNull(), // RT-02 attribution
    delegationId: ref('delegation_id', 'delegation'),
    recordOn: bizDate('record_on').notNull(), // the conversation's date (05 §2.2)
    state: text('state', { enum: RECORD_STATE }).notNull(),
    currentSeq: integer('current_seq').notNull().default(0),
    draftCt: text('draft_ct'), // author-only (AZ-55 a)
    draftSavedAt: instant('draft_saved_at'),
    concernFlag: flag('concern_flag'), // the latest submitted version's (D30)
    ackState: text('ack_state', { enum: ACK_STATE }).notNull().default('none'),
    ackDueOn: bizDate('ack_due_on'), // shared + 7 days (D88)
    outcomeId: ref('outcome_id', 'outcome'), // a manager review's quarter rating
    writtenAfterChange: flag('written_after_change').notNull().default(false), // AZ-75
    firstSubmittedAt: instant('first_submitted_at'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isDate(t.recordOn),
    check('record_current_seq', sql`${t.currentSeq} >= 0`),
    isInstant(t.draftSavedAt),
    isDate(t.ackDueOn),
    isInstant(t.firstSubmittedAt),
    check('record_submitted_seq', sql`${t.state} <> 'submitted' OR ${t.currentSeq} >= 1`),
    check('record_author', sql`${t.kind} = 'self_review' OR ${t.authorPersonId} <> ${t.subjectPersonId}`),
    index('ix_record_subject').on(t.subjectPersonId, t.recordOn), // timelines (RPT-02, RPT-11)
    index('ix_record_author').on(t.authorPersonId, t.state), // My tasks: drafts
    index('ix_record_cycle').on(t.cycleId, t.kind, t.state), // summaries, evidence
  ],
);

/** Immutable (trg_record_version_no_update, _no_delete); BR-32. */
export const recordVersion = withoutRowid(
  sqliteTable(
    'record_version',
    {
      recordId: ref('record_id', 'record').notNull(),
      seq: integer('seq').notNull(),
      subjectPersonId: ref('subject_person_id', 'person').notNull(),
      recordOn: bizDate('record_on').notNull(),
      contentCt: text('content_ct').notNull(),
      concernFlag: flag('concern_flag'),
      actionItemsOpen: integer('action_items_open').notNull().default(0),
      submittedByPersonId: ref('submitted_by_person_id', 'person').notNull(),
      onBehalfOfPersonId: ref('on_behalf_of_person_id', 'person'), // AZ-68
      delegationId: ref('delegation_id', 'delegation'),
      submittedAt: instant('submitted_at').notNull(),
      amendReasonCode: text('amend_reason_code'),
    },
    (t) => [
      ...checks(t),
      check('record_version_seq', sql`${t.seq} >= 1`),
      primaryKey({ columns: [t.recordId, t.seq] }), // the unique-key guard for submit (07 §5.2)
      check('record_version_amend_reason', sql`${t.seq} = 1 OR ${t.amendReasonCode} IS NOT NULL`),
      index('ix_rv_subject').on(t.subjectPersonId, t.submittedAt),
    ],
  ),
);

/** T5: carried forward; RT-19's development actions. */
export const actionItem = sqliteTable(
  'action_item',
  {
    id: text('id').primaryKey(),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    originRecordId: ref('origin_record_id', 'record').notNull(),
    originSeq: integer('origin_seq').notNull(),
    owner: text('owner', { enum: ACTION_ITEM_OWNER }).notNull(),
    textCt: text('text_ct').notNull(),
    dueOn: bizDate('due_on'),
    state: text('state', { enum: ACTION_ITEM_STATE }).notNull(),
    carriedCount: integer('carried_count').notNull().default(0),
    closedInRecordId: ref('closed_in_record_id', 'record'),
    developmentAction: flag('development_action').notNull().default(false),
    createdOn: bizDate('created_on').notNull(),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isDate(t.dueOn),
    check('action_item_carried_count', sql`${t.carriedCount} >= 0`),
    isDate(t.createdOn),
    index('ix_action_item_subject').on(t.subjectPersonId, t.state),
    index('ix_action_item_origin').on(t.originRecordId),
  ],
);

/** Append-only (trg_acknowledgement_no_update, _no_delete): one per version (D87). */
export const acknowledgement = sqliteTable(
  'acknowledgement',
  {
    id: text('id').primaryKey(),
    targetType: text('target_type', { enum: ACK_TARGET_TYPE }).notNull(),
    targetId: text('target_id').notNull(),
    targetSeq: integer('target_seq').notNull(),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    commentCt: text('comment_ct'), // the employee's note (D83)
    acknowledgedAt: instant('acknowledged_at').notNull(),
    dueOn: bizDate('due_on').notNull(),
    late: flag('late').notNull(),
  },
  (t) => [
    ...checks(t),
    check('acknowledgement_target_seq', sql`${t.targetSeq} >= 1`),
    isDate(t.dueOn),
    unique('uq_acknowledgement_target').on(t.targetType, t.targetId, t.targetSeq),
    index('ix_ack_subject').on(t.subjectPersonId, t.acknowledgedAt),
  ],
);

/** At most one per participant per rated cycle (07 §9.1). */
export const outcome = sqliteTable(
  'outcome',
  {
    id: text('id').primaryKey(),
    kind: text('kind', { enum: OUTCOME_KIND }).notNull(),
    programmeId: ref('programme_id', 'programme').notNull(),
    cycleId: ref('cycle_id', 'cycle').notNull(),
    assignmentId: ref('assignment_id', 'assignment'),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    reviewerPersonId: ref('reviewer_person_id', 'person').notNull(),
    periodFrom: bizDate('period_from').notNull(),
    periodTo: bizDate('period_to').notNull(),
    moment: text('moment', { enum: OUTCOME_MOMENT }).notNull(),
    state: text('state', { enum: OUTCOME_STATE }).notNull(),
    currentSeq: integer('current_seq').notNull().default(0),
    draftValuesJson: text('draft_values_json'),
    draftNarrativeCt: text('draft_narrative_ct'),
    deptHeadState: text('dept_head_state', { enum: DEPT_HEAD_STATE }).notNull().default('off'),
    deptHeadPersonId: ref('dept_head_person_id', 'person'),
    deptHeadReturnCode: text('dept_head_return_code'), // restricted metadata (06 §7.1)
    releaseOn: bizDate('release_on'), // NULL: released on approval (Product Q1, Q3)
    releasedAt: instant('released_at'),
    releasedByPersonId: ref('released_by_person_id', 'person'),
    finalisedAt: instant('finalised_at'), // weekly only
    autoFinalised: flag('auto_finalised').notNull().default(false), // D8's option
    ackState: text('ack_state', { enum: ACK_STATE }).notNull().default('none'),
    ackDueOn: bizDate('ack_due_on'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isDate(t.releaseOn),
    isInstant(t.releasedAt),
    isInstant(t.finalisedAt),
    isDate(t.ackDueOn),
    unique('uq_outcome_cycle_subject_kind').on(t.cycleId, t.subjectPersonId, t.kind),
    check('outcome_finalised_weekly', sql`${t.kind} = 'weekly_score' OR ${t.state} <> 'finalised'`),
    check('outcome_weekly_states', sql`${t.kind} <> 'weekly_score' OR ${t.state} IN ('draft','finalised')`),
    check('outcome_released', sql`${t.state} <> 'released' OR ${t.releasedAt} IS NOT NULL`),
    index('ix_outcome_reviewer').on(t.reviewerPersonId, t.state, t.cycleId), // SCR-31
    index('ix_outcome_subject').on(t.subjectPersonId, t.kind, t.periodTo), // evidence, BR-51
    index('ix_outcome_cycle').on(t.cycleId, t.state), // release, summaries
  ],
);

/** Immutable: values plaintext, narrative ciphertext. */
export const outcomeVersion = withoutRowid(
  sqliteTable(
    'outcome_version',
    {
      outcomeId: ref('outcome_id', 'outcome').notNull(),
      seq: integer('seq').notNull(),
      subjectPersonId: ref('subject_person_id', 'person').notNull(),
      periodTo: bizDate('period_to').notNull(),
      rating: integer('rating'), // company 1–5, quarter 1–4
      suggestion: integer('suggestion'),
      suggestionNum: integer('suggestion_num'),
      suggestionDen: integer('suggestion_den'),
      suggestionWeeks: integer('suggestion_weeks'),
      suggestionBasis: text('suggestion_basis', { enum: SUGGESTION_BASIS }),
      scoreNum: integer('score_num'), // the weekly score (PM-16)
      scoreDen: integer('score_den'),
      scoreReal: real('score_real'), // sorting only
      workEthics: integer('work_ethics'), // weekly (M9)
      workEthicsChanged: flag('work_ethics_changed'),
      workEthicsCheck: text('work_ethics_check', { enum: WORK_ETHICS_CHECK }), // D32
      transition: flag('transition').notNull().default(false), // PM-14
      ratingDefinitionVersionId: ref('rating_definition_version_id', 'rating_definition_version'),
      // company: reason, strengths, growth areas, work-ethics note, links, evidence counts; weekly: comment, reason
      narrativeCt: text('narrative_ct'),
      guardrailState: text('guardrail_state', { enum: GUARDRAIL_STATE }),
      submittedByPersonId: ref('submitted_by_person_id', 'person').notNull(),
      submittedAt: instant('submitted_at').notNull(),
      amendReasonCode: text('amend_reason_code'),
    },
    (t) => [
      ...checks(t),
      check('outcome_version_seq', sql`${t.seq} >= 1`),
      check('outcome_version_rating', sql`${t.rating} IS NULL OR ${t.rating} BETWEEN 1 AND 5`),
      check('outcome_version_suggestion', sql`${t.suggestion} IS NULL OR ${t.suggestion} BETWEEN 1 AND 5`),
      check('outcome_version_suggestion_den', sql`${t.suggestionDen} IS NULL OR ${t.suggestionDen} > 0`),
      check('outcome_version_score_den', sql`${t.scoreDen} IS NULL OR ${t.scoreDen} > 0`),
      check('outcome_version_work_ethics', sql`${t.workEthics} IS NULL OR ${t.workEthics} BETWEEN 1 AND 5`),
      primaryKey({ columns: [t.outcomeId, t.seq] }),
      check('outcome_version_amend_reason', sql`${t.seq} = 1 OR ${t.amendReasonCode} IS NOT NULL`),
      check('outcome_version_suggestion_pair', sql`(${t.suggestionNum} IS NULL) = (${t.suggestionDen} IS NULL)`),
      check('outcome_version_score_pair', sql`(${t.scoreNum} IS NULL) = (${t.scoreDen} IS NULL)`),
      index('ix_ov_subject').on(t.subjectPersonId, t.periodTo),
    ],
  ),
);

/** 05 §7: the cell is plaintext; its content class is set by policy (D75). */
export const talentPlacement = sqliteTable(
  'talent_placement',
  {
    id: text('id').primaryKey(),
    cycleId: ref('cycle_id', 'cycle').notNull(),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    assessorPersonId: ref('assessor_person_id', 'person').notNull(),
    assessmentRecordId: ref('assessment_record_id', 'record'),
    departmentId: ref('department_id', 'org_unit').notNull(),
    potentialSum: integer('potential_sum'),
    potentialBand: text('potential_band', { enum: TALENT_BAND }), // 4–6, 7–10, 11–12
    performanceBand: text('performance_band', { enum: TALENT_BAND }), // D40
    cell: integer('cell'), // 05 §7's grid numbering
    moved: flag('moved').notNull().default(false),
    moveReasonCt: text('move_reason_ct'),
    flagsJson: text('flags_json').notNull().default('[]'), // card flags (05 §7.5)
    state: text('state', { enum: TALENT_PLACEMENT_STATE }).notNull(),
    ...std(),
  },
  (t) => [
    ...checks(t),
    check('talent_placement_potential_sum', sql`${t.potentialSum} IS NULL OR ${t.potentialSum} BETWEEN 4 AND 12`),
    check('talent_placement_cell', sql`${t.cell} IS NULL OR ${t.cell} BETWEEN 1 AND 9`),
    unique('uq_talent_placement_cycle_subject').on(t.cycleId, t.subjectPersonId),
    check('talent_placement_move_reason', sql`${t.moved} = 0 OR ${t.moveReasonCt} IS NOT NULL`),
    check('talent_placement_potential_pair', sql`(${t.potentialSum} IS NULL) = (${t.potentialBand} IS NULL)`),
    index('ix_tp_cycle_dept').on(t.cycleId, t.departmentId, t.cell),
  ],
);
