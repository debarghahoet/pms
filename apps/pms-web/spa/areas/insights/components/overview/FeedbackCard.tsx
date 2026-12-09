import { Card, Donut, Link, SkeletonBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { INSIGHTS } from '../../copy.ts';
import { pendingFeedback } from '../../figures.ts';
import { percentOrDash } from '../../format.ts';
import { insightsHref } from '../../search.ts';
import { Muted } from '../Muted.tsx';
import { Ghost } from './Ghost.tsx';
import styles from './overview.module.css';
import type { OverviewProps } from './props.ts';

const F = INSIGHTS.feedback;

/** Feedback: the share of what was asked that has been answered, in a ring, and under it the answers still waiting (a different fact). */
export function FeedbackCard({ overview, search }: OverviewProps): ReactNode {
  const f = overview?.feedback;
  const waiting = overview === null ? 0 : pendingFeedback(overview.items);
  const summary = f === undefined || f.asked === 0 ? F.none : F.summary(f.responded, f.asked);
  // ADOPT: Card info tooltip for the 90-day window in place of a subtitle
  return (
    <Card as="section" fixed className="motion-rise" icon="message" heading={F.title}>
      <div className={styles.ringBody}>
        <Ghost ready={f !== undefined}>
          <Donut label={F.chart} value={f?.responseRate ?? 0} valueText={percentOrDash(f?.responseRate ?? null)} caption={F.caption} summary={summary} tone="accent" />
        </Ghost>
        <div className={styles.ringLine}>
          {overview === null ? (
            <SkeletonBar width="40%" />
          ) : waiting === 0 ? (
            <Muted>{F.waiting(0)}</Muted>
          ) : (
            <Link variant="standalone" href={insightsHref(search, { figure: 'feedback_pending', person: undefined })}>
              {F.waiting(waiting)}
            </Link>
          )}
        </div>
      </div>
    </Card>
  );
}
