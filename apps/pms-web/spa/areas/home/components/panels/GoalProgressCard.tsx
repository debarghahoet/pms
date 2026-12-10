// "Goal progress over time": the person's goals against their team's (or, with no team, the company's) week by week, as a
// smooth line or as columns. The chart is the card's whole body; its two lines are named in the legend above it.
import type { WsHome } from '@pms/contracts/api';
import { AreaChart, Card, ChartLegend, SegmentedControl, cx } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { shortDay } from '../../../_kit/dates.ts';
import { HomeEmptyCard } from '../HomeEmptyCard.tsx';
import { HOME_PAGE } from '../../copy.ts';
import styles from './panels.module.css';

const G = HOME_PAGE.progress;

const noValue = (value: number | null): boolean => value === null;

/** The chart's height in px: the chart row (424) less the card's padding, header and gaps. */
export const CHART_HEIGHT = 334;

export function GoalProgressCard({ series }: { series: WsHome['goals']['series'] }): ReactNode {
  const [kind, setKind] = useState<'area' | 'columns'>('area');
  const compareName = series.compare === null ? null : G.compare[series.compare.kind];
  // with no progress recorded yet there is nothing to draw or to name: the card keeps its height as the kit's empty card, with no legend
  const nothing = series.mine.every(noValue);
  if (nothing) return <HomeEmptyCard icon="line-chart" heading={G.title} message={G.empty} height="chart" />;
  // the legend carries each line's latest figure, so the chart's end is not read off the plot
  const latest = (values: readonly (number | null)[]): string | undefined => {
    const last = [...values].reverse().find((value) => value !== null);
    return last === undefined || last === null ? undefined : HOME_PAGE.percent(Math.round(last));
  };
  const totalOf = (values: readonly (number | null)[]): { total?: string } => {
    const total = latest(values);
    return total === undefined ? {} : { total };
  };
  const legend = [
    { label: G.mine, tone: 'primary' as const, shape: 'line' as const, ...totalOf(series.mine) },
    ...(compareName === null || series.compare === null ? [] : [{ label: compareName, tone: 'secondary' as const, shape: 'line' as const, ...totalOf(series.compare.values) }]),
  ];
  return (
    <Card
      as="section"
      fixed
      className={cx('motion-rise', styles.chartCard)}
      icon="line-chart"
      heading={G.title}
      actions={
        <SegmentedControl
          size="sm"
          aria-label={G.chartType}
          value={kind}
          onChange={(id) => setKind(id === 'columns' ? 'columns' : 'area')}
          options={[
            { id: 'area', label: G.asLine, icon: 'line-chart', iconOnly: true },
            { id: 'columns', label: G.asColumns, icon: 'chart', iconOnly: true },
          ]}
        />
      }
      more={{ label: G.more, items: [{ id: 'open', label: G.open, href: '/goals?view=mine' }] }}
    >
      <div className={styles.chartBody}>
        <ChartLegend className={cx(styles.legend)} items={legend} />
        <AreaChart
          label={G.title}
          kind={kind}
          height={CHART_HEIGHT - 28}
          categories={series.weeks.map(shortDay)}
          titles={series.weeks.map((d) => G.weekOf(shortDay(d)))}
          max={100}
          format={(v) => `${Math.round(v)}%`}
          emptyText={G.empty}
          series={[
            { id: 'mine', label: G.mine, tone: 'primary', values: series.mine },
            ...(series.compare === null || compareName === null ? [] : [{ id: 'compare', label: compareName, tone: 'secondary' as const, values: series.compare.values }]),
          ]}
        />
      </div>
    </Card>
  );
}
