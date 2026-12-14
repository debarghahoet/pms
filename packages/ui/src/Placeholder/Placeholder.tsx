import type { ReactElement, ReactNode } from 'react';
import { cx } from '../cx.ts';
import styles from './Placeholder.module.css';

/** What the empty body stands in for: a chart type, a list's rows, a table, or a KPI tile's figure. */

/** The ghost's curve, in a 100 × 40 box stretched to the plot: it rises gently and dips once, like most progress lines. */
const WAVE = 'M0 32 C 12 30, 20 24, 32 25 S 52 15, 64 17 S 86 9, 100 7';
export type PlaceholderKind = 'area' | 'line' | 'bar' | 'column' | 'gauge' | 'donut' | 'rows' | 'table' | 'kpi';

export interface PlaceholderProps {
  kind: PlaceholderKind;
  className?: string | undefined;
}

const ROWS = 3;
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

/**
 * The static stand-in an empty card holds its space with (ui-standards 4, Empty card): a faint ghost of what will appear. A chart
 * is dashed gridlines and one flat grey shape; a list or table is three outlined rows; a KPI tile is "—". No digits, names or
 * dates; neutral grey, never a status or series colour; it never moves and is hidden from screen readers. It is outlined and
 * dashed where the loading skeleton (`SkeletonBar`) is a flat fill, so the two never read alike. Fill a positioned box with it.
 */
export function Placeholder({ kind, className }: PlaceholderProps): ReactElement {
  return (
    <div className={cx(styles.root, className)} data-component="placeholder" data-kind={kind} aria-hidden="true">
      {kind === 'rows' || kind === 'table' ? (
        <div className={styles.rows}>
          {kind === 'table' ? <span className={styles.head} data-part="head" /> : null}
          {range(ROWS).map((r) => (
            <span key={r} className={styles.row} data-part="row">
              {kind === 'rows' ? <span className={styles.dot} /> : null}
              <span className={styles.cell} />
              {kind === 'table' ? <span className={styles.cell} /> : null}
              {kind === 'table' ? <span className={styles.cell} /> : null}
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
              {range(ROWS).map((i) => (
                <span key={i} className={styles.barRow} />
              ))}
            </span>
          ) : null}
        </>
      )}
    </div>
  );
}

export interface EmptyBodyProps {
  kind: PlaceholderKind;
  /** The one muted line over the placeholder: what will show here. Centred at every width. */
  message: string;
  /** Under the line: at most one button, when the person can fix it. */
  children?: ReactNode;
  className?: string | undefined;
  /** Keep the box this tall (a chart's own height), when the parent does not set one. */
  minBlockSize?: number;
}

/** A box that fills its parent: the placeholder behind, the one muted line and an optional button centred over it. */
export function EmptyBody({ kind, message, children, className, minBlockSize }: EmptyBodyProps): ReactElement {
  return (
    <div className={cx(styles.body, className)} data-component="empty-body" data-kind={kind} {...(minBlockSize === undefined ? {} : { style: { minBlockSize } })}>
      <Placeholder kind={kind} />
      <div className={styles.over}>
        <p className={styles.message}>{message}</p>
        {children}
      </div>
    </div>
  );
}
