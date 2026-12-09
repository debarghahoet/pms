// 12 CMP-49 `others`: everyone but the subject sees the acknowledgement's status and date, and the subject's note.
import type { RecordFull } from '@pms/contracts/api';
import { Card, PlainText } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate, istDateOf } from '../../../format.ts';
import checkins from '../checkins.module.css';
import { ACKNOWLEDGE } from '../copy.ts';
import styles from './record.module.css';

export function AckStatus({ record }: { record: RecordFull }): ReactNode {
  const on = record.ack.acknowledgedAt ? formatDate(istDateOf(record.ack.acknowledgedAt)) : null;
  return (
    <Card as="section" fixed padding="sm" className="motion-rise" icon="check-circle" heading={ACKNOWLEDGE.heading}>
      <div className={styles.stack}>
        <div className={styles.confirmation}>
          <p>{on ? ACKNOWLEDGE.doneOther(on) : ACKNOWLEDGE.awaitingOther(record.subject.displayName)}</p>
          {record.ackNote ? (
            <>
              <h3 className={checkins.questionTitle}>{ACKNOWLEDGE.noteHeading(record.subject.displayName)}</h3>
              <PlainText text={record.ackNote} />
            </>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
