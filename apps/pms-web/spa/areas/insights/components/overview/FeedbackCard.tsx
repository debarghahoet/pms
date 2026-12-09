import { Card, Donut, SkeletonBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { INSIGHTS } from '../../copy.ts';
import { pendingFeedback } from '../../figures.ts';
import { percentOrDash } from '../../format.ts';
import { Muted } from '../Muted.tsx';
import { Ghost } from './Ghost.tsx';
import { rise } from './motion.ts';
import styles from './overview.module.css';
import type { OverviewProps } from './props.ts';
import { SeePeople } from './SeePeople.tsx';

/** Feedback: the share of what was asked that has been answered, in a ring, and the answers still waiting. */
export function FeedbackCard({ overview, search }: OverviewProps): ReactNode {
  const f = overview?.feedback;
  const waiting = overview === null ? 0 : pendingFeedback(overview.items);
  const summary = f === undefined || f.asked === 0 ? INSIGHTS.feedback.none : INSIGHTS.feedback.summary(f.responded, f.asked);
  return (
    <Card heading={INSIGHTS.feedback.title} headingLevel={2} {...rise(overview !== null)}>
      <div className={styles.cardBody}>
        <div className={styles.ring}>
          <Ghost ready={f !== undefined}>
            <Donut label={INSIGHTS.feedback.chart} value={f?.responseRate ?? 0} valueText={percentOrDash(f?.responseRate ?? null)} caption={INSIGHTS.feedback.caption} summary={summary} tone="accent" />
          </Ghost>
          <div className={styles.ringWords}>
            <p>{f === undefined ? <SkeletonBar width="80%" /> : summary}</p>
          </div>
        </div>
        <div className={styles.links}>
          {overview === null ? (
            <SkeletonBar width="40%" />
          ) : waiting === 0 ? (
            <Muted>{INSIGHTS.feedback.waiting(0)}</Muted>
          ) : (
            <SeePeople figure="feedback_pending" search={search}>
              {INSIGHTS.feedback.waiting(waiting)}
            </SeePeople>
          )}
        </div>
      </div>
    </Card>
  );
}
