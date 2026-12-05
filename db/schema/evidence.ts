// evidence (08 §A1.6, D26, D65, T-047): files in the private bucket and the evidence added to goals.
// Access and retention follow the parent; nothing is public.
import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { checks, flag, instant, isInstant, ref, std } from './_table.ts';
import { EVIDENCE_KIND, EVIDENCE_STATE, UPLOAD_PARENT_TYPE, UPLOAD_STATE } from './enums.ts';

/** One file in the private bucket. The bytes' AAD is `upload|bytes|<id>|1` (§A1.6, T-047's spike). */
export const upload = sqliteTable(
  'upload',
  {
    id: text('id').primaryKey(),
    objectKey: text('object_key').notNull().unique('uq_upload_object_key'), // 'ev/<id>': no names, dates or person data
    subjectPersonId: ref('subject_person_id', 'person').notNull(), // LL-03
    parentType: text('parent_type', { enum: UPLOAD_PARENT_TYPE }).notNull(),
    parentId: text('parent_id').notNull(),
    contentType: text('content_type').notNull(), // allowed types are a home (d) constant
    sizeBytes: integer('size_bytes').notNull(), // the cap is a home (d) constant
    sha256: text('sha256').notNull(),
    fileNameCt: text('file_name_ct').notNull(), // the original name, encrypted (D62)
    encrypted: flag('encrypted').notNull(), // the bytes carry D77's envelope
    keyId: ref('key_id', 'data_key', 'key_id'),
    state: text('state', { enum: UPLOAD_STATE }).notNull(),
    uploadedByPersonId: ref('uploaded_by_person_id', 'person').notNull(),
    storedAt: instant('stored_at'),
    attachedAt: instant('attached_at'),
    deletedAt: instant('deleted_at'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    check('upload_size_bytes', sql`${t.sizeBytes} >= 1`),
    check('upload_sha256', sql`length(${t.sha256}) = 64`),
    isInstant(t.storedAt),
    isInstant(t.attachedAt),
    isInstant(t.deletedAt),
    check('upload_encrypted_key', sql`${t.encrypted} = 0 OR ${t.keyId} IS NOT NULL`),
    check('upload_attached', sql`${t.state} <> 'attached' OR ${t.attachedAt} IS NOT NULL`),
    index('ix_upload_parent').on(t.parentType, t.parentId),
    index('ix_upload_state').on(t.state, t.createdAt), // housekeeping: stored but never attached
  ],
);

/** A link or a file added to a goal at any time in its quarter. */
export const evidence = sqliteTable(
  'evidence',
  {
    id: text('id').primaryKey(),
    goalId: ref('goal_id', 'goal').notNull(),
    subjectPersonId: ref('subject_person_id', 'person').notNull(),
    kind: text('kind', { enum: EVIDENCE_KIND }).notNull(),
    urlCt: text('url_ct'), // https only, checked before encryption (07 §11.4)
    uploadId: ref('upload_id', 'upload').unique('uq_evidence_upload_id'),
    labelCt: text('label_ct'),
    addedByPersonId: ref('added_by_person_id', 'person').notNull(),
    state: text('state', { enum: EVIDENCE_STATE }).notNull(),
    removedByPersonId: ref('removed_by_person_id', 'person'),
    removedAt: instant('removed_at'),
    ...std(),
  },
  (t) => [
    ...checks(t),
    isInstant(t.removedAt),
    check('evidence_link', sql`(${t.kind} = 'link') = (${t.urlCt} IS NOT NULL)`),
    check('evidence_file', sql`(${t.kind} = 'file') = (${t.uploadId} IS NOT NULL)`),
    check('evidence_removed', sql`${t.state} <> 'removed' OR ${t.removedAt} IS NOT NULL`),
    index('ix_evidence_goal').on(t.goalId, t.state),
  ],
);
