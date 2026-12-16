import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { cx } from '../cx.ts';
import styles from './Placeholder.module.css';

/** What the empty body stands in for: a chart type, a list's rows, a table, or a KPI tile's figure. */

/** The ghost's curve, in a 100 × 40 box stretched to the plot: it rises gently and dips once, like most progress lines. */
const WAVE = 'M0 32 C 12 30, 20 24, 32 25 S 52 15, 64 17 S 86 9, 100 7';
export type PlaceholderKind = 'area' | 'line' | 'bar' | 'column' | 'gauge' | 'donut' | 'rows' | 'table' | 'kpi';

/** One column of the table a `table` placeholder stands in for: `DataTable`'s own columns are accepted as they are. */
export interface PlaceholderColumn {
  /** end for numbers and row actions, as the column's cells are. Default start. */
  align?: 'start' | 'end' | undefined;
  /** The column's CSS width, as the table has it: a percentage shares the row in proportion; anything else takes an equal share. */
  width?: string | undefined;
}

/**
 * What an empty body stands for. There is no default kind: a card that leaves it out would draw some other card's ghost (O-20), so the
 * kind is always chosen. A table is drawn in the table's own columns, so the ghost's cells line up with the real ones.
 */
export type PlaceholderSpec = { kind: Exclude<PlaceholderKind, 'table'> } | { kind: 'table'; columns: readonly PlaceholderColumn[] };

export type PlaceholderProps = PlaceholderSpec & {
  className?: string | undefined;
  /** A button goes under the line: the empty band, and the clear centre, are as tall as the line and the button. */
  withAction?: boolean | undefined;
};

const ROWS = 3;
/** The row the line sits in: the middle one, so the three rows are around the body's centre, where the line is centred. */
const BAND = 1;
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

/** The row's tracks: a column's percentage is its share, so the ghost's columns are in the table's proportions. */
function tracksOf(columns: readonly PlaceholderColumn[]): string {
  return columns.map((column) => `minmax(0, ${/^\d+(\.\d+)?%$/.test(column.width ?? '') ? parseFloat(column.width ?? '') : 10}fr)`).join(' ');
}

/**
 * The static stand-in an empty card holds its space with (ui-standards 4, Empty card): a faint ghost of what will appear. A chart
 * is dashed gridlines and one flat grey shape; a list or table is three outlined rows; a KPI tile is "—". No digits, names or
 * dates; neutral grey, never a status or series colour; it never moves and is hidden from screen readers. It is outlined and
 * dashed where the loading skeleton (`SkeletonBar`) is a flat fill, so the two never read alike. Fill a positioned box with it.
 */
export function Placeholder(props: PlaceholderProps): ReactElement {
  const { kind, className, withAction = false } = props;
  const columns = props.kind === 'table' ? props.columns : [];
  return (
    <div className={cx(styles.root, className)} data-component="placeholder" data-kind={kind} {...(withAction ? { 'data-action': '' } : {})} aria-hidden="true">
      {kind === 'table' ? (
        <div className={styles.rows} data-part="table" style={{ '--tracks': tracksOf(columns) } as CSSProperties}>
          <span className={styles.head} data-part="head">
            {columns.map((column, c) => (
              <span key={c} className={styles.stub} data-align={column.align ?? 'start'} />
            ))}
          </span>
          {range(ROWS).map((r) => (
            <span key={r} className={styles.row} data-part="row" {...(r === BAND ? { 'data-band': '' } : {})}>
              {r === BAND ? null : columns.map((column, c) => <span key={c} className={styles.cell} data-align={column.align ?? 'start'} />)}
            </span>
          ))}
        </div>
      ) : kind === 'rows' ? (
        <div className={styles.rows}>
          {range(ROWS).map((r) => (
            <span key={r} className={styles.row} data-part="row" {...(r === BAND ? { 'data-band': '' } : {})}>
              {r === BAND ? null : (
                <>
                  <span className={styles.dot} />
                  <span className={styles.cell} />
                </>
              )}
            </span>
          ))}
        </div>
      ) : kind === 'kpi' ? (
        <span className={styles.dash}>—</span>
      ) : kind === 'gauge' ? (
        <span className={styles.gauge} />
      ) : kind === 'donut' ? (
        <span className={styles.donut} />
      ) : (
        <>
          <span className={styles.lines}>
            {range(4).map((i) => (
              <span key={i} className={styles.gridline} data-part="gridline" />
            ))}
          </span>
          {kind === 'area' || kind === 'line' ? (
            // a soft rising wave: the shape of a chart to come, with no axis, no value and no point anyone could read as data
            <span className={styles.wave}>
              <svg viewBox="0 0 100 40" preserveAspectRatio="none" focusable="false">
                {kind === 'area' ? <path className={styles.waveFill} d={`${WAVE} L100 40 L0 40 Z`} /> : null}
                <path className={styles.waveLine} d={WAVE} />
              </svg>
            </span>
          ) : null}
          {kind === 'column' ? (
            <span className={styles.columns}>
              {range(6).map((i) => (
                <span key={i} className={styles.column} />
              ))}
            </span>
          ) : null}
          {kind === 'bar' ? (
            <span className={styles.bars}>
              {range(4).map((i) => (
                <span key={i} className={styles.barRow} />
              ))}
            </span>
          ) : null}
        </>
      )}
    </div>
  );
}

export type EmptyBodyProps = PlaceholderSpec & {
  /** The one muted line over the placeholder: what will show here. Centred at every width. */
  message: string;
  /** Under the line: at most one button, when the person can fix it. */
  children?: ReactNode;
  className?: string | undefined;
  /** Keep the box this tall (a chart's own height), when the parent does not set one. */
  minBlockSize?: number;
};

/**
 * A box that fills its parent: the placeholder behind, the one muted line and an optional button centred over it. One rule places them at every
 * height: the line is at the box's centre and nothing is drawn there. A list's or table's middle row is empty for it (its band), a chart's
 * shape keeps to the lower part of the plot and its gridlines leave the middle clear, a gauge's arc sits above it. The line has no box of its
 * own, so no part of the placeholder is ever cut.
 */
export function EmptyBody(props: EmptyBodyProps): ReactElement {
  const { message, children, className, minBlockSize } = props;
  const withAction = children !== undefined && children !== null && children !== false;
  return (
    <div
      className={cx(styles.body, className)}
      data-component="empty-body"
      data-kind={props.kind}
      {...(minBlockSize === undefined ? {} : { style: { minBlockSize } })}
    >
      {props.kind === 'table' ? <Placeholder kind="table" columns={props.columns} withAction={withAction} /> : <Placeholder kind={props.kind} withAction={withAction} />}
      <div className={styles.over}>
        <p className={styles.message}>{message}</p>
        {children}
      </div>
    </div>
  );
}
