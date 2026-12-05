// outputs/exports (08 §3.12): D59's exports and their immutable row snapshots (BR-70).
import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core';
import { checks, flag, instant, ref, withoutRowid } from './_table.ts';
import { EXPORT_SERIES, EXPORT_STATE } from './enums.ts';

/** D59: the id is the export_id on every row. */
export const exportBatch = sqliteTable(
  'export_batch',
  {
    id: text('id').primaryKey(),
    series: text('series', { enum: EXPORT_SERIES }).notNull(),
    seq: integer('seq').notNull(), // the unique-key guard (07 §7.10)
    programmeId: ref('programme_id', 'programme'),
    exporterPersonId: ref('exporter_person_id', 'person').notNull(),
    purposeCode: text('purpose_code').notNull(),
    paramsJson: text('params_json').notNull(),
    rowCount: integer('row_count').notNull(),
    csvSha256: text('csv_sha256').notNull(),
    state: text('state', { enum: EXPORT_STATE }).notNull(),
    createdAt: instant('created_at').notNull(),
  },
  (t) => [
    ...checks(t),
    check('export_batch_seq', sql`${t.seq} >= 1`),
    unique('uq_export_batch_series_seq').on(t.series, t.seq),
    index('ix_export_exporter').on(t.exporterPersonId, t.createdAt), // 20 a day (AZ-47)
  ],
);

/** The row snapshot (D59, BR-70); immutable. */
export const exportRow = withoutRowid(
  sqliteTable(
    'export_row',
    {
      exportBatchId: ref('export_batch_id', 'export_batch').notNull(),
      rowNo: integer('row_no').notNull(),
      subjectPersonId: ref('subject_person_id', 'person').notNull(),
      sourceJson: text('source_json').notNull(), // record or outcome ids and versions
      valuesJson: text('values_json').notNull(),
      rowSha256: text('row_sha256').notNull(),
      amendedSinceLast: flag('amended_since_last').notNull().default(false),
    },
    (t) => [
      ...checks(t),
      check('export_row_row_no', sql`${t.rowNo} >= 1`),
      primaryKey({ columns: [t.exportBatchId, t.rowNo] }),
      index('ix_export_row_subject').on(t.subjectPersonId, t.exportBatchId),
    ],
  ),
);
