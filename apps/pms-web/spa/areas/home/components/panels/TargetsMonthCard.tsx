// "Target achievement by month": the mean achievement of the person's targets at the end of each of the last six months, as
// columns, the current month solid, a dashed line at the target. The legend above the chart names the columns and carries the latest
// month's figure, as every chart card's does. With no target it says so, centred, in the same card.
import type { WsHome } from '@pms/contracts/api';
import { Card, ChartLegend, ColumnChart, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import { longMonth, shortMonth } from '../../../_kit/dates.ts';
import { HOME_PAGE } from '../../copy.ts';
import { HomeEmptyCard } from '../HomeEmptyCard.tsx';
import styles from './panels.module.css';

const T = HOME_PAGE.byMonth;

/** The chart's height in px: the panel row (312) less the card's padding (20 a side), its header and gaps, and the legend line above it (20 and 8). */
export const PANEL_CHART_HEIGHT = 186;

/** The latest month that has a figure: what the legend carries as the columns' total. */
export function latestAchievement(months: WsHome['targets']['byMonth']): number | null {
  const figures = months.map((m) => m.achievement).filter((value): value is number => value !== null);
  return figures[figures.length - 1] ?? null;
}

export function TargetsMonthCard({ months }: { months: WsHome['targets']['byMonth'] }): ReactNode {
  const latest = latestAchievement(months);
  if (latest === null) return <HomeEmptyCard icon="target" heading={T.title} message={T.empty.title} action={{ href: '/targets', label: T.empty.action }} />;
  return (
    <Card as="section" fixed className="motion-rise" padding="sm" icon="target" heading={T.title} more={{ label: T.more, items: [{ id: 'open', label: T.open, href: '/targets' }] }}>
      <div className={styles.chartBody}>
        <ChartLegend className={cx(styles.legend)} items={[{ label: T.series, tone: 'primary', total: HOME_PAGE.percent(Math.round(latest)) }]} />
        <ColumnChart
          label={T.title}
          height={PANEL_CHART_HEIGHT}
          categories={months.map((m) => shortMonth(m.month))}
          values={months.map((m) => m.achievement)}
          reference={{ value: 100, label: T.reference }}
          max={120}
          format={(v) => `${Math.round(v)}%`}
          summary={T.summary(months.map((m) => ({ month: longMonth(m.month), achievement: m.achievement })))}
        />
      </div>
    </Card>
  );
}
