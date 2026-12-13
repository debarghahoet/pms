// "Team progress over time": the mean progress of the team's goals week by week, as a smooth line or as columns. The chart is the card's
// whole body; its one line is named in the legend above it with its average over the weeks shown.
import type { WsTeam } from '@pms/contracts/api';
import { AreaChart, Card, ChartLegend, EmptyCard, SegmentedControl, cx } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { shortDay } from '../../_kit/dates.ts';
import { TEAM } from '../copy.ts';
import { firstPoint, latestPoint, seriesAverage } from '../model.ts';
import styles from './team.module.css';

const G = TEAM.progress;

/** The chart's height in px: the panel row (312) less the card's padding, header, gaps and the legend line above the plot. */
export const PANEL_CHART_HEIGHT = 186;

export function ProgressCard({ series }: { series: WsTeam['series'] }): ReactNode {
  const [kind, setKind] = useState<'area' | 'columns'>('area');
  const first = firstPoint(series.weeks, series.values);
  const last = latestPoint(series.weeks, series.values);
  const average = seriesAverage(series.values);
  // with no progress recorded yet there is nothing to draw or to name: the card keeps its height as the kit's empty card, with no legend
  if (first === null || last === null) return <EmptyCard className="motion-rise" icon="line-chart" heading={G.title} message={G.empty} />;
  return (
    <Card
      as="section"
      fixed
      className={cx('motion-rise', styles.chartCard)}
      padding="sm"
      icon="line-chart"
      heading={G.title}
      view={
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
      more={{ label: G.more, items: [{ id: 'open', label: G.openGoals, href: '/goals?view=team' }] }}
    >
      <div className={styles.chartBody}>
        <ChartLegend className={cx(styles.legend)} items={[{ label: G.series, tone: 'primary', shape: 'line', ...(average === null ? {} : { total: G.average(average) }) }]} />
        <AreaChart
          label={G.title}
          kind={kind}
          height={PANEL_CHART_HEIGHT}
          categories={series.weeks.map(shortDay)}
          titles={series.weeks.map((d) => G.weekOf(shortDay(d)))}
          max={100}
          format={(v) => `${Math.round(v)}%`}
          emptyText={G.empty}
          summary={G.summary(shortDay(first.date), first.value, shortDay(last.date), last.value)}
          series={[{ id: 'team', label: G.series, tone: 'primary', values: series.values }]}
        />
      </div>
    </Card>
  );
}
