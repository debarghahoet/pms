// ADOPT: SummaryRow (the kit's own, when it lands). Up to six label-over-value columns at the top of a detail page: a native
// description list, each term read with its value. Three across in a drawer, wrapping to a second line, never a column of rows.
import type { ReactNode } from 'react';
import styles from './detail.module.css';

export interface SummaryCell {
  term: string;
  value: ReactNode;
}

export function SummaryRow({ cells }: { cells: readonly SummaryCell[] }): ReactNode {
  return (
    <dl className={styles.summaryRow}>
      {cells.map(({ term, value }) => (
        <div key={term} className={styles.summaryCell}>
          <dt className={styles.summaryTerm}>{term}</dt>
          <dd className={styles.summaryValue}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
