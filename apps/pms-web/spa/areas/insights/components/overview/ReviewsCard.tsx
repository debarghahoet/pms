import type { WsInsightsOverview, WsInsightsReviewStage } from '@pms/contracts/api';
import { BarList, Card, EmptyCard } from '@pms/ui';
import type { ReactNode } from 'react';
import { StateChip } from '../../../../shared/status/StateChip.tsx';
import { INSIGHTS, type InsightsFigure } from '../../copy.ts';
import { count as format } from '../../format.ts';
import { insightsHref } from '../../search.ts';
import { Ghost } from './Ghost.tsx';
import styles from './overview.module.css';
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

/** The current cycle: its name as the card's title, then in the body its state as the one chip and the people at each stage as a bar list. */
export function ReviewsCard({ overview, search }: OverviewProps): ReactNode {
  const r = overview?.reviews;
  const cycle = r?.cycle ?? null;
  const state = cycle === null || !isCycleState(cycle.state) ? null : cycle.state;
  if (r !== undefined && cycle === null) return <EmptyCard heading={R.title} info={R.info} icon="clipboard" message={R.noCycle} />;
  return (
    <Card
      as="section"
      fixed
      className="motion-rise"
      icon="clipboard"
      heading={cycle === null ? R.title : R.cycleName(cycle.name)}
      info={R.info}
      more={{ label: R.more, items: STAGES.map(({ stage, figure }) => ({ id: figure, label: R.stages[stage], href: insightsHref(search, { figure, person: undefined }) })) }}
    >
      <Ghost ready={r !== undefined}>
        {/* the cycle's state is a fact about the body, not a header slot: its line keeps its height while the figures load */}
        <div className={styles.cycleBody}>
          <div className={styles.cycleState}>{state === null ? null : <StateChip kind="reviewCycle" state={state}>{R.cycleStates[state]}</StateChip>}</div>
          <BarList aria-label={R.chart} format={format} rows={STAGES.map(({ stage, count }) => ({ id: stage, label: R.stageShort[stage], value: r === undefined ? 0 : count(r) }))} />
        </div>
      </Ghost>
    </Card>
  );
}
