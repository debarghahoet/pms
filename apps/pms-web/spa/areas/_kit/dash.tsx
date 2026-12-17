// The dashboard grid every dashboard screen is built on: rows of equal cards. A row has a fixed height from the layout tokens
// (a row of figures, of a large chart with a list, of smaller panels), so the cards in it are the same height, rows line up
// down the page, and a card never grows to its content: what does not fit scrolls inside the card (the kit's `fixed` Card).
// Small, because the skeletons import it.
import { type ReactNode } from 'react';
import styles from './dash.module.css';

/** The row types: figures, a large chart beside a list, smaller panels. Their heights are `--layout-row-kpi`, `-chart` and `-panel`. */
export type DashHeight = 'kpi' | 'chart' | 'panel';
/** The columns from 1024 px, as shares: one card, two equal, two and a third, a third and two, three equal. One column below 1024 px. */
export type DashColumns = '1' | '1-1' | '2-1' | '1-2' | '1-1-1';

export interface DashRowProps {
  height: DashHeight;
  columns: DashColumns;
  /** A guided tour's landmark on the row. */
  tour?: string;
  children: ReactNode;
}

/** A row of cards, every card as tall as the row. Give each child a `fixed` Card (or a figure strip, for the `kpi` height). */
export function DashRow({ height, columns, tour, children }: DashRowProps): ReactNode {
  return (
    <div className={styles.row} data-height={height} data-columns={columns} {...(tour === undefined ? {} : { 'data-tour': tour })}>
      {children}
    </div>
  );
}

/** A dashboard's column: its toolbar and rows, 16 apart (the grid's gap). */
export function Dash({ children }: { children: ReactNode }): ReactNode {
  return <div className={styles.dash}>{children}</div>;
}
