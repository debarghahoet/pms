// The grades against what the scale expects: a bar for each grade and the same figures as a table, with the difference from
// what the scale expects. The bars are the quick read; the table is their text equivalent and the exact numbers.
import type { WsReviewCalibration } from '@pms/contracts/api';
import { BarChart, DataTable, Delta } from '@pms/ui';
import type { ReactNode } from 'react';
import { Section } from '../../../shared/layout.tsx';
import { Stack } from '../components/layout.tsx';
import { REVIEWS } from '../copy.ts';
import styles from './calibration.module.css';

const D = REVIEWS.calibration.distribution;
/** A bar's colour by the grade's band; the grade's name is always beside it. */
const BAND_TONE_BAR = { high: 'positive', medium: 'accent', low: 'warning' } as const;

const Figure = ({ children }: { children: ReactNode }): ReactNode => <span className={styles.numbers}>{children}</span>;

export function DistributionSection({ calibration }: { calibration: WsReviewCalibration }): ReactNode {
  const rows = calibration.distribution;
  const bars = calibration.rated === 0 ? [] : rows.map((row) => ({ label: row.label, value: row.current, valueText: D.valueText(row.current, row.expected), tone: BAND_TONE_BAR[row.band] }));
  return (
    <Section title={D.heading} note={D.note}>
      <Stack>
        <BarChart label={D.chart} data={bars} emptyText={D.empty} />
        <DataTable
          caption={D.caption}
          density="compact"
          rows={rows}
          rowKey={(row) => row.key}
          columns={[
            { id: 'grade', header: D.columns.grade, width: '28%', cell: (row) => row.label },
            { id: 'proposed', header: D.columns.proposed, align: 'end', cell: (row) => <Figure>{row.proposed}</Figure> },
            { id: 'final', header: D.columns.final, align: 'end', cell: (row) => <Figure>{row.final}</Figure> },
            { id: 'actual', header: D.columns.actual, align: 'end', cell: (row) => <Figure>{row.current}</Figure> },
            { id: 'expected', header: D.columns.expected, align: 'end', cell: (row) => (row.expected === null ? D.noExpected : <Figure>{`${row.expected} (${row.expectedShare ?? 0}%)`}</Figure>) },
            { id: 'difference', header: D.columns.difference, align: 'end', cell: (row) => (row.expected === null ? REVIEWS.none : <Delta value={row.current - row.expected} goodDirection="none" />) },
          ]}
        />
      </Stack>
    </Section>
  );
}
