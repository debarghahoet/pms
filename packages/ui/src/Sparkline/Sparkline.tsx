import { type ReactElement, useId } from 'react';
import { cx } from '../cx.ts';
import { ONE_DECIMAL } from '../format.ts';
import '../motion.css';
import styles from './Sparkline.module.css';

export type SparklineTone = 'accent' | 'neutral' | 'positive' | 'warning' | 'danger';

export interface SparklineProps {
  /** The trend, oldest first. Two or more draw a line; one draws a dot; none draws an empty box of the same size. */
  values: readonly number[];
  /** Names the chart for assistive tech: what is trending ("Goals on track, last 6 weeks"). */
  label: string;
  /**
   * The chart in plain words. Read with the name. Defaults to the count, the first and last values and the direction,
   * which is the whole of what a sparkline shows; give a better sentence where there is one ("Up 4 points since March").
   */
  summary?: string;
  /** A dot on the last value. On by default. */
  endDot?: boolean;
  /**
   * The line's colour: the tone of the tile or card it sits in (positive, warning or danger, as its value and delta), so the line and the
   * figure agree; accent when the tile has no status (neutral, waiting, info). Colour never carries the meaning: the shape and the summary do.
   */
  tone?: SparklineTone;
  className?: string;
}

// The drawing's own units: a 4:1 box (drawn at 96 by 24 at most), padded so the stroke and the dot are never clipped
const WIDTH = 128;
const HEIGHT = 32;
const PAD = 4;

/** The sentence a sparkline says when the caller gives none. */
export function describeTrend(values: readonly number[]): string {
  const first = values[0];
  const last = values[values.length - 1];
  if (first === undefined || last === undefined) return 'No data yet.';
  if (values.length === 1) return `One value: ${ONE_DECIMAL.format(first)}.`;
  const move = last === first ? 'no change' : `${last > first ? 'up' : 'down'} ${ONE_DECIMAL.format(Math.abs(last - first))}`;
  return `${values.length} values, from ${ONE_DECIMAL.format(first)} to ${ONE_DECIMAL.format(last)}: ${move}.`;
}

interface Point { x: number; y: number }

function plot(values: readonly number[]): Point[] {
  const finite = values.filter(Number.isFinite);
  if (finite.length === 0) return [];
  const low = Math.min(...finite);
  const span = Math.max(...finite) - low;
  const step = finite.length > 1 ? (WIDTH - 2 * PAD) / (finite.length - 1) : 0;
  return finite.map((v, i) => ({
    x: finite.length > 1 ? PAD + i * step : WIDTH / 2,
    // a flat series sits on the middle line; otherwise the largest is at the top
    y: span === 0 ? HEIGHT / 2 : PAD + (HEIGHT - 2 * PAD) * (1 - (v - low) / span),
  }));
}

/**
 * A small trend line for a stat tile or a table row: pure SVG, a fixed 4:1 box (96 by 24 unless the
 * caller's class sets a narrower width), no axes. It is an image with a name and a summary; a person who
 * needs the numbers gets them from the figure beside it.
 */
export function Sparkline({ values, label, summary, endDot = true, tone = 'accent', className }: SparklineProps): ReactElement {
  const descriptionId = useId();
  const points = plot(values);
  const last = points[points.length - 1];
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ');
  const area = points.length > 1 && last ? `${line} L${last.x.toFixed(2)} ${HEIGHT} L${(points[0] as Point).x.toFixed(2)} ${HEIGHT}Z` : '';
  return (
    <svg
      className={cx(styles.root, className)}
      data-component="sparkline"
      data-tone={tone}
      data-motion="fade"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={label}
      aria-describedby={descriptionId}
      focusable="false"
    >
      <desc id={descriptionId}>{summary ?? describeTrend(values)}</desc>
      {area ? <path className={styles.area} d={area} /> : null}
      {points.length > 1 ? <path className={styles.line} d={line} /> : null}
      {endDot && last ? <circle className={styles.dot} cx={last.x} cy={last.y} r={3} /> : null}
    </svg>
  );
}
