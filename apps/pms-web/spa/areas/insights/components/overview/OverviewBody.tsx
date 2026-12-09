import type { ReactNode } from 'react';
import { CardGrid } from '../../../../shared/layout.tsx';
import { Stack } from '../Stack.tsx';
import { Attention } from './Attention.tsx';
import { FeedbackCard } from './FeedbackCard.tsx';
import { GoalsCard } from './GoalsCard.tsx';
import { MeetingsCard } from './MeetingsCard.tsx';
import type { OverviewProps } from './props.ts';
import { ReviewsCard } from './ReviewsCard.tsx';
import { Tiles } from './Tiles.tsx';

/** The whole overview: needs attention first, four figures, then the cards. With `overview` null, its loading state. */
export function OverviewBody({ overview, search }: OverviewProps): ReactNode {
  return (
    <Stack>
      <Attention overview={overview} search={search} />
      <Tiles overview={overview} search={search} />
      <CardGrid columns={2}>
        <GoalsCard overview={overview} search={search} />
        <MeetingsCard overview={overview} search={search} />
        <FeedbackCard overview={overview} search={search} />
        <ReviewsCard overview={overview} search={search} />
      </CardGrid>
    </Stack>
  );
}
