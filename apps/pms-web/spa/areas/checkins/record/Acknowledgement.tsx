// CMP-49 AcknowledgePanel: the subject acknowledges ("seen, not agreed", BR-34), with an optional note (D83); everyone
// else sees its status. On success the panel keeps its box (LS-6: the form and the confirmation share one cell, see
// ./record.module.css), focus moves to the confirmation and it's announced.
import type { RecordFull } from '@pms/contracts/api';
import { PlainText, announce } from '@pms/ui';
import { useQueryClient } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { ApiError } from '../../../apiClient.ts';
import { formatDate, istDateOf } from '../../../format.ts';
import checkins from '../checkins.module.css';
import { RefusalDialog } from '../components/RefusalDialog.tsx';
import { ACKNOWLEDGE } from '../copy.ts';
import { CHECKIN_KEYS, acknowledgeRecord } from '../queries.ts';
import { type Refusal, refusalOf } from '../refusal.ts';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { AckForm } from './AckForm.tsx';
import { AckStatus } from './AckStatus.tsx';
import styles from './record.module.css';

const recordApi = getRouteApi('/signed-in/check-ins/$recordId');

export function Acknowledgement({ record, me }: { record: RecordFull; me: string }): ReactNode {
  if (record.ack.state === 'none') return null;
  if (record.subject.id !== me) return <AckStatus record={record} />;
  return <AckPanel record={record} />;
}

function AckPanel({ record }: { record: RecordFull }): ReactNode {
  const { api } = recordApi.useRouteContext();
  const queryClient = useQueryClient();
  const viewOnly = useViewOnly();
  const headingId = useId();
  const confirmation = useRef<HTMLParagraphElement>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const acknowledgedOn = record.ack.acknowledgedAt ? formatDate(istDateOf(record.ack.acknowledgedAt)) : null;
  const acknowledged = record.ack.state === 'acknowledged' && acknowledgedOn !== null;

  useEffect(() => {
    if (!done || !acknowledgedOn) return;
    confirmation.current?.focus();
    announce(confirmation.current?.textContent ?? '');
  }, [done, acknowledgedOn]);

  const acknowledge = async (note: string) => {
    if (pending || viewOnly) return;
    setPending(true);
    try {
      const data = await acknowledgeRecord(api, record.id, note === '' ? {} : { note });
      setDone(true);
      queryClient.setQueryData(CHECKIN_KEYS.record(record.id), data);
    } catch (error) {
      setPending(false);
      if (error instanceof ApiError && error.kind === 'rejected') setRefusal(refusalOf(error));
    }
  };

  return (
    <section className={styles.panel} aria-labelledby={headingId}>
      <h2 id={headingId} className={checkins.sectionTitle}>
        {ACKNOWLEDGE.heading}
      </h2>
      <div className={styles.stack}>
        {acknowledged && !done ? null : (
          <AckForm record={record} pending={pending} viewOnly={viewOnly} settled={done} onSubmit={(note) => void acknowledge(note)} />
        )}
        {acknowledged ? (
          <div className={styles.confirmation}>
            <p ref={confirmation} tabIndex={-1} className={styles.confirmationText}>
              {ACKNOWLEDGE.done(acknowledgedOn, record.ackNote !== null)}
            </p>
            {record.ackNote ? (
              <>
                <h3 className={checkins.sectionTitle}>{ACKNOWLEDGE.yourNote}</h3>
                <PlainText text={record.ackNote} />
              </>
            ) : null}
          </div>
        ) : null}
      </div>
      <RefusalDialog refusal={refusal} onClose={() => setRefusal(null)} />
    </section>
  );
}
