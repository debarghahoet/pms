// The strip at the top of a goal's drawer: owner, quarter, progress, status and last update, label over value. In a drawer the strip is narrow,
// so the kit's SummaryRow, which fades each value out at its edge, cut "At risk" and "Last updated" in the exporter's captures. A status and a
// date are never cut: here every column keeps its natural width, and the columns wrap onto a second line when they do not fit. No mask, no
// ellipsis; a long name wraps within its own column.
import { Card, ProgressBar, type ProgressTone } from '@pms/ui';
import type { ReactNode } from 'react';
import styles from './detail.module.css';

export interface DrawerSummaryColumn {
  id: string;
  label: string;
  value: ReactNode;
  /** A thin bar under the value, for a share (progress): named, 0 to 100. */
  bar?: { value: number; label: string; tone?: ProgressTone };
}

export function DrawerSummary({ columns, 'aria-label': label }: { columns: readonly DrawerSummaryColumn[]; 'aria-label': string }): ReactNode {
  return (
    <Card>
      <div role="group" aria-label={label} data-component="drawer-summary">
        <dl className={styles.summary}>
          {columns.map((column) => (
            <div key={column.id} className={styles.summaryColumn}>
              <dt className={styles.summaryLabel}>{column.label}</dt>
              <dd className={styles.summaryValue}>{column.value}</dd>
              {column.bar ? (
                <dd className={styles.summaryBar}>
                  <ProgressBar label={column.bar.label} value={column.bar.value} hideLabel hideValue size="sm" tone={column.bar.tone ?? 'accent'} />
                </dd>
              ) : null}
            </div>
          ))}
        </dl>
      </div>
    </Card>
  );
}
