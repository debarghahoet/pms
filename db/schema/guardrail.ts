// guardrail (08 §3.11): BR-50, BR-51 and BR-75's results, stored on the outcome version they checked.
import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { checks, instant, ref, withoutRowid } from './_table.ts';
import { GUARDRAIL_MODE, GUARDRAIL_RESULT, GUARDRAIL_ROUTE, GUARDRAIL_RULE } from './enums.ts';

export const guardrailResult = withoutRowid(
  sqliteTable(
    'guardrail_result',
    {
      outcomeId: ref('outcome_id', 'outcome').notNull(),
      outcomeSeq: integer('outcome_seq').notNull(),
      rule: text('rule', { enum: GUARDRAIL_RULE }).notNull(),
      subjectPersonId: ref('subject_person_id', 'person').notNull(),
      mode: text('mode', { enum: GUARDRAIL_MODE }).notNull(),
      result: text('result', { enum: GUARDRAIL_RESULT }).notNull(),
      route: text('route', { enum: GUARDRAIL_ROUTE }).notNull(), // BR-75
      routeRef: text('route_ref'), // e.g. 'narrative.reason' or the evidence record ids
      evidenceJson: text('evidence_json').notNull(), // counts and codes only
      evaluatedAt: instant('evaluated_at').notNull(),
    },
    (t) => [
      ...checks(t),
      check('guardrail_result_outcome_seq', sql`${t.outcomeSeq} >= 1`),
      primaryKey({ columns: [t.outcomeId, t.outcomeSeq, t.rule] }),
      check('guardrail_result_block_not_warned', sql`${t.mode} = 'warn' OR ${t.result} <> 'warned'`), // D14
      index('ix_guardrail_subject').on(t.subjectPersonId, t.evaluatedAt),
    ],
  ),
);
