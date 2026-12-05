// workflow (08 §3.8 with §A1.4): assignments and their append-only history.
import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core';
import { checks, instant, isInstant, ref, std } from './_table.ts';
import { ACTOR_ROLE, ASSIGNMENT_EVENT, ASSIGNMENT_KIND, ASSIGNMENT_STATE, EVENT_ACTOR_TYPE } from './enums.ts';

/**
 * 02 §5.2: one per subject per component per cycle. Hand-off tasks come from handoff_grant (§5.9).
 * §A1.4: 'goal_setting' and 'goal_review' are reviewer tasks, so the actor CHECK is unchanged.
 */
export const assignment = sqliteTable(
  'assignment',
  {
    id: text('id').primaryKey(),
    cycleId: ref('cycle_id', 'cycle').notNull(),
    windowId: ref('window_id', 'cycle_window').notNull(),
    programmeId: ref('programme_id', 'programme').notNull(),
    componentKey: text('component_key').notNull(),
    kind: text('kind', { enum: ASSIGNMENT_KIND }).notNull(),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    accountablePersonId: ref('accountable_person_id', 'person').notNull(), // 06's reviewer_assignment, frozen at open
    actorRole: text('actor_role', { enum: ACTOR_ROLE }).notNull(),
    state: text('state', { enum: ASSIGNMENT_STATE }).notNull(),
    dueAt: instant('due_at').notNull(),
    closeAt: instant('close_at').notNull(), // copied from the window; moved by a waiver's reopen or an extension
    recordId: ref('record_id', 'record'),
    outcomeId: ref('outcome_id', 'outcome'),
    submittedAt: instant('submitted_at'),
    reassignedCount: integer('reassigned_count').notNull().default(0),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isInstant(t.submittedAt),
    unique('uq_assignment_cycle_component_subject').on(t.cycleId, t.componentKey, t.subjectPersonId),
    check('assignment_submitted', sql`${t.state} <> 'submitted' OR ${t.submittedAt} IS NOT NULL`),
    check('assignment_due', sql`${t.dueAt} <= ${t.closeAt}`),
    check('assignment_self_kinds', sql`${t.actorRole} <> 'self' OR ${t.kind} IN ('self_review','feedback_nomination')`),
    index('ix_assignment_accountable').on(t.accountablePersonId, t.state, t.dueAt), // My tasks, RPT-01
    index('ix_assignment_subject').on(t.subjectPersonId, t.cycleId),
    index('ix_assignment_window').on(t.windowId, t.state), // window close
  ],
);

/** Append-only history (trg_assignment_event_no_update, trg_assignment_event_no_delete). */
export const assignmentEvent = sqliteTable(
  'assignment_event',
  {
    id: text('id').primaryKey(),
    assignmentId: ref('assignment_id', 'assignment').notNull(),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    event: text('event', { enum: ASSIGNMENT_EVENT }).notNull(),
    fromPersonId: ref('from_person_id', 'person'),
    toPersonId: ref('to_person_id', 'person'),
    actorType: text('actor_type', { enum: EVENT_ACTOR_TYPE }).notNull(),
    actorPersonId: ref('actor_person_id', 'person'),
    onBehalfOfPersonId: ref('on_behalf_of_person_id', 'person'),
    reasonCode: text('reason_code'),
    occurredAt: instant('occurred_at').notNull(),
  },
  (t) => [...checks(t), index('ix_assignment_event').on(t.assignmentId, t.occurredAt)],
);
