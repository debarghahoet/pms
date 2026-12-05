// platform (08 §3.3): the batch guard, data keys, quota, maintenance mode and pauses. No domain knowledge.
import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { bizDate, checks, fk, flag, instant, isDate, std, withoutRowid } from './_table.ts';
import { DATA_KEY_STATE, PAUSE_WINDOW_KIND } from './enums.ts';

/**
 * Never holds a row. A guard inserts a non-null code only when its precondition is false; the CHECK
 * named `guard_failed` fails and the whole batch aborts (LL-01, U3). platform/db matches that name.
 */
export const batchGuard = sqliteTable('batch_guard', { code: text('code') }, (t) => [
  check('guard_failed', sql`${t.code} IS NULL`),
]);

/** §12: one data key per performance year (§A1.9: the year start comes from Company settings, CFG-001). */
export const dataKey = sqliteTable(
  'data_key',
  {
    keyId: text('key_id').primaryKey(), // dk2026 = the performance year starting in 2026
    fyStart: bizDate('fy_start').notNull(),
    wrappedDek: text('wrapped_dek').notNull(), // AES-KW(KEK, DEK), base64url
    kekId: text('kek_id').notNull(), // the CONTENT_KEK_V<n> that wrapped it
    state: text('state', { enum: DATA_KEY_STATE }).notNull(),
    ...std(),
  },
  (t) => [
    ...checks(t),
    check('data_key_key_id', sql`${t.keyId} GLOB 'dk[0-9][0-9][0-9][0-9]*'`),
    isDate(t.fyStart),
    uniqueIndex('ux_data_key_active').on(t.state).where(sql`${t.state} = 'active'`),
  ],
);

/** One row per UTC day: D1's quotas reset at 00:00 UTC (07 §13.4). */
export const quotaStatus = withoutRowid(
  sqliteTable(
    'quota_status',
    {
      dayUtc: text('day_utc').primaryKey(),
      requests: integer('requests').notNull().default(0),
      rowsRead: integer('rows_read').notNull().default(0),
      rowsWritten: integer('rows_written').notNull().default(0),
      dbBytes: integer('db_bytes').notNull().default(0),
      bulkPaused: flag('bulk_paused').notNull().default(false), // LL-24's flag, read by the dispatcher
      exhaustedAt: instant('exhausted_at'), // the first QUOTA_EXHAUSTED today; opens a pause_window
      measuredAt: instant('measured_at').notNull(),
      version: integer('version').notNull().default(1),
    },
    (t) => [...checks(t), isDate(t.dayUtc)],
  ),
);

/** One row: deploy windows and the SCR-22 notice (07 §5.3). */
export const maintenanceMode = sqliteTable(
  'maintenance_mode',
  {
    id: integer('id').primaryKey(),
    writesFrozen: flag('writes_frozen').notNull().default(false),
    noticeFrom: instant('notice_from'), // the banner's window
    noticeTo: instant('notice_to'),
    noticeCode: text('notice_code'), // a template key, never free text
    setByPersonId: text('set_by_person_id').references(fk('person')),
    ...std(),
  },
  (t) => [...checks(t), check('maintenance_mode_one_row', sql`${t.id} = 1`)],
);

/** D78: when work could not be done (07 §12.5 errata). */
export const pauseWindow = sqliteTable(
  'pause_window',
  {
    id: text('id').primaryKey(),
    kind: text('kind', { enum: PAUSE_WINDOW_KIND }).notNull(),
    fromAt: instant('from_at').notNull(),
    toAt: instant('to_at'), // NULL while the pause lasts
    resolvedAt: instant('resolved_at'), // set when an HR admin has extended the affected windows
    resolvedByPersonId: text('resolved_by_person_id').references(fk('person')),
    ...std(),
  },
  (t) => [
    ...checks(t),
    check('pause_window_order', sql`${t.toAt} IS NULL OR ${t.toAt} > ${t.fromAt}`),
    index('ix_pause_window_open').on(t.resolvedAt, t.fromAt),
  ],
);
