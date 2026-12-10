import type { ReactElement } from 'react';
import { cx } from '../cx.ts';
import styles from './ChartLegend.module.css';

export interface LegendItem {
  label: string;
  /** primary (indigo), secondary (mint), soft (pale hatched), muted (grey); good, steady and attention are the zones of a grid. */
  tone: 'primary' | 'secondary' | 'soft' | 'muted' | 'good' | 'steady' | 'attention';
  /** The mark: a `square` for areas and bars, a `line` for a line, a `dash` for a target. */
  shape?: 'square' | 'line' | 'dash';
  /**
   * The series' total, already formatted ("128", "57%"): shown after the name in the ink colour, so the legend is also the summary and the
   * totals are not repeated elsewhere in the card (ui-standards 4, "Chart card"). Tabular figures, so a new total moves nothing.
   */
  total?: string;
}

export interface ChartLegendProps {
  items: readonly LegendItem[];
  className?: string;
}

/**
 * Small chips naming a chart's series, each with its mark: the names carry the meaning, the colours only match them. With `total` on
 * each item the legend carries the numbers too: "● Mine 57%  ● Company 66%". With no items (a chart with no series) it draws nothing.
 */
export function ChartLegend({ items, className }: ChartLegendProps): ReactElement | null {
  if (items.length === 0) return null;                          // a chart with no series draws no legend
  return (
    <ul className={cx(styles.root, className)} data-component="chart-legend">
      {items.map((item) => (
        <li key={item.label} className={styles.item}>
          <span className={styles.mark} data-tone={item.tone} data-shape={item.shape ?? 'square'} aria-hidden="true" />
          <span className={styles.name}>{item.label}</span>
          {item.total === undefined ? null : <span className={styles.total}>{item.total}</span>}
        </li>
      ))}
    </ul>
  );
}
