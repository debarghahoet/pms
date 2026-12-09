// The version list (12 CMP-50): newest first, each with its event, time, actor and reason, and a link to read it (UX-05).
import type { RecordFull } from '@pms/contracts/api';
import { Link, Timeline, type TimelineEntry } from '@pms/ui';
import { type ReactNode, useId } from 'react';
import { formatDateTime } from '../../../format.ts';
import { AMEND_REASON_WORDS, VERSIONS } from '../copy.ts';
import { byLine } from './byLine.ts';
import styles from './record.module.css';
import checkins from '../checkins.module.css';

export function Versions({ record, shownSeq, me }: { record: RecordFull; shownSeq: number; me: string }): ReactNode {
  const headingId = useId();
  const entries: TimelineEntry[] = [...record.versions].reverse().map((entry) => ({
    id: String(entry.seq),
    title: `${VERSIONS.entry(entry.seq, entry.amendReasonCode !== null, formatDateTime(entry.submittedAt), byLine(entry.submittedBy, entry.onBehalfOf, me))}${
      entry.seq === record.currentSeq ? ` ${VERSIONS.current}` : ''
    }`,
    meta: entry.amendReasonCode ? VERSIONS.reason(AMEND_REASON_WORDS[entry.amendReasonCode]) : undefined,
    body:
      entry.seq === shownSeq ? undefined : (
        <Link variant="standalone" href={entry.seq === record.currentSeq ? `/check-ins/${record.id}` : `/check-ins/${record.id}?v=${entry.seq}`}>
          {VERSIONS.read(entry.seq)}
        </Link>
      ),
  }));
  return (
    <section className={styles.answer} aria-labelledby={headingId}>
      <h2 id={headingId} className={checkins.sectionTitle}>
        {VERSIONS.heading}
      </h2>
      <Timeline label={VERSIONS.heading} entries={entries} />
    </section>
  );
}
