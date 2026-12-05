// outputs/imports (08 §3.12 with §A1.2): KPI actuals uploads and HR's people load. D10 keeps D67's
// guards for the people load, so the guard ratios, the held state and the staged diff live here.
import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { bizDate, checks, flag, instant, isDate, isInstant, ref, std, withoutRowid } from './_table.ts';
import { IMPORT_CHANGE_KIND, IMPORT_KIND, IMPORT_ROW_STATE, IMPORT_STATE } from './enums.ts';

/** D10, 07 §8.5. */
export const importBatch = sqliteTable(
  'import_batch',
  {
    id: text('id').primaryKey(),
    kind: text('kind', { enum: IMPORT_KIND }).notNull(),
    scopeKey: text('scope_key').notNull(), // the cycle id for KPI uploads; 'people' for a people load
    programmeId: ref('programme_id', 'programme'),
    cycleId: ref('cycle_id', 'cycle'),
    weekOn: bizDate('week_on'),
    uploaderPersonId: ref('uploader_person_id', 'person').notNull(),
    fileSha256: text('file_sha256').notNull(),
    fileNameHash: text('file_name_hash').notNull(), // SHA-256 of the file's name; the name itself isn't kept
    rowCount: integer('row_count').notNull(),
    unitCount: integer('unit_count').notNull(), // person-weeks, or people for a people load
    chunksExpected: integer('chunks_expected').notNull(),
    chunksReceived: integer('chunks_received').notNull().default(0),
    errorUnits: integer('error_units').notNull().default(0),
    isCorrection: flag('is_correction').notNull().default(false),
    correctionReasonCode: text('correction_reason_code'),
    state: text('state', { enum: IMPORT_STATE }).notNull(),
    committedAt: instant('committed_at'),
    sourceRetainUntil: bizDate('source_retain_until').notNull(), // + 1 year (D73)
    activeBefore: integer('active_before'), // people loads: active people when the diff is taken
    newCount: integer('new_count'),
    updateCount: integer('update_count'),
    exitCount: integer('exit_count'),
    missingCount: integer('missing_count'),
    changedBp: integer('changed_bp'), // D10, D67: records changed ÷ active, basis points (hold > 1000)
    exitsBp: integer('exits_bp'), // AZ-22 (a): exits ÷ active (hold > 500)
    linesBp: integer('lines_bp'), // AZ-22 (a): primary lines changed ÷ active (hold > 1000)
    heldReasonCode: text('held_reason_code'),
    approvalId: ref('approval_id', 'approval'), // a held load: kind 'people_load'
    applyCursorJson: text('apply_cursor_json').notNull().default('{}'), // chunks of 50 people (D67)
    ...std(),
  },
  (t) => [
    ...checks(t),
    isDate(t.weekOn),
    check('import_batch_file_sha256', sql`length(${t.fileSha256}) = 64`),
    check('import_batch_row_count', sql`${t.rowCount} BETWEEN 1 AND 20000`),
    check('import_batch_unit_count', sql`${t.unitCount} >= 1`),
    check('import_batch_chunks_expected', sql`${t.chunksExpected} BETWEEN 1 AND 100`),
    isInstant(t.committedAt),
    isDate(t.sourceRetainUntil),
    check(
      'import_batch_kpi_scope',
      sql`${t.kind} <> 'kpi_actuals' OR (${t.programmeId} IS NOT NULL AND ${t.cycleId} IS NOT NULL AND ${t.weekOn} IS NOT NULL)`,
    ),
    check('import_batch_correction_reason', sql`${t.isCorrection} = 0 OR ${t.correctionReasonCode} IS NOT NULL`),
    check('import_batch_chunks', sql`${t.chunksReceived} <= ${t.chunksExpected}`),
    check('import_batch_people_states', sql`${t.kind} = 'people' OR ${t.state} NOT IN ('held','applying')`),
    check(
      'import_batch_people_active_before',
      sql`${t.kind} <> 'people' OR ${t.state} IN ('created','staging') OR ${t.activeBefore} IS NOT NULL`,
    ),
    check('import_batch_held_reason', sql`${t.state} <> 'held' OR ${t.heldReasonCode} IS NOT NULL`),
    uniqueIndex('ux_import_duplicate') // 07 §8.5's "duplicate"
      .on(t.kind, t.scopeKey, t.fileSha256)
      .where(sql`${t.state} NOT IN ('abandoned','expired')`),
    index('ix_import_uploader').on(t.uploaderPersonId, t.createdAt),
  ],
);

/**
 * One staged unit under its natural key (07 §5.2): '<person_id>|<week_on>' for KPIs, or the employee
 * number for people. raw_ct's AAD is `import_row|raw_ct|<batch id>:<unit key>|1` (§A4.7).
 */
export const importRow = withoutRowid(
  sqliteTable(
    'import_row',
    {
      importBatchId: ref('import_batch_id', 'import_batch').notNull(),
      unitKey: text('unit_key').notNull(),
      subjectPersonId: ref('subject_person_id', 'person'),
      weekOn: bizDate('week_on'),
      chunkNo: integer('chunk_no').notNull(),
      rowNumbersJson: text('row_numbers_json').notNull(),
      rawCt: text('raw_ct').notNull(), // the rows as received (D73)
      valuesJson: text('values_json'), // validated numbers and codes
      errorsJson: text('errors_json').notNull().default('[]'),
      state: text('state', { enum: IMPORT_ROW_STATE }).notNull(),
      changeKind: text('change_kind', { enum: IMPORT_CHANGE_KIND }), // people only
      lineChanged: flag('line_changed').notNull().default(false),
      departmentChanged: flag('department_changed').notNull().default(false),
      // the row would undo a manager's change made after the export date (proposal)
      managerEditAfter: flag('manager_edit_after').notNull().default(false),
    },
    (t) => [
      ...checks(t),
      isDate(t.weekOn),
      check('import_row_chunk_no', sql`${t.chunkNo} >= 1`),
      primaryKey({ columns: [t.importBatchId, t.unitKey] }),
      index('ix_import_row_chunk').on(t.importBatchId, t.chunkNo),
    ],
  ),
);
