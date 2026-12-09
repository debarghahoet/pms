import type { WsInsightsOverview, WsInsightsReviewStage } from '@pms/contracts/api';
import { Card, Donut, ProgressBar, SkeletonBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { INSIGHTS, type InsightsFigure } from '../../copy.ts';
import { percentOrDash } from '../../format.ts';
import { Muted } from '../Muted.tsx';
import { Ghost } from './Ghost.tsx';
import { rise } from './motion.ts';
import styles from './overview.module.css';
import type { OverviewProps } from './props.ts';
import { SeePeople } from './SeePeople.tsx';

const STAGES: readonly { stage: WsInsightsReviewStage; figure: InsightsFigure; count: (r: WsInsightsOverview['reviews']) => number }[] = [
  { stage: 'awaiting_self', figure: 'review_awaiting_self', count: (r) => r.awaitingSelf },
  { stage: 'awaiting_manager', figure: 'review_awaiting_manager', count: (r) => r.awaitingManager },
  { stage: 'in_calibration', figure: 'review_in_calibration', count: (r) => r.inCalibration },
  { stage: 'published', figure: 'review_published', count: (r) => r.published },
  { stage: 'acknowledged', figure: 'review_acknowledged', count: (r) => r.acknowledged },
];

/** The current cycle: manager reviews in as a ring, and the people at each stage as bars, each a link to who they are. */
export function ReviewsCard({ overview, search }: OverviewProps): ReactNode {
  const r = overview?.reviews;
  const cycle = r?.cycle ?? null;
  const total = r?.total ?? 0;
  return (
    <Card
      heading={INSIGHTS.reviews.title}
      headingLevel={2}
      {...rise(overview !== null)}
      description={r === undefined ? <SkeletonBar width="50%" /> : cycle === null ? INSIGHTS.reviews.noCycle : INSIGHTS.reviews.cycle(cycle.name, INSIGHTS.reviews.states[cycle.state] ?? cycle.state)}
    >
      <div className={styles.cardBody}>
        <div className={styles.ring}>
          <Ghost ready={r !== undefined}>
            <Donut label={INSIGHTS.reviews.chart} value={r?.managerDonePercent ?? 0} valueText={percentOrDash(r?.managerDonePercent ?? null)} caption={INSIGHTS.reviews.caption} size="sm" tone="accent" />
          </Ghost>
        </div>
        <ul className={styles.rows}>
          {STAGES.map(({ stage, figure, count }) => {
            const n = r === undefined ? 0 : count(r);
            return (
              <li key={stage} className={styles.stage}>
                {r === undefined ? (
                  <SkeletonBar width="50%" />
                ) : n > 0 ? (
                  <SeePeople figure={figure} search={search}>
                    {INSIGHTS.reviews.stages[stage]}
                  </SeePeople>
                ) : (
                  <Muted>{INSIGHTS.reviews.stages[stage]}</Muted>
                )}
                <ProgressBar
                  label={INSIGHTS.reviews.stages[stage]}
                  hideLabel
                  size="sm"
                  value={total === 0 ? 0 : (n * 100) / total}
                  valueText={INSIGHTS.reviews.share(n, total)}
                  tone={stage === 'published' || stage === 'acknowledged' ? 'positive' : 'accent'}
                />
              </li>
            );
          })}
        </ul>
      </div>
    </Card>
  );
}
