import { type CSSProperties, Fragment, type KeyboardEvent, type PointerEvent, type ReactElement, useId, useState } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { Callout } from '../Callout/Callout.tsx';
import { clampCallout, columnPath, niceTicks } from '../chartMath.ts';
import { cx } from '../cx.ts';
import { useElementWidth } from '../useElementWidth.ts';
import '../motion.css';
import styles from './ColumnChart.module.css';
import { EmptyBody } from '../Placeholder/Placeholder.tsx';

export interface ColumnChartProps {
  /** Names the chart for assistive tech and as its heading in the page ("Target achievement by month"). */
  label: string;
  /** The chart in plain words, read with the name. By default the current column and the reference line. */
  summary?: string;
  /** The x labels, one per column ("Jul"). */
  categories: readonly string[];
  /** The columns' full names for the callout and the summary, when the x labels are short ("Exceeds" for "Exceeds expectations"). */
  names?: readonly string[];
  /** One value per column; `null` is no data (a short empty stub). */
  values: readonly (number | null)[];
  /** The column that is the current one, solid at rest, with its callout: the last by default. `null`: none, so nothing is solid and no callout is drawn at rest (a figure the page already shows); the pointer and the arrow keys still show them. Hover and the keyboard move the solid one. */
  current?: number | null;
  /** A dashed line across the columns with its label ("Target 100%"). */
  reference?: { value: number; label: string };
  /** One dashed tick per column, level with a value of its own (the share a grade is expected for). */
  markers?: readonly (number | null)[];
  /** What a marker is, for the callout and the summary ("Expected"). */
  markerLabel?: string;
  /** A value in words ("62%"). Whole numbers by default. */
  format?: (value: number) => string;
  /** The top of the y scale; the next round number above the largest value (or the reference) by default. */
  max?: number;
  /** The chart's height in px, the x labels included. 232 by default. */
  height?: number;
  /** Shown instead of the chart when there is no value. */
  emptyText?: string;
  className?: string;
}

const PAD = { left: 44, right: 12, top: 36, bottom: 28 } as const;       // bottom: one line of x label; each further line adds LABEL_LINE
const defaultFormat = (v: number): string => `${Math.round(v)}`;
/** A callout is about this wide per character plus its padding, and needs this much room above a column (its height and the gap). */
const CHAR_W = 7;
/** The width of one character of an x label (12 px text), and the gap kept between two labels. */
const LABEL_CHAR_W = 6.5;
const LABEL_GAP = 6;

/** The most lines an x label wraps to, and one line's height (12 px text). */
export const LABEL_MAX_LINES = 2;
const LABEL_LINE = 16;

/**
 * The x labels as the columns' width allows (one label never touches the next): each label breaks at its spaces into up to two
 * centred lines of what fits the slot, and is never cut. Only when a single word is wider than the slot are labels thinned (every
 * second, third... one, whole); the full names stay in the callout and the summary. `rows` is the most lines any drawn label takes, so
 * the chart can reserve their room from the data alone.
 */
export function fitLabels(categories: readonly string[], slot: number): { labels: (string[] | null)[]; rows: number; thinned: boolean } {
  const room = Math.max(1, Math.floor((slot - LABEL_GAP) / LABEL_CHAR_W));
  const wrap = (label: string): string[] => {
    const words = label.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    for (const word of words) {
      const last = lines.length - 1;
      if (last >= 0 && (lines[last] as string).length + 1 + word.length <= room) lines[last] = `${lines[last]} ${word}`;
      else if (lines.length < LABEL_MAX_LINES) lines.push(word);
      else lines[last] = `${lines[last]} ${word}`;                // a third line is joined onto the second, never dropped
    }
    return lines.length > 0 ? lines : [label];
  };
  const wrapped = categories.map(wrap);
  const longestWord = Math.max(0, ...wrapped.flat().flatMap((line) => line.split(' ')).map((word) => word.length));
  const step = longestWord > room ? Math.ceil((longestWord * LABEL_CHAR_W + LABEL_GAP) / Math.max(1, slot)) : 1;
  const labels = wrapped.map((lines, i) => (i % step === 0 ? lines : null));
  return { labels, rows: Math.max(1, ...labels.map((lines) => lines?.length ?? 0)), thinned: step > 1 };
}
const CALLOUT_PAD = 28;
const CALLOUT_ROOM = 44;

/**
 * Columns with rounded tops, pure SVG. Columns at rest are pale with a diagonal hatch; the current one (or the one under the
 * pointer or the keyboard: focus the chart, then the arrow keys) is solid indigo with a dark callout above it saying its value.
 * A dashed line can mark a target or an average, with its label. Columns grow from the baseline by scale alone.
 */
export function ColumnChart(props: ColumnChartProps): ReactElement {
  const { label, summary, categories, names, values, current, reference, markers, markerLabel = 'Expected', format = defaultFormat, max, height = 232, emptyText = 'No data yet.', className } = props;
  const uid = useId().replace(/:/g, '');
  const [wrap, measured] = useElementWidth<HTMLDivElement>(480);
  const n = categories.length;
  const rest: number | null = current === null ? null : current ?? n - 1;
  const [hover, setHover] = useState<number | null>(null);
  const active = hover ?? rest;

  const real = values.filter((v): v is number => v !== null && Number.isFinite(v));
  const hasData = n > 0 && real.length > 0;
  const topValue = Math.max(1, ...real, reference?.value ?? 0, ...(markers ?? []).filter((m): m is number => m !== null));
  const top = max ?? Math.max(...niceTicks(topValue, 4));
  const ticks = niceTicks(top, 4).filter((t) => t <= top);
  const width = Math.max(measured, 200);
  const fitted = fitLabels(categories, (width - PAD.left - PAD.right) / Math.max(1, n));
  const bottom = PAD.bottom + (fitted.rows - 1) * LABEL_LINE;        // from the data and the width alone, never from hover: nothing moves
  const plot = { x: PAD.left, y: PAD.top, w: width - PAD.left - PAD.right, h: height - PAD.top - bottom };
  const band = n > 0 ? plot.w / n : plot.w;
  const barW = Math.min(44, band * 0.62);
  const xAt = (i: number): number => plot.x + band * (i + 0.5);
  const yAt = (v: number): number => plot.y + plot.h * (1 - Math.min(Math.max(v, 0), top) / top);

  const rootProps = { className: cx(styles.root, className), 'data-component': 'column-chart' } as const;
  if (!hasData) {
    return (
      <div {...rootProps} role="group" aria-label={label}>
        <EmptyBody kind="column" message={emptyText} minBlockSize={height} />
      </div>
    );
  }

  const move = (event: PointerEvent<SVGRectElement>): void => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width === 0) return;
    setHover(Math.min(n - 1, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * n))));
  };
  const key = (event: KeyboardEvent<HTMLDivElement>): void => {
    const next = event.key === 'ArrowRight' ? (active ?? -1) + 1 : event.key === 'ArrowLeft' ? (active ?? n) - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? n - 1 : null;
    if (event.key === 'Escape') setHover(null);
    if (next === null) return;
    event.preventDefault();
    setHover(Math.min(n - 1, Math.max(0, next)));
  };

  const valueText = (i: number): string => (values[i] == null ? 'No data' : format(values[i] as number));
  const callout = (i: number): string => {
    const m = markers?.[i];
    const name = names?.[i] ?? categories[i];
    return m == null ? `${name}: ${valueText(i)}` : `${name}: ${valueText(i)} (${markerLabel.toLowerCase()} ${format(m)})`;
  };
  const summaryAt = rest ?? n - 1;                                    // no resting column: the words still say the latest
  const autoSummary = `${names?.[summaryAt] ?? categories[summaryAt] ?? ''}: ${valueText(summaryAt)}.${reference ? ` ${reference.label}.` : ''}`;
  const hatch = `${uid}-hatch`;
  const x = xAt(active ?? 0);
  const vActive = active === null ? undefined : values[active];
  // the callout stays inside the plot (never over the y labels, never past the right edge): it leans in at the first and last column, its
  // pointer still on the bar, and wraps when it is wider than the plot
  const calloutW = Math.min((active === null ? 0 : callout(active).length) * CHAR_W + CALLOUT_PAD, plot.w);
  const place = clampCallout(x, calloutW, plot.x + plot.w, 0, plot.x);

  return (
    <div {...rootProps} role="group" aria-label={label} aria-describedby={`${uid}-d`} data-labels-thinned={fitted.thinned || undefined}>
      <VisuallyHidden elementType="span" id={`${uid}-d`}>{summary ?? autoSummary}</VisuallyHidden>
      <div
        ref={wrap}
        className={styles.frame}
        style={{ blockSize: height }}
        tabIndex={0}
        role="application"
        aria-roledescription="chart"
        aria-label={`${label}. Arrow keys move between columns.`}
        onKeyDown={key}
        onFocus={() => setHover((h) => h ?? rest)}
        onBlur={() => setHover(null)}
        onPointerLeave={() => setHover(null)}
      >
        <svg className={styles.svg} width={width} height={height} viewBox={`0 0 ${width} ${height}`} focusable="false" aria-hidden="true">
          <defs>
            <pattern id={hatch} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="7" height="7" className={styles.hatchBg} />
              <line x1="0" y1="0" x2="0" y2="7" strokeWidth="1.5" className={styles.hatchLine} />
            </pattern>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line className={styles.grid} x1={plot.x} x2={plot.x + plot.w} y1={yAt(t)} y2={yAt(t)} />
              <text className={styles.tick} x={plot.x - 8} y={yAt(t)} textAnchor="end" dominantBaseline="central">{format(t)}</text>
            </g>
          ))}
          {values.map((v, i) => {
            const h = v === null || !Number.isFinite(v) ? 2 : Math.max(2, plot.y + plot.h - yAt(v));
            const on = i === active;
            // a column that is not the current one is drawn in its pale fill, and its shape is read from a 1 px accent line just inside its edge (1.4.11,
            // 3:1): the line is a path of its own, half a px in, so the column's own box and the callout's place do not move. A column of 0 is a 2 px stub, outlined
            // too; only a column with no data (null) is a stub with no figure, and has no outline
            const outlined = !on && v !== null && Number.isFinite(v);
            return (
              <Fragment key={i}>
                <path
                  className={cx(styles.column, on && styles.columnOn)}
                  fill={on ? undefined : `url(#${hatch})`}
                  d={columnPath(xAt(i) - barW / 2, plot.y + plot.h - h, barW, h, 8)}
                />
                {outlined ? <path className={styles.outline} d={columnPath(xAt(i) - barW / 2 + 0.5, plot.y + plot.h - h + 0.5, barW - 1, h - 1, 7.5)} /> : null}
              </Fragment>
            );
          })}
          {markers?.map((m, i) =>
            m == null ? null : <line key={`m${i}`} className={styles.marker} x1={xAt(i) - barW / 2 - 6} x2={xAt(i) + barW / 2 + 6} y1={yAt(m)} y2={yAt(m)} />,
          )}
          {reference ? (
            <g>
              <line className={styles.reference} x1={plot.x} x2={plot.x + plot.w} y1={yAt(reference.value)} y2={yAt(reference.value)} />
              <text className={styles.referenceLabel} x={plot.x + 4} y={yAt(reference.value) - 6} textAnchor="start">{reference.label}</text>
            </g>
          ) : null}
          {fitted.labels.map((lines, i) => (lines === null ? null : (
            <text key={`${categories[i]}-${i}`} className={cx(styles.xLabel, i === active && styles.xLabelOn)} x={xAt(i)} y={plot.y + plot.h + 20} textAnchor="middle">
              {lines.map((line, k) => (
                <Fragment key={k}>
                  {/* the lines are separate chunks of text: a space of no width between them keeps the label reading as its words ("Needs improvement") where its text is
                      extracted, without moving a line (a space with width would shift the line it follows or leads) */}
                  {k === 0 ? null : <tspan fontSize={0} aria-hidden="true"> </tspan>}
                  <tspan x={xAt(i)} dy={k === 0 ? 0 : LABEL_LINE}>{line}</tspan>
                </Fragment>
              ))}
            </text>
          )))}
          <rect className={styles.hit} x={plot.x} y={0} width={plot.w} height={height} onPointerMove={move} onPointerDown={move} />
        </svg>
        {active === null || vActive === undefined ? null : (
          <div
            className={styles.callout}
            data-below={yAt(vActive ?? 0) < CALLOUT_ROOM ? '' : undefined}
            style={{ '--x': `${(place.centre / width) * 100}%`, '--y': `${(yAt(vActive ?? 0) / height) * 100}%`, '--w': `${calloutW}px` } as CSSProperties}
          >
            <Callout shift={place.shift}>{callout(active)}</Callout>
          </div>
        )}
      </div>
      <VisuallyHidden elementType="span" aria-live="polite">{hover === null ? '' : callout(hover)}</VisuallyHidden>
    </div>
  );
}
