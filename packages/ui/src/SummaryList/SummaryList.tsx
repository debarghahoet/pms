import type { ReactElement, ReactNode } from 'react';
import { cx } from '../cx.ts';
import styles from './SummaryList.module.css';

export interface SummaryItem {
  /** The label, read with its value (`<dt>`). Unique within the list unless `id` is given. */
  term: string;
  /** Already formatted by the shared formatters (09 §9.4: en-IN grouping). Empty shows `emptyValue`. */
  value?: ReactNode;
  /** One sentence that explains the value (09 SCR-06: "The tile help explains each count"). */
  help?: string;
  id?: string;
}

export interface SummaryListProps {
  items: readonly SummaryItem[];
  /** rows: label and value pairs; tiles: counts with a figure (CMP-30). Tiles are not buttons. */
  variant?: 'rows' | 'tiles';
  /** Shown for an empty value (05 RPT-01: "None yet"). */
  emptyValue?: string;
  className?: string;
}

const isEmpty = (v: ReactNode): boolean => v === undefined || v === null || v === false || v === '';

/** CMP-30. A native `<dl>`; each term and its value are one group, read together. */
export function SummaryList({ items, variant = 'rows', emptyValue = 'None yet', className }: SummaryListProps): ReactElement {
  return (
    <dl className={cx(styles.list, className)} data-component="summary-list" data-variant={variant}>
      {items.map(({ term, value, help, id }) => {
        const empty = isEmpty(value);
        return (
          <div key={id ?? term} className={styles.group}>
            <dt className={styles.term}>{term}</dt>
            <dd className={styles.value} data-empty={empty || undefined}>
              {empty ? emptyValue : value}
            </dd>
            {help ? <dd className={styles.help}>{help}</dd> : null}
          </div>
        );
      })}
    </dl>
  );
}
