import { type CSSProperties, type MouseEvent, type ReactElement, type ReactNode, useId } from 'react';
import { Link as AriaLink, VisuallyHidden } from 'react-aria-components';
import { cx } from '../cx.ts';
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
  /** Shown in the body when there are no rows and it is not loading (an EmptyState). */
  empty?: ReactNode;
  /** regular: 40 px rows (default). compact: 32 px. control: 48 px, for rows that hold a control. */
  density?: 'regular' | 'compact' | 'control';
  className?: string;
}

const BAR_WIDTHS: readonly NonNullable<SkeletonBarProps['width']>[] = ['70%', '45%', '60%', '35%', '80%'];
const INTERACTIVE = 'a, button, input, select, textarea, label, summary, [role="button"], [role="menuitem"], [role="checkbox"], [role="switch"], [role="combobox"], [tabindex]';

/** A click on a row's own space follows the row link; clicks on controls, modified clicks and text selections do not. */
function followRowLink(event: MouseEvent<HTMLTableRowElement>): void {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  // React bubbles a click through a portal: one inside a dialog or menu the row opened is not on the row
  if (!(event.target instanceof Element) || !event.currentTarget.contains(event.target) || event.target.closest(INTERACTIVE)) return;
  if (event.currentTarget.ownerDocument.getSelection()?.toString()) return;
  event.currentTarget.querySelector<HTMLAnchorElement>('a[data-row-link]')?.click();
}

/**
 * A simple typed table: a native `<table>` with a caption, column headers and a row header per row.
 * Below 600 px each row becomes a stacked card and every cell shows its column's header as a label.
 * Roles are written out, because the stacked layout changes `display`, which can drop them.
 * Columns have a fixed layout, so loading, loaded and empty bodies keep the same column boxes.
 */
export function DataTable<T>({ caption, showCaption = false, columns, rows, rowKey, rowHref, loading = false, empty, density = 'regular', className }: DataTableProps<T>): ReactElement {
  const captionId = useId();
  const skeleton = useSkeleton(loading);
  const isEmpty = !loading && rows.length === 0;

  const cellOf = (column: DataTableColumn<T>, index: number, content: ReactNode): ReactElement => {
    const shared = {
      className: styles.cell,
      'data-align': column.align ?? 'start',
      'data-header': column.hideHeader ? 'hidden' : 'shown',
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

  return (
    <div
      className={cx(styles.root, className)}
      data-component="data-table"
      data-density={density}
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
                {...(column.width ? { style: { inlineSize: column.width } } : {})}
              >
                {column.hideHeader ? <VisuallyHidden elementType="span">{column.header}</VisuallyHidden> : column.header}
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
          {isEmpty && empty !== undefined ? (
            <tr role="row" className={styles.row} data-empty="true">
              <td role="cell" colSpan={columns.length} className={styles.emptyCell}>
                <div className={styles.emptyBox}>{empty}</div>
              </td>
            </tr>
          ) : null}
          {loading
            ? null
            : rows.map((row) => {
                const href = rowHref?.(row);
                return (
                  <tr key={rowKey(row)} role="row" className={styles.row} {...(href ? { 'data-link': 'true', onClick: followRowLink } : {})}>
                    {columns.map((column, c) =>
                      cellOf(
                        column,
                        c,
                        c === 0 && href
                          ? <AriaLink href={href} className={cx(styles.rowLink)} data-row-link="true">{column.cell(row)}</AriaLink>
                          : column.cell(row),
                      ),
                    )}
                  </tr>
                );
              })}
        </tbody>
      </table>
    </div>
  );
}
