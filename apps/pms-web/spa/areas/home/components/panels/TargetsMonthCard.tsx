// "Target achievement by month": the mean achievement of the person's targets at the end of each of the last six months, as
// columns, the current month solid, a dashed line at the target. The legend above the chart names the columns and carries how far they moved over the months
// shown (the tile above has the current month's figure). With no target it says so, centred, in the same card.
import type { WsHome } from '@pms/contracts/api';
import { Card, ChartLegend, ColumnChart, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import { longMonth, shortMonth } from '../../../_kit/dates.ts';
import { legendChange } from '../../../_kit/seriesChange.ts';
import { HOME_PAGE } from '../../copy.ts';
import { HomeEmptyCard } from '../HomeEmptyCard.tsx';
import styles from './panels.module.css';

const T = HOME_PAGE.byMonth;

/** The chart's height in px: the panel row (312) less the card's padding (20 a side), its header and gaps, and the legend line above it (20 and 8). */
export const PANEL_CHART_HEIGHT = 186;

/** The column that is solid at rest: the latest month that has a figure (the current month in a running quarter, the quarter's last in a closed one). */
export function currentMonth(months: WsHome['targets']['byMonth']): number | null {
  const at = months.findLastIndex((m) => m.achievement !== null);
  return at < 0 ? null : at;
}

export function TargetsMonthCard({ months, empty }: { months: WsHome['targets']['byMonth']; empty: string }): ReactNode {
  const nothing = months.every((m) => m.achievement === null);
  if (nothing) return <HomeEmptyCard icon="target" kind="column" heading={T.title} message={empty} />;
  return (
    <Card as="section" fixed padding="sm" icon="target" heading={T.title} more={{ label: T.more, items: [{ id: 'open', label: T.open, href: '/targets' }] }}>
      <div className={styles.chartBody}>
        <ChartLegend className={cx(styles.legend)} items={[{ label: T.series, tone: 'primary', ...legendChange(months.map((m) => m.achievement), months.map((m) => shortMonth(m.month))) }]} />
        <ColumnChart
          label={T.title}
          height={PANEL_CHART_HEIGHT}
          categories={months.map((m) => shortMonth(m.month))}
          values={months.map((m) => m.achievement)}
          current={currentMonth(months)}
          reference={{ value: 100, label: T.reference }}
          max={120}
          format={(v) => `${Math.round(v)}%`}
          summary={T.summary(months.map((m) => ({ month: longMonth(m.month), achievement: m.achievement })))}
        />
      </div>
    </Card>
  );
}
