import { type CSSProperties, type ReactElement, type ReactNode, useId } from 'react';
import { Link, VisuallyHidden } from 'react-aria-components';
import { CountUp } from '../CountUp/CountUp.tsx';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import { ProgressBar, type ProgressTone } from '../ProgressBar/ProgressBar.tsx';
import { SkeletonBar, useSkeleton } from '../Skeleton/Skeleton.tsx';
import { Sparkline } from '../Sparkline/Sparkline.tsx';
import '../motion.css';
import styles from './KpiStrip.module.css';

/** The colour of a figure's big value and its unit; nothing else in the tile takes it. None is the neutral ink. */
export type KpiTone = 'positive' | 'warning' | 'danger' | 'waiting';

export interface KpiStripProps {
  /** The figures: `KpiStripItem`s, at most 4 (more scroll sideways, see DESIGN.md). */
  children: ReactNode;
  className?: string;
  'aria-label'?: string;
}

/**
 * The headline figures of a page: 3 or 4 separate white tiles side by side, each a small label over a large number with its
 * change and one line of context under it. A tile only reads (and links): it is never selected and never filters anything.
 * Below 1024 px the tiles sit two across and wrap.
 */
export function KpiStrip({ children, className, 'aria-label': label }: KpiStripProps): ReactElement {
  return (
    <div className={cx(styles.root, className)} data-component="kpi-strip" {...(label ? { role: 'group', 'aria-label': label } : {})}>
      {children}
    </div>
  );
}

export interface KpiStripItemProps {
  /** What is counted ("Goals on track"). Small and quiet, above the figure, and read with it. */
  label: string;
  /** The figure, already formatted. Tabular numerals, so a new value moves nothing. */
  value: ReactNode;
  /** Count up to a numeric `value` (see StatTile's `countUp`). */
  countUp?: boolean | Intl.NumberFormatOptions;
  /** A short unit after the figure ("%", "of 12"). */
  unit?: string;
  /** The change and one short line of context, under the figure: a Delta, a target, a pace, or "No earlier period" in words. */
  helper?: ReactNode;
  /**
   * The colour of the figure and its unit, from its state (green on track, amber at risk or due, purple waiting, red off track or
   * overdue); left out, the neutral ink. The label, the "of 6", the Delta and the line below stay neutral.
   */
  tone?: KpiTone | 'neutral' | undefined;
  /** Values for a small trend line at the end of the label's row; an empty list keeps its box while there is no history. */
  trend?: readonly number[] | undefined;
  trendLabel?: string;
  /** Values for a few small columns instead of a line (a count by month); the last is the current one. */
  columns?: readonly number[] | undefined;
  /** A thin bar along the bottom edge, for a share of something (average progress): named, in a tone. */
  meter?: { value: number; label: string; tone?: ProgressTone } | undefined;
  /** Where the records behind the figure are: the whole figure is the link. A figure with nothing behind it leaves both out. */
  href?: string | undefined;
  /** What the link says to a screen reader ("Show goals at risk"); the label by default. It is not drawn. */
  linkText?: string | undefined;
  /** While the figure is loading: the label stays, and bars stand in for the figure and the comparison. */
  loading?: boolean;
}

const COLUMN_W = 6;
const COLUMN_GAP = 4;
const COLUMN_H = 24;

/** A few small columns, the last one solid: pure SVG in a fixed box, an image with a name and its figures in words. */
function MiniColumns({ values, label }: { values: readonly number[]; label: string }): ReactElement {
  const peak = Math.max(1, ...values);
  const width = values.length * COLUMN_W + Math.max(0, values.length - 1) * COLUMN_GAP;
  return (
    <svg className={styles.columns} viewBox={`0 0 ${width} ${COLUMN_H}`} role="img" aria-label={label} focusable="false">
      <desc>{`${values.length} values, the last ${values[values.length - 1] ?? 0}.`}</desc>
      {values.map((v, i) => {
        const h = Math.max(2, Math.round((v / peak) * COLUMN_H));
        return (
          <rect
            key={i}
            className={i === values.length - 1 ? styles.columnNow : styles.column}
            data-motion="grow"
            style={{ '--index': i } as CSSProperties}
            x={i * (COLUMN_W + COLUMN_GAP)}
            y={COLUMN_H - h}
            width={COLUMN_W}
            height={h}
            rx={1.5}
          />
        );
      })}
    </svg>
  );
}

/** One figure of a `KpiStrip`. Its box is the same loading or loaded: the label, the figure's line and the line of context are held. */
export function KpiStripItem(props: KpiStripItemProps): ReactElement {
  const { label, value, countUp = false, unit, helper, tone = 'neutral', trend, trendLabel, columns, meter, href, linkText, loading = false } = props;
  const labelId = useId();
  const figureId = useId();
  const skeleton = useSkeleton(loading);
  const link = href !== undefined && !loading;
  const hasChart = trend !== undefined || columns !== undefined;

  const body = (
    <>
      <span className={styles.top}>
        <span className={styles.label} id={labelId}>
          {label}
        </span>
        {hasChart ? (
          <span className={styles.chart} aria-hidden={loading || (trend?.length ?? columns?.length ?? 0) < 2 || undefined}>
            {loading ? null : columns !== undefined ? (
              columns.length >= 2 ? <MiniColumns values={columns} label={trendLabel ?? label} /> : null
            ) : trend !== undefined ? (
              <Sparkline values={trend} label={trendLabel ?? label} />
            ) : null}
          </span>
        ) : null}
      </span>
      <span className={styles.line}>
        <span className={styles.figure} id={figureId}>
          {loading ? (
            <SkeletonBar width="100%" />
          ) : (
            <>
              <span className={styles.value}>
                {countUp && typeof value === 'number' ? <CountUp value={value} {...(typeof countUp === 'object' ? { format: countUp } : {})} /> : value}
              </span>
              {unit ? <span className={styles.unit} {...(unit.startsWith('%') ? { 'data-flush': '' } : {})}>{unit}</span> : null}
            </>
          )}
        </span>
      </span>
      <span className={styles.foot}>
        <span className={styles.helper}>{helper === undefined ? null : loading ? <SkeletonBar width="100%" /> : helper}</span>
        {meter === undefined || loading ? null : (
          <span className={styles.meter}>
            <ProgressBar label={meter.label} value={meter.value} hideLabel hideValue size="sm" tone={meter.tone ?? 'accent'} />
          </span>
        )}
      </span>
    </>
  );

  return (
    <div
      className={styles.item}
      data-component="kpi-strip-item"
      data-tone={tone === 'neutral' ? undefined : tone}
      data-link={link ? '' : undefined}
      data-meter={meter === undefined ? undefined : ''}
      role="group"
      aria-labelledby={labelId}
      {...skeleton}
    >
      {body}
      {link ? (
        <Link href={href} className={cx(styles.cover)} aria-describedby={`${labelId} ${figureId}`}>
          <VisuallyHidden elementType="span">{linkText ?? label}</VisuallyHidden>
          <span className={styles.go} aria-hidden="true">
            <Icon name="chevron" size="sm" direction="right" />
          </span>
        </Link>
      ) : null}
    </div>
  );
}
