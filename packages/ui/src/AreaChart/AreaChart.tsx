import { type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactElement, useId, useState } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { ChartTooltip } from '../ChartTooltip/ChartTooltip.tsx';
import { type Pt, columnPath, monotonePath, niceTicks } from '../chartMath.ts';
import { cx } from '../cx.ts';
import { useElementWidth } from '../useElementWidth.ts';
import '../motion.css';
import styles from './AreaChart.module.css';

export interface AreaSeries {
  id: string;
  /** The series' name, in the legend and the tooltip ("Mine", "My team"). */
  label: string;
  /** One value per category; `null` leaves a gap (nothing drawn, "No data" in the tooltip). */
  values: readonly (number | null)[];
  /** primary: indigo with a gradient fill under the line. secondary: a lighter mint line. */
  tone: 'primary' | 'secondary';
}

export interface AreaChartProps {
  /** Names the chart for assistive tech and as its heading in the page ("Goal progress over time"). */
  label: string;
  /** The chart in plain words, read with the name. By default the first and last values of each series. */
  summary?: string;
  /** The x labels, one per point ("2 Nov"). All are drawn, the active one stronger. */
  categories: readonly string[];
  /** Longer names for the tooltip's title ("Week of 2 Nov"); the categories by default. */
  titles?: readonly string[];
  /** The series, the primary first. */
  series: readonly AreaSeries[];
  /** area: smooth lines with a gradient under the first. columns: grouped columns, one per series. area by default. */
  kind?: 'area' | 'columns';
  /** The chart's height in px, the x labels included. 232 by default. */
  height?: number;
  /** The top of the y scale; the next round number above the largest value by default. */
  max?: number;
  /** A value in words ("62%"). Whole numbers by default. */
  format?: (value: number) => string;
  /** Shown instead of the chart when no series has a value. */
  emptyText?: string;
  className?: string;
}

const PAD = { left: 40, right: 12, top: 12, bottom: 28 } as const;
const DOT = 4.5;
/** A tooltip card: at least 128 wide, about this wide per character plus its 12 px padding and hairline, and this far from the crosshair. */
const TIP_MIN_W = 128;
const TIP_PAD = 28;
const TIP_CHAR_W = 7;
const TIP_GAP = 12;
const defaultFormat = (v: number): string => `${Math.round(v)}`;

/**
 * Smooth lines over time, pure SVG: the first series a deep indigo line with a gradient under it, the second a lighter mint
 * line; muted y labels and sparse gridlines over a field of dots. Under a pointer or the keyboard (focus the chart, then the
 * arrow keys, Home and End; Escape lets go) a vertical crosshair puts a dot on each series and a white card says the values.
 * It has a name and a summary, and every point is also read out as text, so colour never carries it alone.
 */
export function AreaChart(props: AreaChartProps): ReactElement {
  const { label, summary, categories, titles, series, kind = 'area', height = 232, max, format = defaultFormat, emptyText = 'No data yet.', className } = props;
  const uid = useId().replace(/:/g, '');
  const [wrap, measured] = useElementWidth<HTMLDivElement>(640);
  const [active, setActive] = useState<number | null>(null);

  const n = categories.length;
  const values = series.flatMap((s) => s.values).filter((v): v is number => v !== null && Number.isFinite(v));
  const hasData = n > 0 && values.length > 0;
  const top = max ?? Math.max(...niceTicks(Math.max(1, ...values), 4));
  const ticks = niceTicks(top, 4).filter((t) => t <= top);
  const width = Math.max(measured, 240);
  const plot = { x: PAD.left, y: PAD.top, w: width - PAD.left - PAD.right, h: height - PAD.top - PAD.bottom };
  const band = n > 0 ? plot.w / n : plot.w;
  const xAt = (i: number): number => plot.x + band * (i + 0.5);
  const yAt = (v: number): number => plot.y + plot.h * (1 - Math.min(Math.max(v, 0), top) / top);
  const title = (i: number): string => titles?.[i] ?? categories[i] ?? '';
  // a label needs about 56 px: with more points than that fits, every second or third one is drawn
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(plot.w / 56))));

  const move = (event: PointerEvent<SVGRectElement>): void => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width === 0) return;
    const index = Math.floor(((event.clientX - box.left) / box.width) * n);
    setActive(Math.min(n - 1, Math.max(0, index)));
  };
  const key = (event: KeyboardEvent<HTMLDivElement>): void => {
    const at = active ?? n - 1;
    const next = event.key === 'ArrowRight' ? at + 1 : event.key === 'ArrowLeft' ? at - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? n - 1 : null;
    if (event.key === 'Escape') {
      setActive(null);
      return;
    }
    if (next === null) return;
    event.preventDefault();
    setActive(Math.min(n - 1, Math.max(0, next)));
  };

  const describe = (i: number): string => `${title(i)}: ${series.map((s) => `${s.label} ${s.values[i] == null ? 'no data' : format(s.values[i] as number)}`).join(', ')}.`;
  const autoSummary = hasData
    ? series
        .map((s) => {
          const real = s.values.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v !== null);
          const a = real[0];
          const b = real[real.length - 1];
          return a && b ? `${s.label} went from ${format(a.v)} on ${categories[a.i] ?? ''} to ${format(b.v)} on ${categories[b.i] ?? ''}.` : `${s.label} has no data.`;
        })
        .join(' ')
    : emptyText;

  const rootProps = { className: cx(styles.root, className), 'data-component': 'area-chart', 'data-kind': kind } as const;
  if (!hasData) {
    return (
      <div {...rootProps} role="group" aria-label={label}>
        <p className={styles.empty} style={{ minBlockSize: height }}>{emptyText}</p>
      </div>
    );
  }

  const primary = series.find((s) => s.tone === 'primary') ?? series[0];
  const pointsOf = (s: AreaSeries): Pt[] => s.values.flatMap((v, i) => (v === null || !Number.isFinite(v) ? [] : [{ x: xAt(i), y: yAt(v) }]));
  const barW = Math.min(20, band * (series.length > 1 ? 0.3 : 0.45));

  // where the card sits: beside the crosshair, on the side with room, above the highest point
  let card: { x: number; y: number; side: 'start' | 'center' | 'end'; below: boolean } | null = null;
  if (active !== null) {
    const ys = series.flatMap((s) => (s.values[active] == null ? [] : [yAt(s.values[active] as number)]));
    const x = xAt(active);
    const high = ys.length ? Math.min(...ys) : plot.y;
    const below = high < 104;
    // beside the crosshair on the side with room, and always inside the plot: never over the y labels or past the right edge
    const rowText = series.map((s) => s.label.length + (s.values[active] == null ? 7 : format(s.values[active] as number).length));
    const cardW = Math.max(TIP_MIN_W, TIP_PAD + Math.max(title(active).length, ...rowText.map((chars) => chars + 4)) * TIP_CHAR_W);
    const side = x - cardW / 2 >= plot.x && x + cardW / 2 <= plot.x + plot.w ? 'center' : x + TIP_GAP + cardW <= plot.x + plot.w ? 'start' : 'end';
    card = { x: (x / width) * 100, y: ((below && ys.length ? Math.max(...ys) : high) / height) * 100, side, below };
  }

  return (
    <div {...rootProps} role="group" aria-label={label} aria-describedby={`${uid}-d`}>
      <VisuallyHidden elementType="span" id={`${uid}-d`}>{summary ?? autoSummary}</VisuallyHidden>
      <div
        ref={wrap}
        className={styles.frame}
        style={{ blockSize: height }}
        tabIndex={0}
        role="application"
        aria-roledescription="chart"
        aria-label={`${label}. Arrow keys move between points.`}
        onKeyDown={key}
        onFocus={() => setActive((a) => a ?? n - 1)}
        onBlur={() => setActive(null)}
        onPointerLeave={() => setActive(null)}
      >
        <svg className={styles.svg} width={width} height={height} viewBox={`0 0 ${width} ${height}`} focusable="false" aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-fill`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" className={styles.stopTop} />
              <stop offset="1" className={styles.stopBottom} />
            </linearGradient>
            <pattern id={`${uid}-dots`} width="12" height="12" patternUnits="userSpaceOnUse">
              <circle cx="6" cy="6" r="1" className={styles.dotGrid} />
            </pattern>
          </defs>
          <rect x={plot.x} y={plot.y} width={plot.w} height={plot.h} fill={`url(#${uid}-dots)`} />
          {ticks.map((t) => (
            <g key={t}>
              <line className={styles.grid} x1={plot.x} x2={plot.x + plot.w} y1={yAt(t)} y2={yAt(t)} />
              <text className={styles.tick} x={plot.x - 8} y={yAt(t)} textAnchor="end" dominantBaseline="central">{format(t)}</text>
            </g>
          ))}
          {categories.map((c, i) =>
            // the labels that fit, counted back from the newest, and the active one always
            (n - 1 - i) % labelEvery === 0 || active === i ? (
              <text key={`${c}-${i}`} className={cx(styles.xLabel, active === i && styles.xLabelActive)} x={xAt(i)} y={height - 8} textAnchor="middle">{c}</text>
            ) : null,
          )}
          {kind === 'area' ? (
            <>
              {primary && pointsOf(primary).length > 1 ? (
                <path
                  className={styles.fill}
                  data-motion="fade"
                  fill={`url(#${uid}-fill)`}
                  d={`${monotonePath(pointsOf(primary))}L${(pointsOf(primary).at(-1) as Pt).x} ${plot.y + plot.h}L${(pointsOf(primary)[0] as Pt).x} ${plot.y + plot.h}Z`}
                />
              ) : null}
              {[...series].reverse().map((s) => (
                <path key={s.id} className={cx(styles.line, s.tone === 'secondary' && styles.lineSecondary)} data-motion="fade" d={monotonePath(pointsOf(s))} />
              ))}
              {active !== null ? (
                <g>
                  <line className={styles.cross} x1={xAt(active)} x2={xAt(active)} y1={plot.y} y2={plot.y + plot.h} />
                  {series.map((s) => (s.values[active] == null ? null : <circle key={s.id} className={cx(styles.point, s.tone === 'secondary' && styles.pointSecondary)} cx={xAt(active)} cy={yAt(s.values[active] as number)} r={DOT} />))}
                </g>
              ) : null}
            </>
          ) : (
            <>
              {active !== null ? <rect className={styles.band} x={plot.x + band * active} y={plot.y} width={band} height={plot.h} /> : null}
              {series.map((s, si) =>
                s.values.map((v, i) => {
                  if (v === null || !Number.isFinite(v)) return null;
                  const h = Math.max(2, plot.h - (yAt(v) - plot.y));
                  const x = xAt(i) - (series.length * barW + (series.length - 1) * 4) / 2 + si * (barW + 4);
                  return <path key={`${s.id}-${i}`} className={cx(styles.column, s.tone === 'secondary' && styles.columnSecondary)} data-motion="grow" style={{ '--index': i } as CSSProperties} d={columnPath(x, plot.y + plot.h - h, barW, h, 5)} />;
                }),
              )}
            </>
          )}
          <rect className={styles.hit} x={plot.x} y={plot.y} width={plot.w} height={plot.h} onPointerMove={move} onPointerDown={move} />
        </svg>
        {card !== null && active !== null ? (
          <div className={styles.tip} data-side={card.side} data-below={card.below ? '' : undefined} style={{ '--x': `${card.x}%`, '--y': `${card.y}%` } as CSSProperties}>
            <ChartTooltip
              title={title(active)}
              rows={series.map((s) => ({ label: s.label, value: s.values[active] == null ? 'No data' : format(s.values[active] as number), tone: s.tone }))}
            />
          </div>
        ) : null}
      </div>
      <VisuallyHidden elementType="span" aria-live="polite">{active === null ? '' : describe(active)}</VisuallyHidden>
    </div>
  );
}
