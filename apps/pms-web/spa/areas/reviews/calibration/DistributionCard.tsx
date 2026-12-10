// The grade distribution as columns: people by grade, each against the share the scale expects (a dashed marker). Which people it
// counts follows the figure chosen above it. The largest column is solid; hover or the arrow keys move the callout. The card's
// menu downloads the same figures as CSV: every number is also text.
import type { WsReviewCalibration } from '@pms/contracts/api';
import { BarChart, Card, ChartLegend, ColumnChart, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import { downloadCsv } from '../../_kit/csv.ts';
import { REVIEWS } from '../copy.ts';
import { expectedPeople, shortGrade } from '../model.ts';
import type { CalibrationPick } from './CalibrationTiles.tsx';
import styles from './calibration.module.css';
import { useNarrow } from './useNarrow.ts';

const D = REVIEWS.calibration.distribution;

/** The chart's height in px: the chart row (424) less the card's padding, header and gaps, and the legend's line. */
const CHART_HEIGHT = 304;

export function DistributionCard({ calibration, picked }: { calibration: WsReviewCalibration; picked: CalibrationPick }): ReactNode {
  const rows = calibration.distribution;
  const countOf = (row: (typeof rows)[number]): number =>
    picked === 'graded' ? row.final : picked === 'proposed' ? row.proposed : picked === 'published' ? (calibration.cycle.state === 'published' || calibration.cycle.state === 'closed' ? row.final : 0) : row.current;
  const values = rows.map(countOf);
  const largest = values.indexOf(Math.max(0, ...values));
  const people = values.reduce((sum, v) => sum + v, 0);
  // whole people that add up to the people there are, so the legend's two totals can be read against each other
  const expected = expectedPeople(rows.map((row) => row.expectedShare), people);
  const narrow = useNarrow();
  const empty = values.every((v) => v === 0) && picked !== 'published';
  return (
    <Card
      as="section"
      fixed
      className="motion-rise"
      icon="chart"
      heading={D.heading}
      more={{
        label: D.more,
        items: [
          {
            id: 'csv',
            label: D.download,
            onAction: () =>
              downloadCsv('grade-distribution.csv', [
                [D.columns.grade, D.columns.proposed, D.columns.final, D.columns.actual, D.columns.expected],
                ...rows.map((row, i) => [row.label, row.proposed, row.final, row.current, expected[i] ?? '']),
              ]),
          },
        ],
      }}
    >
      <div className={styles.chartBody}>
        <ChartLegend
          className={cx(styles.legend)}
          // a chart with nothing to draw has no legend
          items={empty ? [] : [
            { label: D.people, tone: 'primary', total: String(people) },
            // the dashed marker is drawn on the columns only; the bars of a phone say the expected figure in words
            ...(narrow ? [] : [{ label: D.expectedLegend, tone: 'muted' as const, shape: 'dash' as const, total: String(expected.reduce<number>((sum, count) => sum + (count ?? 0), 0)) }]),
          ]}
        />
        {narrow ? (
          // five grade names do not fit across a phone: one bar for each grade, its whole name beside it
          <BarChart
            label={D.heading}
            data={empty ? [] : rows.map((row, i) => ({ label: shortGrade(row.label), value: values[i] ?? 0, valueText: expected[i] === null ? `${values[i] ?? 0}` : D.barValue(values[i] ?? 0, expected[i] ?? 0) }))}
            max={Math.max(1, ...values, ...expected.map((count) => count ?? 0))}
            emptyText={D.empty}
            summary={empty ? D.empty : D.summary(rows.map((row, i) => ({ label: row.label, count: countOf(row), expected: expected[i] ?? null })))}
          />
        ) : (
          <ColumnChart
            label={D.heading}
            height={CHART_HEIGHT}
            categories={rows.map((row) => shortGrade(row.label))}
            names={rows.map((row) => row.label)}
            // no grades yet: no columns, no scale of zeros, just the one line
            values={empty ? values.map(() => null) : values}
            current={largest < 0 ? 0 : largest}
            {...(empty ? {} : { markers: expected })}
            markerLabel={D.expected}
            emptyText={D.empty}
            summary={empty ? D.empty : D.summary(rows.map((row, i) => ({ label: row.label, count: countOf(row), expected: expected[i] ?? null })))}
          />
        )}
      </div>
    </Card>
  );
}
