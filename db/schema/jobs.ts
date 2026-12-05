// outputs (08 §3.12): job runs under their natural key (job, slot) and the schedule (07 §7.7).
import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core';
import { checks, flag, instant, isInstant, withoutRowid } from './_table.ts';
import { JOB_RUN_STATE } from './enums.ts';

export const jobRun = sqliteTable(
  'job_run',
  {
    id: text('id').primaryKey(),
    job: text('job').notNull(), // 'JOB-06', …
    slot: text('slot').notNull(), // '2026-12-05T02:00+05:30' or 'adhoc:<uuid>'
    state: text('state', { enum: JOB_RUN_STATE }).notNull(),
    priority: integer('priority').notNull().default(5),
    cursorJson: text('cursor_json').notNull().default('{}'),
    attempts: integer('attempts').notNull().default(0),
    leaseUntil: instant('lease_until'),
    notBefore: instant('not_before').notNull(),
    startedAt: instant('started_at'),
    finishedAt: instant('finished_at'),
    lastErrorCode: text('last_error_code'),
    metricsJson: text('metrics_json').notNull().default('{}'),
  },
  (t) => [
    ...checks(t),
    check('job_run_priority', sql`${t.priority} BETWEEN 1 AND 9`),
    isInstant(t.startedAt),
    isInstant(t.finishedAt),
    unique('uq_job_run_job_slot').on(t.job, t.slot),
    index('ix_job_run_ready').on(t.state, t.priority, t.notBefore),
  ],
);

/** One row per scheduled job. */
export const jobSchedule = withoutRowid(
  sqliteTable(
    'job_schedule',
    {
      job: text('job').primaryKey(),
      rule: text('rule').notNull(), // 'every:1m', 'hourly:05', 'daily:02:00', 'weekdays:09:15' (IST)
      nextDueAt: instant('next_due_at').notNull(),
      enabled: flag('enabled').notNull().default(true),
      bulk: flag('bulk').notNull().default(false), // skipped while quota_status.bulk_paused (LL-24)
      lastSlot: text('last_slot'),
      version: integer('version').notNull().default(1),
    },
    (t) => [...checks(t)],
  ),
);
