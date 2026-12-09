import { type ReactElement, type ReactNode, useId } from 'react';
import { CountUp } from '../CountUp/CountUp.tsx';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import { SkeletonBar, useSkeleton } from '../Skeleton/Skeleton.tsx';
import styles from './StatTile.module.css';

export type StatTone = 'neutral' | 'positive' | 'warning' | 'danger';

export interface StatTileProps {
  /** What is counted ("Goals on track"). Shown above the figure and read with it. */
  label: string;
  /** The figure, already formatted. Tabular numerals in a reserved box, so a new value moves nothing. */
  value: ReactNode;
  /**
   * Count up to a numeric `value` from where the figure was (from 0 when the tile first shows it), in about 400 ms, with
   * the final figure read from the start and no motion under reduced motion. `true` formats whole numbers for en-IN;
   * pass Intl options for another format ({ maximumFractionDigits: 1 }). Ignored while `value` is not a number.
   */
  countUp?: boolean | Intl.NumberFormatOptions;
  /** A short unit after the figure ("%", "of 12"). */
  unit?: string;
  /**
   * One line under the figure: a trend in words or a short explanation. Its line is reserved whenever
   * the prop is passed, even as an empty string, so pass '' while the text is not known yet.
   */
  helper?: ReactNode;
  /** A direction shape before the helper text. The words still say it (never the shape alone). */
  trend?: 'up' | 'down' | 'flat';
  /**
   * Colours the helper line. neutral by default. Not the status colour of the figure: that is KpiStripItem's `tone`, which colours only
   * the big value and its percent sign (ui-standards 4, "Status numbers carry their status colour").
   */
  tone?: StatTone;
  /** While the figure is loading: the label stays, bars stand in for the figure and the helper. */
  loading?: boolean;
  /** card (default): its own bordered surface. none: for a tile inside a Card. */
  surface?: 'card' | 'none';
  className?: string;
}

/**
 * For a page's headline figures use `KpiStrip` and `KpiStripItem`, which replace this tile: they carry the status tone on the value, the
 * delta coloured by meaning (`goodDirection`), a trend, an info icon and the sideways scroll. StatTile stays for a plain figure inside a
 * card (`surface="none"`) and is not given the KPI `tone`; a screen that needs the coloured value moves to KpiStripItem.
 *
 * One figure with its label. Fixed geometry: the label, figure and helper lines each keep one line
 * at least, loading or not, and the figure has a minimum width in tabular numerals.
 */
export function StatTile({ label, value, countUp = false, unit, helper, trend, tone = 'neutral', loading = false, surface = 'card', className }: StatTileProps): ReactElement {
  const labelId = useId();
  const skeleton = useSkeleton(loading);
  return (
    <div
      className={cx(styles.root, className)}
      data-component="stat-tile"
      data-surface={surface}
      data-tone={tone}
      role="group"
      aria-labelledby={labelId}
      {...skeleton}
    >
      <p className={styles.label} id={labelId}>{label}</p>
      <p className={styles.figure}>
        {loading ? <SkeletonBar width="40%" /> : (
          <>
            <span className={styles.value}>
              {countUp && typeof value === 'number' ? <CountUp value={value} {...(typeof countUp === 'object' ? { format: countUp } : {})} /> : value}
            </span>
            {unit ? <span className={styles.unit} {...(unit.startsWith('%') ? { 'data-flush': '' } : {})}>{unit}</span> : null}
          </>
        )}
      </p>
      {helper === undefined ? null : (
        <p className={styles.helper}>
          {loading ? <SkeletonBar width="70%" /> : (
            <>
              {trend ? <Icon name={trend === 'flat' ? 'dash' : 'chevron'} size="sm" {...(trend === 'flat' ? {} : { direction: trend })} /> : null}
              <span>{helper}</span>
            </>
          )}
        </p>
      )}
    </div>
  );
}
