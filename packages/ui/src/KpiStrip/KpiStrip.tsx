import { Children, type ReactElement, type ReactNode, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link, VisuallyHidden } from 'react-aria-components';
import { Button } from '../Button/Button.tsx';
import { CountUp } from '../CountUp/CountUp.tsx';
import { cx } from '../cx.ts';
import { Delta, type DeltaProps } from '../Delta/Delta.tsx';
import { Icon } from '../Icon/Icon.tsx';
import { InfoTip } from '../InfoTip/InfoTip.tsx';
import { ProgressBar, type ProgressTone } from '../ProgressBar/ProgressBar.tsx';
import { ScrollArea } from '../ScrollArea/ScrollArea.tsx';
import { SkeletonBar, useSkeleton } from '../Skeleton/Skeleton.tsx';
import { Sparkline, type SparklineTone } from '../Sparkline/Sparkline.tsx';
import '../motion.css';
import styles from './KpiStrip.module.css';

/** The colour of a figure's big value and its unit; nothing else in the tile takes it. None is the neutral ink. */
export type KpiTone = 'positive' | 'warning' | 'danger' | 'waiting';

export interface KpiStripProps {
  /** The figures: `KpiStripItem`s (not a Fragment), at most 4 across; more than four scroll sideways, see below. */
  children: ReactNode;
  className?: string;
  'aria-label'?: string;
}

/** More tiles than this, and the strip scrolls sideways instead of making the tiles narrower (ui-standards 4, "Component anatomy"). */
export const KPI_STRIP_MAX = 4;
const NARROW_QUERY = '(max-width: 599.98px)';

/** Whether the window is narrower than 600 px, kept current. Where the browser can't say, it is not. */
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(NARROW_QUERY).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia(NARROW_QUERY);
    const sync = (): void => setNarrow(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  return narrow;
}

/** The strip's own words for its arrows and its scroll region. */
export const KPI_STRIP_LABELS = { region: 'Key figures', previous: 'Show previous figures', next: 'Show next figures' } as const;

/**
 * The headline figures of a page: 3 or 4 separate white tiles side by side, each a small label over a large number with its
 * change and one line of context under it. A tile only reads (and links): it is never selected and never filters anything.
 * Below 1024 px the tiles sit two across and wrap.
 *
 * More than four tiles, or any number on a phone (below 600 px), scroll sideways in a ScrollArea instead: a tile never gets narrower
 * than `--layout-kpi-min` (280). Previous and next arrow buttons sit in a row above the tiles, at its end, each shown while there are
 * more figures that way; the row keeps its height, so they appearing moves nothing.
 *
 * Usage: `<KpiStrip><KpiStripItem label="Goals" value={12} delta={{ value: 3, unit: 'pts', period: 'vs last quarter' }} /> ...</KpiStrip>`
 */
export function KpiStrip({ children, className, 'aria-label': label }: KpiStripProps): ReactElement {
  const count = Children.toArray(children).length;
  const narrow = useNarrow();
  if (count > KPI_STRIP_MAX || narrow) return <ScrollingStrip label={label} className={className} count={count}>{children}</ScrollingStrip>;
  return (
    <div className={cx(styles.root, className)} data-component="kpi-strip" {...(label ? { role: 'group', 'aria-label': label } : {})}>
      {children}
    </div>
  );
}

interface ScrollingStripProps {
  children: ReactNode;
  className: string | undefined;
  label: string | undefined;
  count: number;
}

/** The sideways strip: the tiles in a horizontal ScrollArea, with an arrow at each edge that has more beyond it. */
function ScrollingStrip({ children, className, label, count }: ScrollingStripProps): ReactElement {
  const view = useRef<HTMLDivElement | null>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  const read = useCallback((): void => {
    const node = view.current;
    if (node === null) return;
    const start = Math.abs(node.scrollLeft) > 1;
    const end = Math.abs(node.scrollLeft) + node.clientWidth < node.scrollWidth - 1;
    setEdges((was) => (was.start === start && was.end === end ? was : { start, end }));
  }, []);
  useLayoutEffect(() => {
    const node = view.current;
    if (node === null) return undefined;
    read();
    node.addEventListener('scroll', read, { passive: true });
    if (typeof ResizeObserver === 'undefined') return () => node.removeEventListener('scroll', read);
    const observer = new ResizeObserver(read);
    observer.observe(node);
    for (const child of Array.from(node.children)) observer.observe(child);
    return () => {
      node.removeEventListener('scroll', read);
      observer.disconnect();
    };
  }, [read, children]);
  /** One tile and its gap at a time, so a figure is never left cut in half; at once under reduced motion. */
  const step = (direction: 1 | -1): void => {
    const node = view.current;
    const tile = node?.querySelector<HTMLElement>('[data-component="kpi-strip-item"]');
    if (node === null || tile === null || tile === undefined) return;
    const gap = Number.parseFloat(getComputedStyle(tile.parentElement ?? tile).columnGap) || 0;
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    node.scrollBy({ left: direction * (tile.getBoundingClientRect().width + gap), behavior: reduced ? 'auto' : 'smooth' });
  };
  return (
    <div className={cx(styles.scroller, className)} data-component="kpi-strip" data-scrolling="" role="group" aria-label={label ?? KPI_STRIP_LABELS.region}>
      {/* the arrows sit in a row of their own above the tiles, at the end: they cover no figure, and their room is held while one is not needed */}
      <div className={styles.arrows}>
        {edges.start ? (
          <Button variant="secondary" size="sm" shape="icon" aria-label={KPI_STRIP_LABELS.previous} onPress={() => step(-1)}>
            <Icon name="chevron" direction="left" />
          </Button>
        ) : (
          <span className={styles.arrowRoom} aria-hidden="true" />
        )}
        {edges.end ? (
          <Button variant="secondary" size="sm" shape="icon" aria-label={KPI_STRIP_LABELS.next} onPress={() => step(1)}>
            <Icon name="chevron" direction="right" />
          </Button>
        ) : (
          <span className={styles.arrowRoom} aria-hidden="true" />
        )}
      </div>
      <ScrollArea axis="x" aria-label={label ?? KPI_STRIP_LABELS.region} viewRef={view} surface="subtle">
        <div className={styles.track} data-count={count}>
          {children}
        </div>
      </ScrollArea>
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
  /** A short unit after the figure ("%", "of 12"). "of 0" is not drawn: a count out of nothing is the count alone. */
  unit?: string;
  /** The change and one short line of context, under the figure: a Delta, a target, a pace, or "No earlier period" in words. Leave it out when `delta` draws the change. */
  helper?: ReactNode;
  /**
   * The change against the last period, drawn as a Delta chip with its comparison text ("vs last quarter"). The chip is coloured by
   * meaning, not by direction: `goodDirection` says which way is good news (see below).
   */
  delta?: Pick<DeltaProps, 'value' | 'unit' | 'period' | 'format'> | undefined;
  /**
   * Which way of `delta` is good news: `up` (default: a rise is green, a fall red), `down` (overdue items: a fall is green, a rise
   * red) or `none` (no judgement: neutral). The chip is neutral for no change. Test: KpiStrip.test.ts.
   */
  goodDirection?: DeltaProps['goodDirection'];
  /** The definition of the figure, in an info icon after the label: its tooltip holds it (hover, keyboard focus or a press). */
  info?: string | undefined;
  /**
   * The colour of the figure and its unit, from its state (green on track, amber at risk or due, purple waiting, red off track or
   * overdue); left out, the neutral ink. A word unit ("goals") takes it with the figure. The label, the "of 6", the Delta and the line below stay neutral.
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

/** A sparkline takes its tile's status colour, as the value and the delta do; a tile with no status (neutral, waiting) keeps the accent. */
export function sparkTone(tone: KpiTone | 'neutral' | undefined): SparklineTone {
  return tone === 'positive' || tone === 'warning' || tone === 'danger' ? tone : 'accent';
}

/** A unit that says how much there is in all ('of 12') stays neutral; a unit of the value itself ('%', 'goals', 'people') is the value's colour. */
const OF_TOTAL = /^of\s/i;

/** The one unit that is never drawn: a count out of a total of zero ("3 of 0") reads as the count alone. */
const NO_TOTAL_UNIT = 'of 0';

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
  const { label, value, countUp = false, unit, helper, delta, goodDirection = 'up', info, tone = 'neutral', trend, trendLabel, columns, meter, href, linkText, loading = false } = props;
  const labelId = useId();
  const figureId = useId();
  const skeleton = useSkeleton(loading);
  const link = href !== undefined && !loading;
  // a safety net only: a count out of nothing shows the count alone, so "of 0" is never drawn (ui-standards 4); screens must not pass it
  const shownUnit = unit === NO_TOTAL_UNIT ? undefined : unit;
  const hasChart = trend !== undefined || columns !== undefined;

  const body = (
    <>
      <span className={styles.top}>
        <span className={styles.labelLine}>
          <span className={styles.label} id={labelId}>
            {label}
          </span>
          {info ? <span className={styles.info}><InfoTip label={`About ${label}`}>{info}</InfoTip></span> : null}
        </span>
        {hasChart ? (
          <span className={styles.chart} aria-hidden={loading || (trend?.length ?? columns?.length ?? 0) < 2 || undefined}>
            {loading ? null : columns !== undefined ? (
              columns.length >= 2 ? <MiniColumns values={columns} label={trendLabel ?? label} /> : null
            ) : trend !== undefined ? (
              <Sparkline values={trend} label={trendLabel ?? label} tone={sparkTone(tone)} />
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
              {shownUnit ? <span className={styles.unit} {...(shownUnit.startsWith('%') ? { 'data-flush': '' } : {})} {...(OF_TOTAL.test(shownUnit) ? {} : { 'data-ink': '' })}>{shownUnit}</span> : null}
            </>
          )}
        </span>
      </span>
      <span className={styles.foot}>
        <span className={styles.helper}>
          {loading ? (
            helper === undefined && delta === undefined ? null : <SkeletonBar width="100%" />
          ) : delta !== undefined ? (
            <Delta value={delta.value} goodDirection={goodDirection} {...(delta.unit === undefined ? {} : { unit: delta.unit })} {...(delta.period === undefined ? {} : { period: delta.period })} {...(delta.format === undefined ? {} : { format: delta.format })} />
          ) : (
            helper
          )}
        </span>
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
