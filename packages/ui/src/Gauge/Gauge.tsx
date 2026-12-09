import { type ReactElement, type ReactNode, useId } from 'react';
import { cx } from '../cx.ts';
import { clampPercent } from '../format.ts';
import '../motion.css';
import styles from './Gauge.module.css';

export interface GaugeProps {
  /** 0 to 100: how much of the arc is filled. */
  value: number;
  /** Names the chart for assistive tech ("Review cycle completion"). */
  label: string;
  /** The big figure in the middle. The rounded percentage ("62%") by default. */
  valueText?: string;
  /** The words under the figure ("of reviews finished"). Keep it short. */
  caption?: ReactNode;
  /** The chart in plain words, read with the name. By default the figure and the caption. */
  summary?: string;
  className?: string;
}

// the drawing's own units: a half circle of radius R on a W by H box, the arc's centre on the bottom edge less the stroke
const W = 240;
const H = 132;
const CX = W / 2;
const CY = 120;
const R = 100;
const STROKE = 22;
const TICKS = 36;
const TICK_IN = 62;
const TICK_OUT = 70;

const point = (r: number, turns: number): { x: number; y: number } => ({
  x: CX + r * Math.cos(Math.PI * (1 - turns)),
  y: CY - r * Math.sin(Math.PI * (1 - turns)),
});

/**
 * One share as a half-circle gauge: a thick arc with round ends, filled with a gradient from indigo to mint over a pale track,
 * an inner ring of fine tick marks, and the figure in the middle, over a field of dots. Pure SVG in a fixed box; it fades in
 * (opacity only) and a new value redraws it without moving anything. The figure is its text, so colour never carries it alone.
 */
export function Gauge({ value, label, valueText, caption, summary, className }: GaugeProps): ReactElement {
  const uid = useId().replace(/:/g, '');
  const percent = clampPercent(value);
  const figure = valueText ?? `${Math.round(percent)}%`;
  const start = point(R, 0);
  const end = point(R, percent / 100);
  const stop = point(R, 1);
  const track = `M${start.x} ${start.y}A${R} ${R} 0 0 1 ${stop.x} ${stop.y}`;
  const arc = `M${start.x} ${start.y}A${R} ${R} 0 0 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
  return (
    <div className={cx(styles.root, className)} data-component="gauge" role="img" aria-label={label} aria-describedby={`${uid}-d`}>
      <span id={`${uid}-d`} hidden>{summary ?? (typeof caption === 'string' ? `${figure} ${caption}` : figure)}</span>
      <div className={styles.field} aria-hidden="true" />
      <svg className={styles.svg} viewBox={`0 0 ${W} ${H}`} data-motion="fade" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={`${uid}-g`} gradientUnits="userSpaceOnUse" x1={CX - R} y1="0" x2={CX + R} y2="0">
            <stop offset="0" className={styles.stopStart} />
            <stop offset="1" className={styles.stopEnd} />
          </linearGradient>
        </defs>
        <path className={styles.track} d={track} strokeWidth={STROKE} />
        {Array.from({ length: TICKS + 1 }, (_, i) => {
          const a = point(TICK_IN, i / TICKS);
          const b = point(i % 6 === 0 ? TICK_OUT + 4 : TICK_OUT, i / TICKS);
          return <line key={i} className={styles.tick} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
        })}
        {percent > 0 ? <path className={styles.arc} d={arc} stroke={`url(#${uid}-g)`} strokeWidth={STROKE} /> : null}
      </svg>
      <div className={styles.middle} aria-hidden="true">
        <span className={styles.figure}>{figure}</span>
        {caption ? <span className={styles.caption}>{caption}</span> : null}
      </div>
    </div>
  );
}
