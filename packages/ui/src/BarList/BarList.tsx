import type { CSSProperties, ReactElement } from 'react';
import { Button } from '../Button/Button.tsx';
import { cx } from '../cx.ts';
import type { StateFamily } from '../StatusChip/StatusChip.tsx';
import styles from './BarList.module.css';

export interface BarListRow {
  id: string;
  /** What is counted: a department, a team, a status. One line; a long label fades out at its edge and is whole in its tooltip and to a screen reader. */
  label: string;
  /** The count. Bars are drawn against the largest value in the list. */
  value: number;
  /**
   * The bar's colour, when the row is a state: its family from the SPA's one state map (good green, attention amber, problem red, and
   * so on), so a status has the same colour here as on its chip. Left out, the bar is the accent, the main data series.
   */
  family?: StateFamily;
}

export interface BarListProps {
  /** The rows, largest first (the list does not sort). Only the first five show. */
  rows: readonly BarListRow[];
  /** Names the list for a screen reader: "Goals by department". */
  'aria-label': string;
  /** Formats the number on the right. Whole numbers for en-IN by default. */
  format?: (value: number) => string;
  /** "View all": shown only when there are more rows than the five, and opens the whole list (a drawer or a page). */
  viewAll?: { label: string; onPress: () => void };
  className?: string;
}

/** At most this many rows show; the rest are behind "View all" (ui-standards 4, Bar list). */
export const BAR_LIST_MAX = 5;

const WHOLE = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

/**
 * A ranked list for a "top N" breakdown (by department, by team): each row a label, a thin bar and a right-aligned number, so the bars
 * and the numbers line up down the list. No borders between rows. The body of a list card.
 *
 * Usage: `<Card fixed heading="Goals by department"><BarList aria-label="Goals by department" rows={rows} viewAll={{ label: 'View all', onPress }} /></Card>`
 */
export function BarList({ rows, 'aria-label': label, format = (value) => WHOLE.format(value), viewAll, className }: BarListProps): ReactElement {
  const shown = rows.slice(0, BAR_LIST_MAX);
  const peak = Math.max(0, ...shown.map((row) => (Number.isFinite(row.value) ? row.value : 0)));
  return (
    <div className={cx(styles.root, className)} data-component="bar-list">
      <ul className={styles.list} aria-label={label}>
        {shown.map((row) => {
          const share = peak > 0 && Number.isFinite(row.value) ? Math.max(0, row.value) / peak : 0;
          return (
            <li key={row.id} className={styles.row} {...(row.family ? { 'data-family': row.family } : {})}>
              <span className={styles.label} title={row.label}>
                {row.label}
              </span>
              <span className={styles.track} aria-hidden="true">
                <span className={styles.fill} style={{ '--share': share } as CSSProperties} />
              </span>
              <span className={styles.value}>{format(row.value)}</span>
            </li>
          );
        })}
      </ul>
      {viewAll && rows.length > BAR_LIST_MAX ? (
        <div className={styles.foot}>
          <Button variant="quiet" size="sm" onPress={viewAll.onPress}>
            {viewAll.label}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
