import type { ReactElement } from 'react';
import { cx } from '../cx.ts';
import styles from './ChartTooltip.module.css';

export interface ChartTooltipRow {
  /** The series' name ("Mine"). */
  label: string;
  /** Its value in words ("62%"). */
  value: string;
  /** Which colour its dot has; the name and value carry the meaning, so colour is never alone. */
  tone?: 'primary' | 'secondary' | 'neutral';
}

export interface ChartTooltipProps {
  /** What the point is ("Week of 2 Nov"): bold, above the rows. */
  title: string;
  rows: readonly ChartTooltipRow[];
  className?: string;
}

/** The white card a chart shows at the point under the pointer or the keyboard: a title, then a coloured dot, a name and a value per series. */
export function ChartTooltip({ title, rows, className }: ChartTooltipProps): ReactElement {
  return (
    <div className={cx(styles.root, className)} data-component="chart-tooltip">
      <p className={styles.title}>{title}</p>
      <ul className={styles.rows}>
        {rows.map((row) => (
          <li key={row.label} className={styles.row}>
            <span className={styles.dot} data-tone={row.tone ?? 'primary'} aria-hidden="true" />
            <span className={styles.name}>{row.label}</span>
            <span className={styles.value}>{row.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
