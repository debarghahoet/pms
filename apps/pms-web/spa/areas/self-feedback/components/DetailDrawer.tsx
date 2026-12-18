// One submission of mine: the answers, my rating and my manager's reply. Read from the page's data, so it opens with nothing to wait for.
import { PILOT_SELF_FEEDBACK_QUESTIONS, type PilotSelfFeedback, pilotLevelLabel } from '@pms/contracts/api';
import { Drawer, PlainText, SummaryList } from '@pms/ui';
import type { ReactNode } from 'react';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { SELF_FEEDBACK as COPY } from '../copy.ts';
import styles from './self-feedback.module.css';

/** A submission's facts as rows: asked by and their note, the answers, the rating, and the reply. */
export function submissionRows(item: PilotSelfFeedback, whose: 'mine' | 'theirs'): { term: string; value: ReactNode }[] {
  const answers = item.answers;
  return [
    // on a report's page the manager knows who asked and what they wrote: the facts start at the answers
    ...(whose === 'theirs'
      ? []
      : [
          { term: COPY.detail.askedBy, value: item.requestedBy?.displayName ?? COPY.detail.unasked },
          ...(item.requestNote === null ? [] : [{ term: COPY.detail.note, value: item.requestNote }]),
        ]),
    ...PILOT_SELF_FEEDBACK_QUESTIONS.map((q) => ({ term: q.text, value: answers === null ? '' : <PlainText text={answers[q.id]} /> })),
    { term: whose === 'mine' ? COPY.detail.rating : COPY.detail.ratingTheirs, value: item.level === null ? '' : pilotLevelLabel(item.level) },
  ];
}

export function DetailDrawer({ items }: { items: readonly PilotSelfFeedback[] }): ReactNode {
  const overlay = useSearchOverlay('feedback');
  const shown = items.find((item) => item.id === overlay.value);
  return (
    <Drawer title={shown?.submittedAt ? COPY.detail.title(shown.submittedAt) : COPY.title} isOpen={overlay.value !== undefined} onOpenChange={overlay.onOpenChange}>
      {shown === undefined ? (
        <p>{COPY.detail.missing}</p>
      ) : (
        <div className={styles.facts}>
          <SummaryList items={submissionRows(shown, 'mine')} />
          <SummaryList items={[{ term: shown.reply === null ? COPY.list.reply : COPY.detail.replyFrom(shown.reply.by.displayName, shown.reply.at), value: shown.reply === null ? COPY.detail.noReply : <PlainText text={shown.reply.comment} /> }]} />
        </div>
      )}
    </Drawer>
  );
}
