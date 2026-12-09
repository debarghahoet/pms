import { Card, SkeletonBar, Sparkline } from '@pms/ui';
import type { ReactNode } from 'react';
import { INSIGHTS } from '../../copy.ts';
import { Muted } from '../Muted.tsx';
import { Ghost } from './Ghost.tsx';
import { rise } from './motion.ts';
import styles from './overview.module.css';
import type { OverviewProps } from './props.ts';
import { SeePeople } from './SeePeople.tsx';
import { SKELETON_WEEKS, sum } from './weeks.ts';

/** One-on-ones: a trend of those held each week, the change against the 30 days before, and who had none. */
export function MeetingsCard({ overview, search }: OverviewProps): ReactNode {
  const m = overview?.oneOnOnes;
  const weekly = m?.weekly ?? SKELETON_WEEKS;
  return (
    <Card heading={INSIGHTS.oneOnOnes.title} headingLevel={2} {...rise(overview !== null)}>
      <div className={styles.cardBody}>
        <div className={styles.trend}>
          <Ghost ready={m !== undefined}>
            <Sparkline values={weekly} label={INSIGHTS.oneOnOnes.trendLabel} {...(sum(weekly) === 0 ? { summary: INSIGHTS.oneOnOnes.trendNone } : {})} tone="accent" />
          </Ghost>
          <Muted as="p">{INSIGHTS.oneOnOnes.trend}</Muted>
        </div>
        <p>{m === undefined ? <SkeletonBar width="60%" /> : INSIGHTS.oneOnOnes.without(m.peopleWithNone)}</p>
        <div className={styles.links}>
          <SeePeople figure="meetings_none" search={search}>
            {INSIGHTS.attention.rows.meetings_none}
          </SeePeople>
          <SeePeople figure="meetings_held" search={search}>
            {INSIGHTS.oneOnOnes.held}
          </SeePeople>
        </div>
      </div>
    </Card>
  );
}
