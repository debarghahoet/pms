// One of the person's reviews as a card that is one link to it: the cycle, what stage it is at, what the person has to do
// and when it is due.
import type { WsReviewMineItem } from '@pms/contracts/api';
import { Card } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate, formatDateTime } from '../../../format.ts';
import { GradeChip, StageChip } from '../components/chips.tsx';
import { DueText } from '../components/DueText.tsx';
import { ChipRow, Muted, Note } from '../components/layout.tsx';
import { REVIEWS } from '../copy.ts';
import { needsYou, reviewHref } from '../model.ts';
import styles from './mine.module.css';
import { StateChip } from '../../../shared/status/StateChip.tsx';

/** What the card says in a sentence about the review's next step. */
function nextNote(item: WsReviewMineItem, today: string): string {
  if (item.next === 'write_self') return REVIEWS.mine.nextNote.write_self(item.selfDueOn === null ? REVIEWS.noDue.toLowerCase() : formatDate(item.selfDueOn, { dense: true, today }));
  if (item.next === 'wait') return REVIEWS.mine.nextNote.wait[item.cycle.state];
  return REVIEWS.mine.nextNote[item.next];
}

export function ReviewCard({ item, today }: { item: WsReviewMineItem; today: string }): ReactNode {
  return (
    <Card
      variant="interactive"
      headingLevel={3}
      heading={item.cycle.name}
      href={reviewHref(item.id)}
      className="motion-press"
    >
      <div className={styles.cardBody}>
        <Muted as="p">{REVIEWS.period(formatDate(item.cycle.periodFrom, { dense: true, today }), formatDate(item.cycle.periodTo, { dense: true, today }))}</Muted>
        <ChipRow>
          <StageChip state={item.cycle.state} />
          {needsYou(item) ? <StateChip kind="reviewNext" state={item.next}>{REVIEWS.mine.next[item.next]}</StateChip> : null}
          {item.finalGrade === null ? null : <GradeChip label={item.finalGrade.label} tier={item.finalGrade.tier} />}
        </ChipRow>
        <Note>{nextNote(item, today)}</Note>
        {item.next === 'write_self' ? <DueText due={item.selfDueOn} today={today} /> : null}
        {item.selfSubmittedAt !== null && item.next !== 'write_self' ? <Muted as="p">{REVIEWS.mine.selfSubmitted(formatDateTime(item.selfSubmittedAt))}</Muted> : null}
      </div>
    </Card>
  );
}
