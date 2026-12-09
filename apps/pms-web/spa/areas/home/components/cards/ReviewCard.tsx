// "Your review": where the person is in the current cycle and what to do next. One topic.
import type { WsHome } from '@pms/contracts/api';
import { Card, EmptyState, Link, StatusChip, SummaryList, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import { viewOnlyProps } from '../../../../shared/viewAs/index.ts';
import { HOME_PAGE } from '../../copy.ts';
import { whenText } from '../../model.ts';
import { NavButton } from '../NavButton.tsx';
import styles from './cards.module.css';
import { Meta, SeeAll } from './parts.tsx';

const H = HOME_PAGE;

export interface ReviewCardProps {
  data: WsHome['review'];
  isAdmin: boolean;
  today: string;
  viewOnly: boolean;
}

export function ReviewCard({ data: review, isAdmin, today, viewOnly }: ReviewCardProps): ReactNode {
  return (
    <Card as="section" className="motion-rise" heading={H.review.title} actions={<SeeAll href="/reviews" label={H.review.open}>{H.seeAll}</SeeAll>}>
      {review === null ? (
        <EmptyState
          size="compact"
          title={H.review.empty.title}
          action={
            isAdmin ? (
              <NavButton href="/reviews?tab=cycles&new=1" {...viewOnlyProps(viewOnly)}>
                {H.review.empty.adminAction}
              </NavButton>
            ) : (
              <NavButton href="/reviews">{H.review.empty.action}</NavButton>
            )
          }
        >
          {isAdmin ? H.review.empty.adminBody : H.review.empty.body}
        </EmptyState>
      ) : (
        <div className={styles.cardBody}>
          <div className={styles.miniHead}>
            <Link variant="standalone" href={`/reviews/${review.reviewId}`} className={cx(styles.miniLink)}>
              {review.cycleName}
            </Link>
            <StatusChip tone={review.next === 'acknowledge' ? 'info' : 'neutral'}>{H.review.stage[review.cycleState]}</StatusChip>
          </div>
          <p>{H.review.next[review.next]}</p>
          {review.next === 'write_self' && review.selfDueOn !== null ? <Meta>{H.review.due(whenText(review.selfDueOn, today, null))}</Meta> : null}
          {review.grade === null ? null : <SummaryList items={[{ term: H.review.grade, value: review.grade }]} />}
        </div>
      )}
    </Card>
  );
}
