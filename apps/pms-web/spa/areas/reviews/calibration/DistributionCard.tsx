// The grade distribution as columns: people by grade, each against the share the scale expects (a dashed marker). Which people it
// counts follows the figure chosen above it. The largest column is solid; hover or the arrow keys move the callout. The card's
// menu downloads the same figures as CSV: every number is also text.
import type { WsReviewCalibration } from '@pms/contracts/api';
import { Card, ChartLegend, ColumnChart, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import { downloadCsv } from '../../_kit/csv.ts';
import { REVIEWS } from '../copy.ts';
import type { CalibrationPick } from './CalibrationTiles.tsx';
import styles from './calibration.module.css';

const D = REVIEWS.calibration.distribution;

/** The chart's height in px: the chart row (424) less the card's padding, header and gaps, and the legend's line. */
const CHART_HEIGHT = 304;

/** A grade's short name for an axis: its first word ("Exceeds", "Partially"). */
const shortOf = (label: string): string => label.split(/\s+/)[0] ?? label;

export function DistributionCard({ calibration, picked }: { calibration: WsReviewCalibration; picked: CalibrationPick }): ReactNode {
  const rows = calibration.distribution;
  const countOf = (row: (typeof rows)[number]): number =>
    picked === 'graded' ? row.final : picked === 'proposed' ? row.proposed : picked === 'published' ? (calibration.cycle.state === 'published' || calibration.cycle.state === 'closed' ? row.final : 0) : row.current;
  const values = rows.map(countOf);
  const largest = values.indexOf(Math.max(0, ...values));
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
                ...rows.map((row) => [row.label, row.proposed, row.final, row.current, row.expected ?? '']),
              ]),
          },
        ],
      }}
    >
      <div className={styles.chartBody}>
        <ChartLegend
          className={cx(styles.legend)}
          items={[
            { label: D.people, tone: 'primary', total: String(values.reduce((sum, v) => sum + v, 0)) },
            { label: D.expectedLegend, tone: 'muted', shape: 'dash', total: String(rows.reduce((sum, row) => sum + (row.expected ?? 0), 0)) },
          ]}
        />
        <ColumnChart
          label={D.heading}
          height={CHART_HEIGHT}
          categories={rows.map((row) => shortOf(row.label))}
          names={rows.map((row) => row.label)}
          values={values}
          current={largest < 0 ? 0 : largest}
          markers={rows.map((row) => row.expected)}
          markerLabel={D.expected}
          emptyText={D.empty}
          summary={empty ? D.empty : D.summary(rows.map((row) => ({ label: row.label, count: countOf(row), expected: row.expected })))}
        />
      </div>
    </Card>
  );
}
