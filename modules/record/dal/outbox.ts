// The employee's event email when a check-in is shared or amended (08 §5.4 B-04 statement 10, B-08): NTF-03 for the
// first version, NTF-05 for each amend. The natural key makes a retried batch write one row. Params are the template's
// whitelisted placeholders only (AZ-49 errata): the record type, the due date and a link, never a name or content;
// the sender adds the recipient's name. Until the notify module owns the outbox, the row is written here.
import { prepare, type Stmt } from '@pms/platform/db';
import { uuid } from '@pms/platform/ids';
import type { IsoDate, IsoInstant } from '@pms/platform/time';

export function sharedNotification(db: D1Database, p: { recordId: string; seq: number; subjectPersonId: string; ackDueOn: IsoDate | null; now: IsoInstant }): Stmt {
  const params = { recordType: 'checkin', dueDate: p.ackDueOn, link: `/records/${p.recordId}` };
  return prepare(
    db,
    `INSERT INTO notification (id, natural_key, template_key, kind, recipient_person_id, subject_person_id, params_json, status, attempts,
       next_attempt_at, created_at)
     VALUES (:id, :key, :template, 'event', :s, :s, :params, 'pending', 0, :now, :now)
     ON CONFLICT (natural_key) DO NOTHING`,
    {
      id: uuid(),
      key: `shared:${p.recordId}:${p.seq}:${p.subjectPersonId}`,
      template: p.seq === 1 ? 'NTF-03' : 'NTF-05',
      s: p.subjectPersonId,
      params: JSON.stringify(params),
      now: p.now,
    },
  );
}
