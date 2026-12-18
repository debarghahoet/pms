// The figures of a goals view and what they show: four separate tiles (average progress, goals on track, at risk, and off track or
// waiting for approval), and under them the quarter by week: the average progress, read from the key results' update history.
// The tiles only read and link to the goals behind them; they choose nothing. Where a view has no weekly history (the alignment
// tree) there is no chart.
import { figureChange, type WsOkrList, type WsOkrStatus } from '@pms/contracts/api';
import { AreaChart, type AreaSeries, Card, ChartLegend, KpiStrip, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import type { PeriodState } from '../../../shared/period.ts';
import { averageTone, countTone } from '../../../shared/status/kpiTone.ts';
import { Kpi } from '../../_kit/Kpi.tsx';
import { DashRow } from '../../_kit/dash.tsx';
import { shortDay } from '../../_kit/dates.ts';
import { legendChange } from '../../_kit/seriesChange.ts';
import { GOALS } from '../copy.ts';
import { goalsHref, type GoalsSearch } from '../model.ts';
import styles from './list.module.css';

export interface OverviewProps {
  summary: WsOkrList['summary'] | null;
  previous: WsOkrList['previous'] | undefined;
  weekly: WsOkrList['weekly'] | null;
  search: GoalsSearch;
  /**
   * What a manager has waiting for approval: a number, null while it loads or when it could not be read, and undefined for
   * someone who approves nothing (their fourth figure is the goals off track).
   */
  waiting: number | null | undefined;
  /** Draw the chart under the figures. */
  chart: boolean;
  /** The share of the quarter gone, for the average's colour; null before it starts or when unknown. */
  elapsed: number | null;
  /** The quarter shown and where it stands against today, for the words of what is empty in it. */
  quarter?: { readonly state: PeriodState; readonly name: string };
}

/** The chart's height in px: the panel row (312) less the card's padding (16 a side), header and gaps, and the legend's line. */
const CHART_HEIGHT = 194;

export function Overview({ summary, previous, weekly, search, waiting, chart, elapsed, quarter = { state: 'current', name: '' } }: OverviewProps): ReactNode {
  const loading = summary === null;
  const total = summary?.total ?? 0;
  // an average over no goals is not a zero: a dash, no unit, no colour, and the line says why (ui-standards 4)
  const none = summary !== null && total === 0;
  const goalsWith = (status: WsOkrStatus | undefined): string => goalsHref(search, { status, objective: undefined, new: undefined, parent: undefined });
  const offTrack = summary?.offTrack ?? 0;
  const link = (href: string, text: string): { href: string; linkText: string } => ({ href, linkText: text });

  // the change is the difference of the two whole averages shown, as Home and My team have it (figureChange)
  const change = figureChange(summary?.averageProgress, previous?.averageProgress) ?? 0;
  const figures = (
    <KpiStrip aria-label={GOALS.tiles.label}>
      <Kpi
        label={GOALS.tiles.average}
        info={GOALS.tiles.averageInfo}
        value={none ? GOALS.tiles.noFigure : (summary?.averageProgress ?? 0)}
        tone={none ? undefined : averageTone(summary?.averageProgress, elapsed)}
        {...(none ? {} : { unit: GOALS.units.percent })}
        loading={loading}
        {...(none ? { helper: GOALS.tiles.noGoals(quarter.state, quarter.name) } : previous === null || previous === undefined || previous.total === 0 || summary === null ? { helper: GOALS.tiles.noGoalsBefore } : { delta: { value: change, unit: GOALS.tiles.pts(change), period: GOALS.tiles.vsLast } })}
        {...link(goalsWith(undefined), GOALS.tiles.showAll)}
      />
      <Kpi label={GOALS.tiles.onTrack} value={summary?.onTrack ?? 0} unit={GOALS.tiles.ofTotal(total)} tone={countTone('on_track', summary?.onTrack)} loading={loading} helper="" {...link(goalsWith('on_track'), GOALS.tiles.showOnTrack)} />
      <Kpi
        label={GOALS.tiles.atRisk}
        value={summary?.atRisk ?? 0}
        unit={GOALS.tiles.ofTotal(total)}
        tone={countTone('at_risk', summary?.atRisk)}
        loading={loading}
        helper={offTrack > 0 && waiting !== undefined ? GOALS.tiles.plusOff(offTrack) : ''}
        {...link(goalsWith('at_risk'), GOALS.tiles.showAtRisk)}
      />
      {waiting === undefined ? (
        <Kpi label={GOALS.tiles.offTrack} value={offTrack} unit={GOALS.tiles.ofTotal(total)} tone={countTone('off_track', offTrack)} loading={loading} helper="" {...link(goalsWith('off_track'), GOALS.tiles.showOffTrack)} />
      ) : (
        <Kpi
          label={GOALS.tiles.waiting}
          value={waiting}
          unit={GOALS.tiles.goalsUnit(waiting ?? 0)}
          tone={countTone('waiting', waiting)}
          loading={loading}
          helper={waiting === null ? GOALS.tiles.waitingFailed : ''}
          {...link(goalsHref(search, { view: 'team', status: undefined, objective: undefined, new: undefined, parent: undefined }), GOALS.tiles.reviewThem)}
        />
      )}
    </KpiStrip>
  );
  if (!chart) return figures;

  const title = GOALS.tiles.average;
  const rows = weekly;
  const series: AreaSeries[] = [{ id: 'main', label: title, tone: 'primary', values: rows?.all ?? [] }];
  // a chart with nothing to draw names no series; with a line, the legend carries how far it moved over the weeks shown (the tile says where it stands)
  const drawn = (rows?.all ?? []).some((value) => value !== null);
  const legend = drawn ? series.map((s) => ({ label: s.label, tone: s.tone, shape: 'line' as const, ...legendChange(rows?.all ?? [], rows?.weeks.map(shortDay) ?? []) })) : [];
  return (
    <>
      {figures}
      <DashRow height="panel" columns="1">
        <Card
          as="section"
          fixed
          icon="line-chart"
          heading={GOALS.chart.title(title)}
          more={{ label: GOALS.chart.more, items: [{ id: 'alignment', label: GOALS.chart.open, href: goalsHref(search, { view: 'alignment', status: undefined, objective: undefined, new: undefined, parent: undefined }) }] }}
        >
          <div className={styles.chartBody}>
            <ChartLegend className={cx(styles.legend)} items={legend} />
            <AreaChart
              label={GOALS.chart.title(title)}
              height={CHART_HEIGHT}
              categories={(rows?.weeks ?? []).map(shortDay)}
              titles={(rows?.weeks ?? []).map((d) => GOALS.chart.weekOf(shortDay(d)))}
              max={100}
              format={GOALS.chart.percent}
              emptyText={GOALS.chart.empty(quarter.state, quarter.name)}
              series={series}
            />
          </div>
        </Card>
      </DashRow>
    </>
  );
}
