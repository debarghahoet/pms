import { AreaChart, Card, ChartLegend, cx } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { istToday } from '../../../../format.ts';
import { shortDay } from '../../../_kit/dates.ts';
import { INSIGHTS } from '../../copy.ts';
import { compactCount, count } from '../../format.ts';
import { Ghost } from './Ghost.tsx';
import styles from './overview.module.css';
import type { OverviewProps } from './props.ts';
import { SKELETON_WEEKS, sum, weekEnds } from './weeks.ts';

const A = INSIGHTS.activity;

/** The chart's height in px: the chart row (424) less the card's padding, header and gaps, and room for a legend of two lines (it wraps on a phone). */
const CHART_HEIGHT = 262;

/**
 * Goal updates and one-on-ones held, each week of the last eight, as two lines in one chart. The legend names them and carries
 * each one's total, which is said nowhere else in the card.
 */
export function ActivityCard({ overview }: Pick<OverviewProps, 'overview'>): ReactNode {
  const [today] = useState(istToday);
  const goals = overview?.goals.weekly ?? SKELETON_WEEKS;
  const meetings = overview?.oneOnOnes.weekly ?? SKELETON_WEEKS;
  const ends = weekEnds(today);
  return (
    <Card as="section" fixed className="motion-rise" icon="line-chart" heading={A.title} info={A.info}>
      <div className={styles.chartBody}>
        <ChartLegend
          className={cx(styles.legend)}
          // a chart with nothing to draw has no legend (while it loads, the legend keeps its boxes)
          items={overview !== null && sum(goals) + sum(meetings) === 0 ? [] : [
            { label: A.goals, tone: 'primary', shape: 'line', ...(overview === null ? {} : { total: count(sum(goals)) }) },
            { label: A.meetings, tone: 'secondary', shape: 'line', ...(overview === null ? {} : { total: count(sum(meetings)) }) },
          ]}
        />
        <Ghost ready={overview !== null}>
          <AreaChart
            label={A.chart}
            height={CHART_HEIGHT}
            categories={ends.map(shortDay)}
            titles={ends.map((end) => A.week(shortDay(end)))}
            format={compactCount}
            emptyText={A.empty}
            series={[
              { id: 'goals', label: A.goals, tone: 'primary', values: goals },
              { id: 'meetings', label: A.meetings, tone: 'secondary', values: meetings },
            ]}
          />
        </Ghost>
      </div>
    </Card>
  );
}
