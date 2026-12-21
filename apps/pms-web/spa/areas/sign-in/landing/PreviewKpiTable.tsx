// The hero's preview in the pilot: one card holding a static KPI table, KPI, Period and Latest rating, from invented rows. Decorative like the full
// product's preview (hidden and inert), with no number, percentage or name in it.
import { cx, DataTable, type DataTableColumn } from '@pms/ui';
import type { ReactNode } from 'react';
import { PILOT_PREVIEW } from './pilotCopy.ts';
import styles from './preview.module.css';

type Row = (typeof PILOT_PREVIEW.rows)[number];

const COLUMNS: DataTableColumn<Row>[] = [
  { id: 'kpi', header: PILOT_PREVIEW.columns.kpi, width: '38%', cell: (row) => row.kpi, title: (row) => row.kpi },
  { id: 'period', header: PILOT_PREVIEW.columns.period, width: '20%', cell: (row) => row.period },
  { id: 'rating', header: PILOT_PREVIEW.columns.rating, width: '42%', cell: (row) => row.rating },
];

export function PreviewKpiTable(): ReactNode {
  return (
    <div className={cx(styles.card)}>
      <p className={styles.cardTitle}>{PILOT_PREVIEW.title}</p>
      <DataTable flush caption={PILOT_PREVIEW.caption} columns={COLUMNS} rows={PILOT_PREVIEW.rows} rowKey={(row) => row.kpi} />
    </div>
  );
}
