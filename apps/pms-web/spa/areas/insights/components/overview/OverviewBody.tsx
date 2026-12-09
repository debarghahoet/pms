import type { ReactNode } from 'react';
import { DashRow } from '../../../_kit/dash.tsx';
import { ActivityCard } from './ActivityCard.tsx';
import { AttentionCard } from './AttentionCard.tsx';
import { FeedbackCard } from './FeedbackCard.tsx';
import { GoalsCard } from './GoalsCard.tsx';
import type { OverviewProps } from './props.ts';
import { ReviewsCard } from './ReviewsCard.tsx';
import { Tiles } from './Tiles.tsx';

/**
 * The overview, in the dashboard grid: four figures, then the week's activity beside what needs attention (the chart row), then
 * goals by status, feedback and reviews (the panel row). With `overview` null, its loading state, in the same boxes.
 */
export function OverviewBody({ overview, search }: OverviewProps): ReactNode {
  return (
    <>
      <Tiles overview={overview} search={search} />
      <DashRow height="chart" columns="2-1" tour="insights.list">
        <ActivityCard overview={overview} />
        <AttentionCard overview={overview} search={search} />
      </DashRow>
      <DashRow height="chart" columns="1-1-1">
        <GoalsCard overview={overview} search={search} />
        <FeedbackCard overview={overview} search={search} />
        <ReviewsCard overview={overview} search={search} />
      </DashRow>
    </>
  );
}
