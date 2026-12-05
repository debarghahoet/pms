// outputs/reports (08 §3.13 with §A1.9): summary tables, rebuilt per key by delete-then-insert in one
// batch (LL-21). The refresh triggers are in 08 §11.1. Keys only, so no foreign keys beyond 08's.
import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { bizDate, checks, flag, instant, ref, withoutRowid } from './_table.ts';

/** #4: documented conversations per person and quarter. §A1.9: each programme's frequency (D4, CFG-044). */
export const sumConversationPerson = withoutRowid(
  sqliteTable(
    'sum_conversation_person',
    {
      periodKey: text('period_key').notNull(), // 'FY2026-Q4'
      subjectPersonId: ref('subject_person_id', 'person').notNull(),
      conversations: integer('conversations').notNull(),
      lastConversationOn: bizDate('last_conversation_on'),
      required: integer('required').notNull(), // the conversations the person's programme expects in the quarter
      frequencyMet: flag('frequency_met').notNull(),
      refreshedAt: instant('refreshed_at').notNull(),
    },
    (t) => [
      ...checks(t),
      primaryKey({ columns: [t.periodKey, t.subjectPersonId] }),
      index('ix_scp_subject').on(t.subjectPersonId, t.periodKey),
    ],
  ),
);

/** #5: one row per accountable manager and period, at close. */
export const sumCompletionManager = withoutRowid(
  sqliteTable(
    'sum_completion_manager',
    {
      programmeId: text('programme_id').notNull(),
      periodKey: text('period_key').notNull(),
      accountablePersonId: ref('accountable_person_id', 'person').notNull(),
      departmentId: text('department_id'),
      eligible: integer('eligible').notNull(),
      due: integer('due').notNull(),
      onTime: integer('on_time').notNull(),
      completed: integer('completed').notNull(),
      missed: integer('missed').notNull(),
      waived: integer('waived').notNull(),
      medianDaysLateX10: integer('median_days_late_x10'), // the median is taken in the Worker (07 §5.7)
      actionsRaised: integer('actions_raised').notNull(),
      actionsClosed: integer('actions_closed').notNull(),
      ackMedianDaysX10: integer('ack_median_days_x10'),
      delegated: integer('delegated').notNull(),
      refreshedAt: instant('refreshed_at').notNull(),
    },
    (t) => [
      primaryKey({ columns: [t.programmeId, t.periodKey, t.accountablePersonId] }),
      index('ix_scm_department').on(t.periodKey, t.departmentId),
    ],
  ),
);

/** #9: per day, event type and viewer. */
export const sumAccessDay = withoutRowid(
  sqliteTable(
    'sum_access_day',
    {
      dayIst: bizDate('day_ist').notNull(),
      action: text('action').notNull(),
      viewerRef: text('viewer_ref').notNull(),
      basis: text('basis').notNull(),
      events: integer('events').notNull(),
      subjects: integer('subjects').notNull(),
    },
    (t) => [primaryKey({ columns: [t.dayIst, t.action, t.viewerRef, t.basis] })],
  ),
);

/** #12: released ratings by cycle, department, programme and point. */
export const sumDistribution = withoutRowid(
  sqliteTable(
    'sum_distribution',
    {
      cycleId: text('cycle_id').notNull(),
      departmentId: text('department_id').notNull(),
      programmeId: text('programme_id').notNull(),
      scalePoint: integer('scale_point').notNull(),
      count: integer('count').notNull(),
      refreshedAt: instant('refreshed_at').notNull(),
    },
    (t) => [
      check('sum_distribution_scale_point', sql`${t.scalePoint} BETWEEN 1 AND 5`),
      primaryKey({ columns: [t.cycleId, t.departmentId, t.programmeId, t.scalePoint] }),
    ],
  ),
);

/** #14: one row per pod-week when the week is finalised. */
export const sumPodWeek = withoutRowid(
  sqliteTable(
    'sum_pod_week',
    {
      podId: text('pod_id').notNull(),
      weekOn: bizDate('week_on').notNull(),
      members: integer('members').notNull(),
      finalised: integer('finalised').notNull(),
      spendMilli: integer('spend_milli').notNull(),
      revenueMilli: integer('revenue_milli').notNull(), // pod ROAS = Σ revenue ÷ Σ spend (RPT-10)
      adsProduced: integer('ads_produced').notNull(),
      winnerAds: integer('winner_ads').notNull(),
      eligibleMembers: integer('eligible_members').notNull(), // spend ≥ the threshold (M3), if configured
      scoreSumNum: integer('score_sum_num').notNull(), // Σ numerators at a common denominator
      scoreDen: integer('score_den').notNull(),
      refreshedAt: instant('refreshed_at').notNull(),
    },
    (t) => [
      check('sum_pod_week_score_den', sql`${t.scoreDen} > 0`),
      primaryKey({ columns: [t.podId, t.weekOn] }),
    ],
  ),
);

/** #15: per department cell counts at session close; kept after D46's deletion. */
export const sumTalentCell = withoutRowid(
  sqliteTable(
    'sum_talent_cell',
    {
      cycleId: text('cycle_id').notNull(),
      departmentId: text('department_id').notNull(),
      cell: integer('cell').notNull(),
      count: integer('count').notNull(),
      refreshedAt: instant('refreshed_at').notNull(),
    },
    (t) => [
      check('sum_talent_cell_cell', sql`${t.cell} BETWEEN 1 AND 9`),
      primaryKey({ columns: [t.cycleId, t.departmentId, t.cell] }),
    ],
  ),
);
