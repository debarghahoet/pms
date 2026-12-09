// 12 CMP-49 `others`: everyone but the subject sees the acknowledgement's status and date, and the subject's note.
import type { RecordFull } from '@pms/contracts/api';
import { PlainText } from '@pms/ui';
import { type ReactNode, useId } from 'react';
import { formatDate, istDateOf } from '../../../format.ts';
import checkins from '../checkins.module.css';
import { ACKNOWLEDGE } from '../copy.ts';
import styles from './record.module.css';

export function AckStatus({ record }: { record: RecordFull }): ReactNode {
  const headingId = useId();
  const on = record.ack.acknowledgedAt ? formatDate(istDateOf(record.ack.acknowledgedAt)) : null;
  return (
    <section className={styles.answer} aria-labelledby={headingId}>
      <h2 id={headingId} className={checkins.sectionTitle}>
        {ACKNOWLEDGE.heading}
      </h2>
      <p>{on ? ACKNOWLEDGE.doneOther(on) : ACKNOWLEDGE.awaitingOther(record.subject.displayName)}</p>
      {record.ackNote ? (
        <>
          <h3 className={checkins.sectionTitle}>{ACKNOWLEDGE.noteHeading(record.subject.displayName)}</h3>
          <PlainText text={record.ackNote} />
        </>
      ) : null}
    </section>
  );
}
