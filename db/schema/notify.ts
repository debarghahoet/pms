// outputs/notify (08 §3.12): the outbox (07 §7.8). Hot (LL-08): CHECKs only where 08 writes them.
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { checks, instant, ref } from './_table.ts';
import { NOTIFICATION_KIND, NOTIFICATION_STATUS } from './enums.ts';

export const notification = sqliteTable(
  'notification',
  {
    id: text('id').primaryKey(),
    naturalKey: text('natural_key').notNull(), // 'release:<outcomeId>:<recipientId>', 'digest:<recipientId>:<date>'
    templateKey: text('template_key').notNull(), // 'NTF-04', … (zod-checked; no CHECK on a hot table)
    kind: text('kind', { enum: NOTIFICATION_KIND }).notNull(), // NFR-04 errata
    recipientPersonId: ref('recipient_person_id', 'person').notNull(),
    subjectPersonId: ref('subject_person_id', 'person'), // never rendered (D63); kept for erasure and audit
    paramsJson: text('params_json').notNull(), // typed placeholders only (AZ-49 errata)
    status: text('status', { enum: NOTIFICATION_STATUS }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: instant('next_attempt_at').notNull(),
    leaseUntil: instant('lease_until'),
    createdAt: instant('created_at').notNull(),
    sentAt: instant('sent_at'),
    lastErrorCode: text('last_error_code'),
  },
  (t) => [
    ...checks(t),
    uniqueIndex('ux_notification_key').on(t.naturalKey),
    index('ix_notification_due').on(t.status, t.nextAttemptAt),
  ],
);
