import { Card, Donut, SkeletonBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { INSIGHTS } from '../../copy.ts';
import { percentOrDash } from '../../format.ts';
import { Muted } from '../Muted.tsx';
import { Ghost } from './Ghost.tsx';
import styles from './overview.module.css';
import type { OverviewProps } from './props.ts';

const F = INSIGHTS.feedback;

/** Feedback: the share of what was asked that has been answered, in a ring, and under it how many answers were asked for (the answers still waiting are a row of Needs attention). */
export function FeedbackCard({ overview }: OverviewProps): ReactNode {
  const f = overview?.feedback;
  const summary = f === undefined || f.asked === 0 ? F.none : F.summary(f.responded, f.asked);
  return (
    <Card as="section" fixed className="motion-rise" icon="message" heading={F.title} info={F.info}>
      <div className={styles.ringBody}>
        <Ghost ready={f !== undefined}>
          <Donut label={F.chart} value={f?.responseRate ?? 0} valueText={f !== undefined && f.asked > 0 && f.responded === 0 ? INSIGHTS.figures.outOf(0, f.asked) : percentOrDash(f?.responseRate ?? null)} caption={F.caption} summary={summary} tone="accent" />
        </Ghost>
        <div className={styles.ringLine}>
          {overview === null ? <SkeletonBar width="40%" /> : <Muted>{F.asked(f?.asked ?? 0)}</Muted>}
        </div>
      </div>
    </Card>
  );
}
