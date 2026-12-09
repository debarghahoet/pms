import { BarChart, Card, Sparkline } from '@pms/ui';
import type { ReactNode } from 'react';
import { INSIGHTS } from '../../copy.ts';
import { Muted } from '../Muted.tsx';
import { Ghost } from './Ghost.tsx';
import { rise } from './motion.ts';
import styles from './overview.module.css';
import type { OverviewProps } from './props.ts';
import { SeePeople } from './SeePeople.tsx';
import { SKELETON_WEEKS, sum } from './weeks.ts';

/** Goals by status as one stacked bar with its legend, a trend of updates, and a link for each status. */
export function GoalsCard({ overview, search }: OverviewProps): ReactNode {
  const g = overview?.goals;
  const weekly = g?.weekly ?? SKELETON_WEEKS;
  return (
    <Card heading={INSIGHTS.goals.title} headingLevel={2} {...rise(overview !== null)}>
      <div className={styles.cardBody}>
        <Ghost ready={g !== undefined}>
          <BarChart
            label={INSIGHTS.goals.chart}
            variant="stacked"
            emptyText={INSIGHTS.goals.empty}
            data={[
              { label: INSIGHTS.goals.statuses.on_track, value: g?.onTrack ?? 0, tone: 'positive' },
              { label: INSIGHTS.goals.statuses.at_risk, value: g?.atRisk ?? 0, tone: 'warning' },
              { label: INSIGHTS.goals.statuses.off_track, value: g?.offTrack ?? 0, tone: 'danger' },
            ]}
          />
        </Ghost>
        <div className={styles.trend}>
          <Ghost ready={g !== undefined}>
            <Sparkline values={weekly} label={INSIGHTS.goals.trendLabel} {...(sum(weekly) === 0 ? { summary: INSIGHTS.goals.trendNone } : {})} tone="accent" />
          </Ghost>
          <Muted as="p">{INSIGHTS.goals.trend}</Muted>
        </div>
        <div className={styles.links} aria-label={INSIGHTS.goals.seeLabel} role="group">
          {(['goals_on_track', 'goals_at_risk', 'goals_off_track'] as const).map((figure) => (
            <SeePeople key={figure} figure={figure} search={search}>
              {INSIGHTS.goals.see[figure]}
            </SeePeople>
          ))}
        </div>
      </div>
    </Card>
  );
}
