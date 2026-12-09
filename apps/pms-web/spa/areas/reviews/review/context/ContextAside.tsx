// The period's figures beside the review: goals, targets, 360 feedback and earlier grades, a card each. Nothing here writes.
import type { WsReviewDetail } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { FeedbackCard } from './FeedbackCard.tsx';
import { GoalsCard } from './GoalsCard.tsx';
import { HistoryCard } from './HistoryCard.tsx';
import { TargetsCard } from './TargetsCard.tsx';

export function ContextAside({ detail, today }: { detail: WsReviewDetail; today: string }): ReactNode {
  const { goals, targets, feedback } = detail.context;
  return (
    <>
      <GoalsCard goals={goals} />
      <TargetsCard targets={targets} />
      <FeedbackCard feedback={feedback} />
      <HistoryCard history={detail.history} today={today} />
    </>
  );
}
