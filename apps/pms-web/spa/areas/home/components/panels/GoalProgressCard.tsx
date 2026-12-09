// "Goal progress over time": the person's goals against their team's (or, with no team, the company's) week by week, as a
// smooth line or as columns. The chart is the card's whole body; its two lines are named in the legend above it.
import type { WsHome } from '@pms/contracts/api';
import { AreaChart, Card, ChartLegend, SegmentedControl, cx } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { shortDay } from '../../../_kit/dates.ts';
import { HOME_PAGE } from '../../copy.ts';
import styles from './panels.module.css';

const G = HOME_PAGE.progress;

/** The chart's height in px: the chart row (424) less the card's padding, header and gaps. */
export const CHART_HEIGHT = 334;

export function GoalProgressCard({ series }: { series: WsHome['goals']['series'] }): ReactNode {
  const [kind, setKind] = useState<'area' | 'columns'>('area');
  const compareName = series.compare === null ? null : G.compare[series.compare.kind];
  const legend = [
    { label: G.mine, tone: 'primary' as const, shape: 'line' as const },
    ...(compareName === null ? [] : [{ label: compareName, tone: 'secondary' as const, shape: 'line' as const }]),
  ];
  return (
    <Card
      as="section"
      fixed
      className="motion-rise"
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
