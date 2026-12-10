// The period's figures beside the review: goals, targets, 360 feedback and earlier grades, four rows of one card ("This period"),
// each with its figure or a muted "None yet". The card is a row high and scrolls inside, so a long list of goals never grows the page.
// Nothing here writes.
import type { WsReviewDetail } from '@pms/contracts/api';
import { Card } from '@pms/ui';
import type { ReactNode } from 'react';
import { DashRow } from '../../../_kit/dash.tsx';
import { Stack } from '../../components/layout.tsx';
import { REVIEWS } from '../../copy.ts';
import { FeedbackCard } from './FeedbackCard.tsx';
import { GoalsCard } from './GoalsCard.tsx';
import { HistoryCard } from './HistoryCard.tsx';
import { TargetsCard } from './TargetsCard.tsx';

export function ContextAside({ detail, today }: { detail: WsReviewDetail; today: string }): ReactNode {
  const { goals, targets, feedback } = detail.context;
  return (
    <DashRow height="chart" columns="1">
      <Card fixed headingLevel={2} heading={REVIEWS.review.context.heading}>
        <Stack gap="section">
          <GoalsCard goals={goals} />
          <TargetsCard targets={targets} />
          <FeedbackCard feedback={feedback} />
          <HistoryCard history={detail.history} today={today} />
        </Stack>
      </Card>
    </DashRow>
  );
}
