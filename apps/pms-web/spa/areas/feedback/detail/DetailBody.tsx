// The request drawer's body: its facts as a list, then what the signed-in person's part is and, for the manager chain,
// the reviewers' progress. While it loads: the same rows with bars where the words will be, so nothing moves on arrival.
import type { WsFeedbackDetail } from '@pms/contracts/api';
import { InlineMessage, SkeletonBar, StatusChip, SummaryList } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate, istDateOf } from '../../../format.ts';
import { dueText } from '../common/dates.ts';
import { RequestStateChip, SharingChip } from '../common/StateChips.tsx';
import text from '../common/text.module.css';
import { FEEDBACK } from '../copy.ts';
import styles from './detail.module.css';
import { GivenNote } from './GivenNote.tsx';
import { MineBlock } from './MineBlock.tsx';
import { ProgressBlock, ReviewersBlock } from './ProgressBlocks.tsx';

export function DetailSkeleton(): ReactNode {
  return (
    <div className={styles.body} aria-busy="true">
      <SummaryList
        items={[
          { term: FEEDBACK.drawer.about, value: <SkeletonBar width="50%" /> },
          { term: FEEDBACK.drawer.requestedBy, value: <SkeletonBar width="45%" /> },
          { term: FEEDBACK.drawer.due, value: <SkeletonBar width="35%" /> },
          { term: FEEDBACK.drawer.status, value: <SkeletonBar width="25%" /> },
        ]}
      />
    </div>
  );
}

/** What each person who reads a request is told about who sees whose name. */
function visibilityNote(detail: WsFeedbackDetail): string | null {
  const name = detail.subject.displayName;
  const anonymous = detail.anonymity === 'anonymous';
  if (detail.kind === 'given') return null;
  if (detail.mine !== null) return anonymous ? FEEDBACK.drawer.anonymousNote(name) : FEEDBACK.drawer.namedNote(name);
  if (detail.view === 'full') return anonymous ? FEEDBACK.drawer.anonymousNoteReader : FEEDBACK.drawer.namedNoteReader;
  return null;
}

export function DetailBody({ detail }: { detail: WsFeedbackDetail }): ReactNode {
  const given = detail.kind === 'given';
  const note = visibilityNote(detail);
  return (
    <div className={styles.body} data-motion="fade">
      <div className={styles.chips}>
        <RequestStateChip state={detail.state} />
        {given ? <SharingChip shared={detail.sharedWithManager} /> : <StatusChip icon={detail.anonymity === 'anonymous' ? 'eye' : 'check'}>{FEEDBACK.status.anonymity[detail.anonymity]}</StatusChip>}
      </div>
      <SummaryList
        items={[
          { term: FEEDBACK.drawer.about, value: detail.subject.displayName },
          { term: given ? FEEDBACK.drawer.givenFrom : FEEDBACK.drawer.requestedBy, value: detail.requestedBy.displayName },
          ...(given ? [] : [{ term: FEEDBACK.drawer.due, value: dueText(detail.dueOn) }]),
          ...(detail.mine === null || given ? [] : [{ term: FEEDBACK.drawer.yourRole, value: FEEDBACK.relationship[detail.mine.relationship] }]),
          ...(detail.releasedAt === null ? [] : [{ term: FEEDBACK.table.released, value: formatDate(istDateOf(detail.releasedAt)) }]),
        ]}
      />
      {note === null ? null : <p className={text.note}>{note}</p>}
      {detail.isSubject && detail.view === 'none' && !given ? <InlineMessage variant="info">{FEEDBACK.drawer.notReleased}</InlineMessage> : null}
      {given ? <GivenNote detail={detail} /> : null}
      {detail.mine !== null && !given ? <MineBlock detail={detail} mine={detail.mine} /> : null}
      {detail.progress !== null ? (
        <>
          <ProgressBlock progress={detail.progress} />
          <ReviewersBlock detail={detail} />
        </>
      ) : null}
    </div>
  );
}
