import type { WsInsightsOverview, WsInsightsReviewStage } from '@pms/contracts/api';
import { BarChart, Card, EmptyState } from '@pms/ui';
import type { ReactNode } from 'react';
import { StateChip } from '../../../../shared/status/StateChip.tsx';
import { INSIGHTS, type InsightsFigure } from '../../copy.ts';
import { insightsHref } from '../../search.ts';
import { Ghost } from './Ghost.tsx';
import type { OverviewProps } from './props.ts';

const R = INSIGHTS.reviews;

const STAGES: readonly { stage: WsInsightsReviewStage; figure: InsightsFigure; count: (r: WsInsightsOverview['reviews']) => number }[] = [
  { stage: 'awaiting_self', figure: 'review_awaiting_self', count: (r) => r.awaitingSelf },
  { stage: 'awaiting_manager', figure: 'review_awaiting_manager', count: (r) => r.awaitingManager },
  { stage: 'in_calibration', figure: 'review_in_calibration', count: (r) => r.inCalibration },
  { stage: 'published', figure: 'review_published', count: (r) => r.published },
  { stage: 'acknowledged', figure: 'review_acknowledged', count: (r) => r.acknowledged },
];

type CycleState = keyof typeof R.cycleStates;
const isCycleState = (state: string): state is CycleState => Object.hasOwn(R.cycleStates, state);

/** The current cycle: its name as the card's title and its state as the one chip, then the people at each stage as a bar list. */
export function ReviewsCard({ overview, search }: OverviewProps): ReactNode {
  const r = overview?.reviews;
  const cycle = r?.cycle ?? null;
  const state = cycle === null || !isCycleState(cycle.state) ? null : cycle.state;
  // ADOPT: BarList (the kit's) in place of the bar chart's rows
  return (
    <Card
      as="section"
      fixed
      className="motion-rise"
      icon="clipboard"
      heading={cycle === null ? R.title : R.cycleName(cycle.name)}
      {...(state === null ? {} : { actions: <StateChip kind="reviewCycle" state={state}>{R.cycleStates[state]}</StateChip> })}
      more={{ label: R.more, items: STAGES.map(({ stage, figure }) => ({ id: figure, label: R.stages[stage], href: insightsHref(search, { figure, person: undefined }) })) }}
    >
      {r !== undefined && cycle === null ? (
        <EmptyState size="compact" headingLevel={3} title={R.noCycle}>
          {R.noCycleBody}
        </EmptyState>
      ) : (
        <Ghost ready={r !== undefined}>
          <BarChart
            label={R.chart}
            data={STAGES.map(({ stage, count, figure }) => ({ label: R.stages[stage], value: r === undefined ? 0 : count(r), tone: figure === 'review_published' || figure === 'review_acknowledged' ? ('positive' as const) : ('accent' as const) }))}
          />
        </Ghost>
      )}
    </Card>
  );
}
