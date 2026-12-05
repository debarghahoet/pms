// population (08 §3.7): D24's explicit exceptions and the waivers that take people out of a denominator.
import { sql } from 'drizzle-orm';
import { check, index, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { bizDate, checks, instant, isDate, isInstant, ref, std } from './_table.ts';
import { POPULATION_OVERRIDE_MODE, WAIVER_REASON, WAIVER_SOURCE, WAIVER_STATE } from './enums.ts';

/** D24's explicit exceptions; step-up (06). */
export const populationOverride = sqliteTable(
  'population_override',
  {
    id: text('id').primaryKey(),
    programmeId: ref('programme_id', 'programme').notNull(),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    mode: text('mode', { enum: POPULATION_OVERRIDE_MODE }).notNull(),
    validFrom: bizDate('valid_from').notNull(),
    validTo: bizDate('valid_to'),
    reasonCode: text('reason_code').notNull(),
    setByPersonId: ref('set_by_person_id', 'person').notNull(),
    approvalId: ref('approval_id', 'approval'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isDate(t.validFrom),
    isDate(t.validTo),
    uniqueIndex('ux_pop_override_open').on(t.programmeId, t.subjectPersonId).where(sql`${t.validTo} IS NULL`),
    index('ix_pop_override_subject').on(t.subjectPersonId, t.validTo),
  ],
);

/** Waived people leave the denominator (RT-05). */
export const waiver = sqliteTable(
  'waiver',
  {
    id: text('id').primaryKey(),
    cycleId: ref('cycle_id', 'cycle').notNull(),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    componentKey: text('component_key').notNull().default('*'), // '*' = the whole cycle
    reasonCode: text('reason_code', { enum: WAIVER_REASON }).notNull(),
    noteCt: text('note_ct'), // restricted metadata (06 §7.1)
    source: text('source', { enum: WAIVER_SOURCE }).notNull(),
    state: text('state', { enum: WAIVER_STATE }).notNull(),
    waivedByPersonId: ref('waived_by_person_id', 'person'),
    waivedAt: instant('waived_at').notNull(),
    reopenedByPersonId: ref('reopened_by_person_id', 'person'),
    reopenedAt: instant('reopened_at'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isInstant(t.reopenedAt),
    check('waiver_waived_by', sql`${t.source} = 'system' OR ${t.waivedByPersonId} IS NOT NULL`),
    check('waiver_other_note', sql`${t.reasonCode} <> 'other' OR ${t.noteCt} IS NOT NULL`),
    uniqueIndex('ux_waiver_active')
      .on(t.cycleId, t.subjectPersonId, t.componentKey)
      .where(sql`${t.state} = 'active'`),
    index('ix_waiver_subject').on(t.subjectPersonId, t.state),
  ],
);
