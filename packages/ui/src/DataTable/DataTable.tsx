import { type CSSProperties, type MouseEvent, type ReactElement, type ReactNode, useId, useState } from 'react';
import { Link as AriaLink, VisuallyHidden } from 'react-aria-components';
import { cx } from '../cx.ts';
import '../motion.css';
import { EmptyBody } from '../Placeholder/Placeholder.tsx';
import { SKELETON_ROWS, SkeletonBar, type SkeletonBarProps, useSkeleton } from '../Skeleton/Skeleton.tsx';
import styles from './DataTable.module.css';

export interface DataTableColumn<T> {
  /** Unique among the columns. */
  id: string;
  /** The column's header, and each cell's label when the rows stack below 600 px. */
  header: string;
  /** Renders the row's cell. Format numbers and dates before they get here. */
  cell: (row: T) => ReactNode;
  /** end for numbers and row actions. Default start. */
  align?: 'start' | 'end';
  /** A CSS width for the column from 600 px up; prefer percentages ("40%"). Columns without one share what is left. */
  width?: string;
  /** Keep the header for assistive tech but do not show it (an actions column). */
  hideHeader?: boolean;
  /** The header is a button that sorts by this column (`onSort` of the table); its state is `aria-sort`. */
  sortable?: boolean;
  /** The cell's whole text, shown as a tooltip when `truncate` clips it (a string cell's text by default). */
  title?: (row: T) => string;
}

/** What an empty table says: one plain line, and at most one quiet `Button` when the person can fix it. */
export interface DataTableEmpty {
  message: string;
  action?: ReactNode;
}

export interface DataTableProps<T> {
  /** Names the table. Read by assistive tech; shown above the table only with `showCaption`. */
  caption: string;
  showCaption?: boolean;
  /** The first column is the row header: it names the row and carries the row link. */
  columns: readonly DataTableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  /**
   * Makes a row a link to its page. The link is the row header's content, so it is a real link for
   * the keyboard and assistive tech; a click anywhere else on the row follows it too. The first
   * column's cell becomes the link's content, so it must not hold a link or a button of its own.
   */
  rowHref?: (row: T) => string | undefined;
  /** Shows 5 skeleton rows in the same boxes as real rows. */
  loading?: boolean;
  /**
   * With no rows (and not loading) the table is its ghost: the one `table` placeholder in this table's own columns with this line centred over it,
   * the same body an empty card of a table has (`EmptyCard kind="table"`), and at most one quiet button. No header row of real labels is drawn.
   */
  empty?: DataTableEmpty;
  /** regular: 44 px rows (default). compact: 32 px. control: 48 px, which the standard does not have: a control fits a regular row. */
  density?: 'regular' | 'compact' | 'control';
  /**
   * The table sits inside a card that already has its edge: no border, radius or shadow of its own, and the header row stays at
   * the top of the card's scrolling body.
   */
  flush?: boolean;
  /**
   * One line to a cell, at a fixed row height (ui-standards: Table, 1.7). On unless turned off: a long text fades out at its edge (the
   * kit's lint forbids an ellipsis, which would hide meaningful text) and is whole in the cell's tooltip, so every row is the same
   * height (44, or 32 compact) and the columns keep their widths. A second line of meta belongs in the row's drawer, not in the cell.
   */
  truncate?: boolean;
  /** The column the table is sorted by, and which way. */
  sort?: { id: string; direction: 'ascending' | 'descending' };
  /** A press on a sortable column's header. */
  onSort?: (id: string) => void;
  className?: string;
}

/** What the order rule reads of a column. */
export interface ColumnOrder {
  id: string;
  align?: 'start' | 'end' | undefined;
  hideHeader?: boolean | undefined;
}

/**
 * The numeric-columns-last rule (ui-standards, Table): numbers are right-aligned, and they sit at the right end of the table, after
 * every text, chip and date column, so a right-aligned value never butts against a left-aligned neighbour. Only an actions column
 * (`hideHeader`: its header is for assistive technology only) may follow. Returns one sentence per column that breaks it.
 */
export function columnOrderViolations(columns: readonly ColumnOrder[]): string[] {
  const found: string[] = [];
  let numeric: string | undefined;
  for (const column of columns) {
    if (column.hideHeader) continue;
    if (column.align === 'end') numeric ??= column.id;
    else if (numeric !== undefined) found.push(`column "${column.id}" is start-aligned but follows the numeric column "${numeric}": numeric columns go last`);
  }
  return found;
}

/** A table that breaks the rule fails the test that renders it, and logs in development; production never checks. */
function checkColumnOrder(caption: string, columns: readonly ColumnOrder[]): void {
  const mode = import.meta.env.MODE;
  if (mode === 'production' || mode === 'staging') return;
  const found = columnOrderViolations(columns);
  if (found.length === 0) return;
  const message = `DataTable "${caption}": ${found.join('; ')}`;
  if (mode === 'test') throw new Error(message);
  reportError(new Error(message)); // development: seen in the console, and the table still draws
}

const BAR_WIDTHS: readonly NonNullable<SkeletonBarProps['width']>[] = ['70%', '45%', '60%', '35%', '80%'];
const INTERACTIVE = 'a, button, input, select, textarea, label, summary, [role="button"], [role="menuitem"], [role="checkbox"], [role="switch"], [role="combobox"], [tabindex]';

/** A click on a row's own space follows the row link; clicks on controls, modified clicks and text selections do not. */
function followRowLink(event: MouseEvent<HTMLTableRowElement>): void {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  // React bubbles a click through a portal: one inside a dialog or menu the row opened is not on the row
  if (!(event.target instanceof Element) || !event.currentTarget.contains(event.target)) return;
  // a control inside the row; one outside it is no business of the row's (the card's scroll area is a tab stop, `[tabindex]`, around the whole table)
  const control = event.target.closest(INTERACTIVE);
  if (control !== null && control !== event.currentTarget && event.currentTarget.contains(control)) return;
  if (event.currentTarget.ownerDocument.getSelection()?.toString()) return;
  event.currentTarget.querySelector<HTMLAnchorElement>('a[data-row-link]')?.click();
}

/**
 * A simple typed table: a native `<table>` with a caption, column headers and a row header per row.
 * Below 600 px each row becomes a stacked card and every cell shows its column's header as a label.
 * Roles are written out, because the stacked layout changes `display`, which can drop them.
 * Columns have a fixed layout, so loading, loaded and empty bodies keep the same column boxes.
 */
export function DataTable<T>({ caption, showCaption = false, columns, rows, rowKey, rowHref, loading = false, empty, density = 'regular', flush = false, truncate = true, sort, onSort, className }: DataTableProps<T>): ReactElement {
  const captionId = useId();
  const skeleton = useSkeleton(loading);
  // rows that arrive over the skeleton's boxes only fade in (Motion: data arriving); a table that was never loading draws its rows at once
  const [sawLoading, setSawLoading] = useState(loading);
  if (loading && !sawLoading) setSawLoading(true);
  const isEmpty = !loading && rows.length === 0;
  checkColumnOrder(caption, columns);

  const cellOf = (column: DataTableColumn<T>, index: number, content: ReactNode, tip?: string): ReactElement => {
    const shared = {
      className: styles.cell,
      'data-align': column.align ?? 'start',
      'data-header': column.hideHeader ? 'hidden' : 'shown',
      ...(tip === undefined || !truncate ? {} : { title: tip }),
    };
    const inner = (
      <>
        <span className={styles.cellLabel}>{column.header}</span>
        <div className={styles.content}>{content}</div>
      </>
    );
    return index === 0
      ? <th key={column.id} role="rowheader" scope="row" data-row-header="true" {...shared}>{inner}</th>
      : <td key={column.id} role="cell" {...shared}>{inner}</td>;
  };

  // with nothing to show the table is its ghost (O-02): the placeholder in this table's own columns and the line centred over it, as an empty card of a table is
  if (isEmpty && empty !== undefined) {
    return (
      <div
        className={cx(styles.root, className)}
        data-component="data-table"
        data-density={density}
        data-empty="true"
        role="group"
        aria-label={caption}
        {...(flush ? { 'data-flush': '' } : {})}
      >
        <div className={styles.emptyBox}>
          <EmptyBody kind="table" columns={columns} message={empty.message}>
            {empty.action}
          </EmptyBody>
        </div>
      </div>
    );
  }
  return (
    <div
      className={cx(styles.root, className)}
      data-component="data-table"
      data-density={density}
      {...(flush ? { 'data-flush': '' } : {})}
      {...(truncate ? { 'data-truncate': '' } : {})}
      {...skeleton}
      style={{ ...skeleton.style, '--columns': Math.max(1, columns.length) } as CSSProperties}
    >
      <table className={styles.table} role="table" aria-labelledby={captionId}>
        <caption id={captionId} className={styles.caption} data-shown={showCaption || undefined}>
          {showCaption ? caption : <VisuallyHidden elementType="span">{caption}</VisuallyHidden>}
        </caption>
        <thead className={styles.head} role="rowgroup">
          <tr role="row">
            {columns.map((column) => (
              <th
                key={column.id}
                role="columnheader"
                scope="col"
                className={styles.headCell}
                data-align={column.align ?? 'start'}
                {...(column.sortable ? { 'aria-sort': sort?.id === column.id ? sort.direction : 'none' } : {})}
                {...(column.width ? { style: { inlineSize: column.width } } : {})}
              >
                <span className={styles.headLabel}>
                  {column.hideHeader ? (
                    <VisuallyHidden elementType="span">{column.header}</VisuallyHidden>
                  ) : column.sortable ? (
                    <button type="button" className={styles.sortButton} onClick={() => onSort?.(column.id)}>
                      {column.header}
                      <span className={styles.sortMark} aria-hidden="true" data-direction={sort?.id === column.id ? sort.direction : undefined} />
                    </button>
                  ) : (
                    column.header
                  )}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {loading
            ? Array.from({ length: SKELETON_ROWS }, (_, r) => (
                <tr key={r} role="row" className={styles.row} data-loading="true">
                  {columns.map((column, c) => cellOf(column, c, <SkeletonBar width={BAR_WIDTHS[(r + c) % BAR_WIDTHS.length] ?? '60%'} />))}
                </tr>
              ))
            : null}
          {loading
            ? null
            : rows.map((row) => {
                const href = rowHref?.(row);
                return (
                  <tr key={rowKey(row)} role="row" className={styles.row} {...(sawLoading ? { 'data-motion': 'arrive' } : {})} {...(href ? { 'data-link': 'true', onClick: followRowLink } : {})}>
                    {columns.map((column, c) => {
                      const shown = column.cell(row);
                      const tip = column.title?.(row) ?? (typeof shown === 'string' ? shown : undefined);
                      return cellOf(
                        column,
                        c,
                        c === 0 && href ? (
                          <AriaLink href={href} className={cx(styles.rowLink)} data-row-link="true">{shown}</AriaLink>
                        ) : (
                          shown
                        ),
                        tip,
                      );
                    })}
                  </tr>
                );
              })}
        </tbody>
      </table>
    </div>
  );
}
